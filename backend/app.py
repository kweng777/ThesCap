import os
from flask import Flask, request, jsonify 
from sentence_transformers import SentenceTransformer, util
import numpy as np
import mysql.connector
from mysql.connector import Error
from flask_cors import CORS
import re
import string
from sklearn.feature_extraction.text import TfidfVectorizer
import subprocess
import json
from collections import Counter, defaultdict
from datetime import datetime
import faiss
import pickle
import hdbscan
import nltk
from bertopic import BERTopic
import ollama



OLLAMA_MODEL = "gemma3:1b"

def check_ollama_model(model_name: str) -> bool:
    """
    Check if Ollama SDK is available and the specified model can be used.
    Returns True if everything is ready, False otherwise.
    """
    try:
        import ollama
        # Optional: test a lightweight generation to ensure model is working
        test_prompt = "Test"
        response = ollama.generate(
            model=model_name,
            prompt=test_prompt,
            options={'num_predict': 1}
        )
        # If response contains text, the model is ready
        if response and 'response' in response and response['response'].strip():
            return True
        else:
            print("⚠️ Ollama model did not return output.")
            return False
    except ImportError:
        print("❌ Ollama SDK not installed.")
        return False
    except Exception as e:
        print(f"⚠️ Ollama model check failed: {e}")
        return False



app = Flask(__name__)
CORS(app)

# =========================================================================
# FAISS INDEX CONFIGURATION
# =========================================================================
FAISS_INDEX_PATH = "faiss_index.bin"
FAISS_METADATA_PATH = "faiss_metadata.pkl"
THEME_NAME_CACHE_PATH = "theme_name_cache.json"
faiss_index = None
faiss_metadata = []  # List of {id, title, program, keywords, abstract, etc.}
model = None  # Global SentenceTransformer model (all-MiniLM-L12-v2)
popular_topics_embedding_model = None  # Global embedding model for popular research topics (BGE-small-en-v1.5)
popular_topics_embedding_model = None  # Global embedding model for popular research topics (BGE-small-en-v1.5)

# =========================================================================
# THEME NAME CACHE FUNCTIONS
# =========================================================================

def load_theme_name_cache():
    """
    Load theme name cache from JSON file.
    Returns a dictionary mapping normalized keyword strings to theme names.
    """
    try:
        if os.path.exists(THEME_NAME_CACHE_PATH):
            with open(THEME_NAME_CACHE_PATH, 'r', encoding='utf-8') as f:
                cache = json.load(f)
                print(f"✅ Loaded theme name cache: {len(cache)} entries")
                return cache
        else:
            print("📝 Theme name cache file not found, will create new one")
            return {}
    except Exception as e:
        print(f"⚠️ Error loading theme name cache: {e}, starting with empty cache")
        return {}


def save_theme_name_cache(cache):
    """
    Save theme name cache to JSON file.
    
    Args:
        cache: Dictionary mapping normalized keyword strings to theme names
    """
    try:
        with open(THEME_NAME_CACHE_PATH, 'w', encoding='utf-8') as f:
            json.dump(cache, f, indent=2, ensure_ascii=False)
        print(f"💾 Saved theme name cache: {len(cache)} entries")
    except Exception as e:
        print(f"⚠️ Error saving theme name cache: {e}")


def create_cache_key(keywords):
    """
    Create a normalized cache key from keywords.
    Normalizes by: lowercasing, sorting, and joining with comma.
    This ensures similar keyword sets map to the same key.
    
    Args:
        keywords: List of keyword strings
        
    Returns:
        str: Normalized cache key
    """
    if not keywords:
        return ""
    # Normalize: lowercase, strip, filter empty, sort, join
    normalized = sorted([kw.lower().strip() for kw in keywords if kw and kw.strip()])
    return ",".join(normalized)


def get_cached_theme_name(keywords, cache):
    """
    Try to retrieve a cached theme name for the given keywords.
    Tries exact match first, then partial matches (subset of keywords).
    
    Args:
        keywords: List of keyword strings
        cache: Dictionary of cached theme names
        
    Returns:
        str or None: Cached theme name if found, None otherwise
    """
    if not keywords or not cache:
        return None
    
    # Try exact match first
    exact_key = create_cache_key(keywords)
    if exact_key in cache:
        print(f"✅ Found cached theme name (exact match): {cache[exact_key]}")
        return cache[exact_key]
    
    # Try partial matches - check if any cached key is a subset of current keywords
    # or if current keywords are a subset of cached key
    normalized_keywords = set([kw.lower().strip() for kw in keywords if kw and kw.strip()])
    
    for cached_key, theme_name in cache.items():
        cached_keywords = set([kw.strip() for kw in cached_key.split(",") if kw.strip()])
        
        # Check if cached keywords are a subset of current keywords (at least 70% match)
        if cached_keywords and normalized_keywords:
            overlap = len(cached_keywords.intersection(normalized_keywords))
            match_ratio = overlap / max(len(cached_keywords), len(normalized_keywords))
            
            if match_ratio >= 0.7:  # At least 70% keyword overlap
                print(f"✅ Found cached theme name (partial match {match_ratio:.0%}): {theme_name}")
                return theme_name
    
    return None


def get_connection():
    try:
        connection = mysql.connector.connect(
            host="localhost",
            user="root",
            password="",
            database="capstone_db",
            autocommit=True,
            connect_timeout=10
        )
        if connection.is_connected():
            print("✅ Database connection established")
            return connection
        else:
            print("❌ Database connection failed - not connected")
            return None
    except Error as e:
        print(f"❌ MySQL Connection Error: {e}")
        import traceback
        traceback.print_exc()
        return None
    except Exception as e:
        print(f"❌ Unexpected connection error: {e}")
        import traceback
        traceback.print_exc()
        return None



# =========================================================================
# FAISS INDEX FUNCTIONS
# =========================================================================

def build_faiss_index():
    """
    Build FAISS index from all projects in the database.
    Uses all-MiniLM-L12-v2 to convert title + keywords + abstract into embeddings and stores in FAISS.
    
    Returns:
        tuple: (faiss_index, metadata_list) or (None, []) on failure
    """
    global faiss_index, faiss_metadata
    
    print("📊 Building FAISS index from database...")
    
    connection = get_connection()
    if not connection:
        print("❌ Failed to connect to database for FAISS index")
        return None, []
    
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("""
            SELECT id, title, published_date, program, keywords, objectives, abstract, scope, limitations
            FROM projects
            WHERE title IS NOT NULL AND title != ''
        """)
        rows = cursor.fetchall()
        cursor.close()
        connection.close()
        
        if not rows:
            print("⚠️ No projects found in database")
            return None, []
        
        print(f"📋 Processing {len(rows)} projects for FAISS index...")
        
        # Prepare texts for embedding (combine title + keywords for better matching)
        texts = []
        metadata = []
        
        for row in rows:
            title = (row.get('title') or '').strip()
            keywords = (row.get('keywords') or '').strip()
            abstract = (row.get('abstract') or '').strip()
            
            # Combine title, keywords, and abstract for embedding
            combined_text = f"{title} {keywords} {abstract}".strip()
            if combined_text:
                texts.append(combined_text)
                metadata.append({
                    "id": row.get("id"),
                    "title": row.get("title"),
                    "published_date": row.get("published_date", "N/A"),
                    "program": row.get("program", "N/A"),
                    "keywords": row.get("keywords", "N/A"),
                    "abstract": row.get("abstract", "N/A"),
                    "objectives": row.get("objectives", "N/A"),
                    "scope": row.get("scope", "N/A"),
                    "limitations": row.get("limitations", "N/A")
                })
        
        if not texts:
            print("⚠️ No valid texts to embed")
            return None, []
        
        # Initialize model if not already loaded
        global model
        if model is None or not hasattr(model, 'encode'):
            print("📊 Loading all-MiniLM-L12-v2 model for FAISS index building...")
            try:
                model = SentenceTransformer("all-MiniLM-L12-v2")
                print("✅ Model loaded successfully")
            except Exception as e:
                print(f"❌ Error loading model: {e}")
            return None, []
        
        # Generate embeddings using all-MiniLM-L12-v2
        print("🔄 Generating embeddings with all-MiniLM-L12-v2...")
        embeddings = model.encode(texts, convert_to_numpy=True, show_progress_bar=True)
        
        # Normalize embeddings for cosine similarity
        faiss.normalize_L2(embeddings)
        
        # Create FAISS index (Inner Product = Cosine Similarity after normalization)
        dimension = embeddings.shape[1]  # 384 for all-MiniLM-L12-v2
        index = faiss.IndexFlatIP(dimension)  # Inner Product index
        index.add(embeddings.astype('float32'))
        
        print(f"✅ FAISS index built with {index.ntotal} vectors (dimension: {dimension})")
        
        # Save index and metadata
        save_faiss_index(index, metadata)
        
        faiss_index = index
        faiss_metadata = metadata
        
        return index, metadata
        
    except Error as e:
        print(f"❌ Database error building FAISS index: {e}")
        if connection:
            connection.close()
        return None, []
    except Exception as e:
        print(f"❌ Error building FAISS index: {e}")
        import traceback
        traceback.print_exc()
        return None, []


def save_faiss_index(index, metadata):
    """Save FAISS index and metadata to disk."""
    try:
        faiss.write_index(index, FAISS_INDEX_PATH)
        with open(FAISS_METADATA_PATH, 'wb') as f:
            pickle.dump(metadata, f)
        print(f"✅ FAISS index saved to {FAISS_INDEX_PATH}")
    except Exception as e:
        print(f"❌ Error saving FAISS index: {e}")


def load_faiss_index():
    """Load FAISS index and metadata from disk."""
    global faiss_index, faiss_metadata
    
    try:
        if os.path.exists(FAISS_INDEX_PATH) and os.path.exists(FAISS_METADATA_PATH):
            # Check if files are empty (corrupted)
            if os.path.getsize(FAISS_INDEX_PATH) == 0 or os.path.getsize(FAISS_METADATA_PATH) == 0:
                print("⚠️ FAISS index files are empty/corrupted, rebuilding...")
                # Delete corrupted files
                try:
                    os.remove(FAISS_INDEX_PATH)
                    os.remove(FAISS_METADATA_PATH)
                except:
                    pass
                return build_faiss_index()
            
            # Try to load the index
            faiss_index = faiss.read_index(FAISS_INDEX_PATH)
            
            # Try to load the metadata (this is where "ran out of input" usually occurs)
            try:
                with open(FAISS_METADATA_PATH, 'rb') as f:
                    faiss_metadata = pickle.load(f)
            except (EOFError, pickle.UnpicklingError) as pickle_error:
                # Handle "ran out of input" and other pickle errors
                print(f"⚠️ FAISS metadata file is corrupted (pickle error: {pickle_error}), rebuilding index...")
                # Delete corrupted files
                try:
                    os.remove(FAISS_INDEX_PATH)
                    os.remove(FAISS_METADATA_PATH)
                except:
                    pass
                return build_faiss_index()
            
            print(f"✅ FAISS index loaded: {faiss_index.ntotal} vectors")
            return faiss_index, faiss_metadata
        else:
            print("⚠️ FAISS index not found, building new index...")
            return build_faiss_index()
    except Exception as e:
        error_msg = str(e)
        if "ran out of input" in error_msg.lower() or "eof" in error_msg.lower():
            print(f"❌ FAISS index file is corrupted or incomplete (EOF error), rebuilding...")
        else:
            print(f"❌ Error loading FAISS index: {e}")
        
        # Delete corrupted files if they exist
        try:
            if os.path.exists(FAISS_INDEX_PATH):
                os.remove(FAISS_INDEX_PATH)
            if os.path.exists(FAISS_METADATA_PATH):
                os.remove(FAISS_METADATA_PATH)
        except:
            pass
        
        return build_faiss_index()


def search_faiss(query_text, top_k=20, program_filter=None):
    """
    Search FAISS index for similar titles using all-MiniLM-L12-v2 embeddings.
    Uses cosine similarity (via normalized inner product) to compute similarity scores.
    
    Args:
        query_text: The search query (title)
        top_k: Number of results to return
        program_filter: Optional program to filter results
        
    Returns:
        list: List of results with similarity scores (0-100%)
    """
    global faiss_index, faiss_metadata
    
    try:
        if faiss_index is None or not faiss_metadata:
            print("⚠️ FAISS index not loaded, loading now...")
            load_faiss_index()
        
        if faiss_index is None:
            return []
    
        # Initialize model if not available
        global model
        if model is None or not hasattr(model, 'encode'):
            print("📊 Loading all-MiniLM-L12-v2 model for search...")
            try:
                model = SentenceTransformer("all-MiniLM-L12-v2")
                print("✅ Model loaded successfully")
            except Exception as e:
                print(f"❌ Error loading model: {e}")
                return []
        
        # Generate embedding for query using all-MiniLM-L12-v2
        print(f"📊 Generating embedding for query: '{query_text[:50]}...'")
        query_embedding = model.encode([query_text], convert_to_numpy=True, show_progress_bar=False)
        
        # Normalize for cosine similarity (L2 normalization)
        faiss.normalize_L2(query_embedding)
        
        # Search FAISS index (Inner Product = Cosine Similarity after normalization)
        # Returns scores between -1 and 1, but after normalization typically 0-1
        search_k = min(top_k * 3, faiss_index.ntotal)  # Search more to account for filtering
        scores, indices = faiss_index.search(query_embedding.astype('float32'), search_k)
        
        # Extract key concepts from query for semantic boosting
        # Expanded stop words to exclude generic terms that don't represent meaningful concepts
        stop_words = {
            'a', 'an', 'the', 'on', 'in', 'of', 'at', 'to', 'for', 'with', 'by', 'from', 'as', 'is', 'was', 
            'are', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 
            'should', 'could', 'may', 'might', 'must', 'can', 'and', 'or', 'but', 'not', 'this', 'that', 
            'these', 'those', 'using', 'based', 'application', 'applications', 'implementing', 'technology', 
            'tool', 'tools', 'support', 'alternative', 'integrating', 'information', 'retrieval', 'query', 
            'technique', 'techniques', 'method', 'methods', 'system', 'systems', 'approach', 'approaches',
            'development', 'implementation', 'evaluation', 'analysis', 'study', 'studies', 'project', 
            'projects', 'framework', 'management', 'during', 'about', 'into', 'against', 'through'
        }
        
        # Extract words, handling hyphenated words and abbreviations
        # Replace hyphens with spaces to split hyphenated words
        normalized_text = re.sub(r'[^\w\s-]', ' ', query_text)
        # Split on hyphens and spaces
        all_words = re.split(r'[\s-]+', normalized_text)
        query_words = []
        for w in all_words:
            w_clean = w.strip().lower()
            if w_clean and w_clean not in stop_words:
                # Include words longer than 3 chars, or 2-char uppercase words (likely abbreviations like VR, AI)
                if len(w_clean) > 3 or (len(w_clean) == 2 and w.isupper()):
                    query_words.append(w_clean)
        query_concepts = set(query_words)
        
        results = []
        for score, idx in zip(scores[0], indices[0]):
            if idx < 0 or idx >= len(faiss_metadata):
                continue
                
            item = faiss_metadata[idx]
            
            # Apply program filter if specified
            if program_filter and item.get("program") != program_filter:
                continue
            
            # Convert cosine similarity score to percentage (0-100)
            # After L2 normalization, inner product gives cosine similarity in range [-1, 1]
            # For normalized embeddings, it's typically in range [0, 1]
            # Clamp to [0, 1] and convert to percentage
            cosine_sim = max(0.0, min(1.0, float(score)))
            similarity_percent = round(cosine_sim * 100, 2)
            
            # Check for exact match first (case-insensitive, normalized)
            result_title = item.get("title", "")
            is_exact_match = False
            if result_title:
                # Normalize both query and result title for exact match comparison
                normalized_query = re.sub(r'\s+', ' ', query_text.strip().lower())
                normalized_query = re.sub(r'[:;,\-–—]+', ' ', normalized_query)
                normalized_query = re.sub(r'\s+', ' ', normalized_query).strip()
                
                normalized_result_title = re.sub(r'\s+', ' ', result_title.strip().lower())
                normalized_result_title = re.sub(r'[:;,\-–—]+', ' ', normalized_result_title)
                normalized_result_title = re.sub(r'\s+', ' ', normalized_result_title).strip()
                
                # Check if it's an exact match (after normalization)
                if normalized_query == normalized_result_title or query_text.strip().lower() == result_title.strip().lower():
                    is_exact_match = True
                    similarity_percent = 100.0  # Exact match = 100%
            
            # Apply semantic boost based on shared key concepts (only if not exact match)
            if result_title and not is_exact_match:
                # Extract key concepts from result title (same logic as query)
                normalized_result = re.sub(r'[^\w\s-]', ' ', result_title)
                all_result_words = re.split(r'[\s-]+', normalized_result)
                result_words = []
                for w in all_result_words:
                    w_clean = w.strip().lower()
                    if w_clean and w_clean not in stop_words:
                        # Include words longer than 3 chars, or 2-char uppercase words (likely abbreviations)
                        if len(w_clean) > 3 or (len(w_clean) == 2 and w.isupper()):
                            result_words.append(w_clean)
                result_concepts = set(result_words)
                
                # Calculate concept overlap
                if query_concepts and result_concepts:
                    common_concepts = query_concepts.intersection(result_concepts)
                    if common_concepts:
                        # Calculate overlap ratio (how much of the concepts overlap)
                        overlap_ratio = len(common_concepts) / max(len(query_concepts), len(result_concepts))
                        
                        # Calculate absolute number of shared concepts
                        num_shared = len(common_concepts)
                        
                        # MINIMUM REQUIREMENT: Only apply boost if there are at least 2 meaningful shared concepts
                        # This prevents boosting results that only share generic/common words
                        MIN_REQUIRED_CONCEPTS = 2
                        
                        if num_shared >= MIN_REQUIRED_CONCEPTS:
                            # Calculate unique concepts in each title (concepts that don't overlap)
                            query_unique = query_concepts - result_concepts
                            result_unique = result_concepts - query_concepts
                            total_unique = len(query_unique) + len(result_unique)
                            
                            # Calculate diversity penalty: if there are many unique concepts, reduce boost
                            # This ensures titles with shared core concepts but different specifics score as PARTIALLY SIMILAR
                            diversity_ratio = total_unique / max(len(query_concepts), len(result_concepts)) if max(len(query_concepts), len(result_concepts)) > 0 else 0
                            
                            # Boost similarity based on both overlap ratio and number of shared concepts
                            # More shared concepts = higher boost, but reduced by diversity
                            # Base boost from overlap ratio (up to 12%)
                            base_boost = min(12.0, overlap_ratio * 15.0)
                            
                            # Additional boost for multiple concept matches (up to 10% more)
                            # 2-3 shared concepts: +3%, 4-5: +6%, 6+: +10%
                            if num_shared >= 6:
                                concept_boost = 10.0
                            elif num_shared >= 4:
                                concept_boost = 6.0
                            elif num_shared >= 2:
                                concept_boost = 3.0
                            else:
                                concept_boost = 0.0
                            
                            semantic_boost = base_boost + concept_boost
                            
                            # Apply diversity penalty: if diversity_ratio > 0.5 (more than half concepts are unique),
                            # reduce boost to keep similarity in PARTIALLY SIMILAR range (51-75%)
                            # But ensure we don't drop below 35% threshold
                            if diversity_ratio > 0.5:
                                # High diversity: reduce boost by 30-50% to keep scores in PARTIALLY SIMILAR range
                                # Less aggressive penalty to ensure scores stay above 35%
                                diversity_penalty = semantic_boost * min(0.5, diversity_ratio * 0.6)
                                semantic_boost = semantic_boost - diversity_penalty
                            elif diversity_ratio > 0.3:
                                # Moderate diversity: reduce boost by 15-25%
                                diversity_penalty = semantic_boost * (diversity_ratio * 0.4)
                                semantic_boost = semantic_boost - diversity_penalty
                            
                            # Cap total boost at 22% to balance between PARTIALLY SIMILAR and HIGH SIMILARITY
                            semantic_boost = min(22.0, semantic_boost)
                            
                            # Apply boost: increase similarity by semantic_boost percentage points
                            # But don't exceed 100%
                            similarity_percent = min(100.0, similarity_percent + semantic_boost)
                            similarity_percent = round(similarity_percent, 2)
                            
                            # Ensure similarity doesn't drop too low for titles with shared core concepts
                            # If we have at least 2 shared concepts and base similarity is reasonable,
                            # ensure minimum similarity of 40% to stay above threshold
                            if num_shared >= 2 and similarity_percent < 40.0 and cosine_sim > 0.3:
                                similarity_percent = max(40.0, similarity_percent)
                                similarity_percent = round(similarity_percent, 2)
                        else:
                            # If there are fewer than MIN_REQUIRED_CONCEPTS shared concepts,
                            # apply a penalty to reduce similarity for results with insufficient concept overlap
                            # This helps filter out unrelated results that only share generic words
                            # Stronger penalty for fewer matches: 0 matches = 15% penalty, 1 match = 10% penalty
                            if num_shared == 0:
                                concept_penalty = 15.0  # Strong penalty for no meaningful concept matches
                            elif num_shared == 1:
                                concept_penalty = 10.0  # Moderate penalty for only 1 meaningful concept match
                            else:
                                concept_penalty = 5.0  # Small penalty if close to threshold
                            similarity_percent = max(0, similarity_percent - concept_penalty)
                            similarity_percent = round(similarity_percent, 2)
            
            results.append({
                **item,
                "similarity": similarity_percent
            })
            
            if len(results) >= top_k:
                break
        
        print(f"✅ Found {len(results)} results with similarity scores")
        return results
    except Exception as e:
        print(f"❌ Error in search_faiss: {e}")
        import traceback
        traceback.print_exc()
        return []


def add_to_faiss_index(project_data):
 
    global faiss_index, faiss_metadata
    
    try:
        if faiss_index is None:
            print("⚠️ FAISS index not initialized, building now...")
            load_faiss_index()
            return True  # Full rebuild includes the new project
        
        title = (project_data.get('title') or '').strip()
        keywords = (project_data.get('keywords') or '').strip()
        abstract = (project_data.get('abstract') or '').strip()
        
        if not title:
            print("⚠️ Cannot add to FAISS: empty title")
            return False
        
        # Combine title, keywords, and abstract for embedding
        combined_text = f"{title} {keywords} {abstract}".strip()
        
        # Generate embedding
        embedding = model.encode([combined_text], convert_to_numpy=True)
        faiss.normalize_L2(embedding)
        
        # Add to FAISS index
        faiss_index.add(embedding.astype('float32'))
        
        # Add to metadata
        faiss_metadata.append({
            "id": project_data.get("id"),
            "title": project_data.get("title"),
            "published_date": project_data.get("published_date", "N/A"),
            "program": project_data.get("program", "N/A"),
            "keywords": project_data.get("keywords", "N/A"),
            "abstract": project_data.get("abstract", "N/A"),
            "objectives": project_data.get("objectives", "N/A"),
            "scope": project_data.get("scope", "N/A"),
            "limitations": project_data.get("limitations", "N/A")
        })
        
        # Save updated index
        save_faiss_index(faiss_index, faiss_metadata)
        
        print(f"✅ Added to FAISS: '{title[:50]}...' (Total: {faiss_index.ntotal} vectors)")
        return True
        
    except Exception as e:
        print(f"❌ Error adding to FAISS: {e}")
        import traceback
        traceback.print_exc()
        return False


def remove_from_faiss_index(project_id):
 
    global faiss_index, faiss_metadata
    
    try:
        # Find and remove from metadata
        original_count = len(faiss_metadata)
        faiss_metadata = [m for m in faiss_metadata if m.get("id") != project_id]
        
        if len(faiss_metadata) == original_count:
            print(f"⚠️ Project ID {project_id} not found in FAISS index")
            return True
        
        # Rebuild index with remaining items
        if faiss_metadata:
            texts = [f"{m.get('title', '')} {m.get('keywords', '')}".strip() for m in faiss_metadata]
            embeddings = model.encode(texts, convert_to_numpy=True)
            faiss.normalize_L2(embeddings)
            
            dimension = embeddings.shape[1]
            faiss_index = faiss.IndexFlatIP(dimension)
            faiss_index.add(embeddings.astype('float32'))
            
            save_faiss_index(faiss_index, faiss_metadata)
            print(f"✅ Removed project {project_id} from FAISS (Total: {faiss_index.ntotal} vectors)")
        else:
            faiss_index = None
            print("⚠️ FAISS index is now empty")
        
        return True
        
    except Exception as e:
        print(f"❌ Error removing from FAISS: {e}")
        return False


# Initialize FAISS index on startup
print("🚀 Initializing FAISS index...")
load_faiss_index()


STOPWORDS = set([
    "the","a","an","and","or","but","nor","for","so","yet",
    "of","on","in","to","for","with","by","about","into","from",
    "at","as","during","using","based","through","across","against",
    "is","are","be","was","were","been","being","have","has","had",
    "do","does","did","will","would","should","could","may","might",
    "must","can","cannot","shall",
    "this","that","these","those","it","its","they","them","their"
])

COMMON_TOPIC_STOPWORDS = STOPWORDS.union({
    "among", "amongst", "level", "using", "use", "towards", "toward",
    "towards", "toward", "towards", "toward", "applying", "applied",
    "developing", "development", "designing", "design", "implementation",
    "implementing", "framework", "model", "models"
})

GENERIC_RESEARCH_TERMS = {
    "system", "systems", "study", "studies", "analysis", "analyses",
    "management", "project", "projects", "framework", "application",
    "applications", "development", "implementation", "evaluation"
}

COMMON_TOPIC_SMALL_WORDS = {
    "a", "an", "the", "and", "or", "but", "of", "in", "on",
    "at", "to", "for", "with", "by", "from", "into"
}

def clean_common_topic_tokens(text):
    """
    Lowercase text, strip punctuation, and remove stopwords/noise terms.
    """
    if not text:
        return []
    cleaned = re.sub(r'[^a-z0-9\s]', ' ', text.lower())
    tokens = []
    for token in cleaned.split():
        if len(token) < 3:
            continue
        if token in COMMON_TOPIC_STOPWORDS or token in GENERIC_RESEARCH_TERMS:
            continue
        tokens.append(token)
    return tokens

def titleize_phrase(phrase):
    """
    Convert phrase to readable title case while keeping filler words lowercase.
    """
    words = phrase.split()
    if not words:
        return ""
    formatted = []
    for idx, word in enumerate(words):
        if idx == 0 or word not in COMMON_TOPIC_SMALL_WORDS:
            formatted.append(word.capitalize())
        else:
            formatted.append(word)
    return " ".join(formatted)

def extract_noun_phrases_from_text(text, max_phrases=5):
    """
    Rough noun-phrase extraction by grouping cleaned tokens into 2-4 word spans.
    """
    tokens = clean_common_topic_tokens(text)
    if not tokens:
        return []
    
    phrases = []
    used = set()
    
    for size in range(4, 1, -1):
        if len(phrases) >= max_phrases:
            break
        for idx in range(len(tokens) - size + 1):
            window = tokens[idx:idx + size]
            phrase = " ".join(window).strip()
            if phrase and phrase not in used:
                phrases.append(titleize_phrase(phrase))
                used.add(phrase)
                if len(phrases) >= max_phrases:
                    break
    
    if not phrases:
        # Fallback: use individual tokens
        for token in tokens[:max_phrases]:
            if token not in used:
                phrases.append(titleize_phrase(token))
                used.add(token)
    
    return phrases



#def generate_title_recommendations(user_title, program):
  
#    program_text = program if program.strip() else "general"  

#    prompt = ( f'The title: "{user_title}" is overused.\n' 
#    f'You are an expert academic researcher.\n' 
#    f'Generate 1 NEW, unique, original research titles for the program: {program_text}.\n' 
#    f'For each recommended title, include a one-sentence description.\n' 
#    f'Return the results as a JSON array like:\n' 
#    f'[\n' 
#    f' {{ "title": "...", "description": "..." }},\n' 
#    f' ...\n' 
#    f']' )

#    try:
#        result = subprocess.run(
#            ["ollama", "run", "phi3:latest", prompt],
#            capture_output=True,
#            text=True,
#            encoding="utf-8",
#            check=True
#        )

#        output_text = result.stdout.strip()
#        json_start = output_text.find("[")
#        json_end = output_text.rfind("]") + 1
#        if json_start == -1 or json_end == -1:
#            print("❌ Ollama PHI-3 output did not contain JSON.")
#            return [{"title": "Error generating titles", "description": "Invalid model output."}]

#        response_json = json.loads(output_text[json_start:json_end])        
        
#        return response_json

#    except subprocess.CalledProcessError as e:
#        print("❌ Ollama PHI-3 generation error:", e.stderr)
#        return [{"title": "Error generating titles", "description": e.stderr}]
#    except Exception as e:
#        print("❌ Ollama PHI-3 generation exception:", str(e))
#        return [{"title": "Error generating titles", "description": str(e)}]



@app.route("/semantic-search", methods=["POST"])
def semantic_search():
    try:
        global faiss_index, faiss_metadata
        
        # Parse request
        data = request.get_json()
        if not data:
            return jsonify({
                "error": "Request body is required",
                "results": [],
                "max_similarity": 0,
                "category": "Not Saturated",
                "note": "Invalid request. Please provide a title to search."
            }), 400
            
        title = data.get("title", "").strip()
        program = data.get("program", "").strip()
        is_title_mode = data.get("is_title_mode", False)  # Flag from frontend to indicate title search mode

        if not title:
            return jsonify({
                "error": "Title is required",
                "results": [],
                "max_similarity": 0,
                "category": "Not Saturated",
                "note": "Please provide a title to search."
            }), 400

        # Detect if user entered a keyword in title mode (should suggest using keyword search instead)
        if is_title_mode:
            # Count words (excluding common stop words)
            stop_words = {'a', 'an', 'the', 'on', 'in', 'of', 'at', 'to', 'for', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could', 'may', 'might', 'must', 'can'}
            words = [w.strip().lower() for w in title.split() if w.strip() and w.strip().lower() not in stop_words]
            # If 2 or fewer meaningful words and no commas, it's likely a keyword, not a title
            if len(words) <= 2 and ',' not in title:
                return jsonify({
                    "results": [],
                    "max_similarity": 0,
                    "category": "NO SIGNIFICANT SIMILARITY",
                    "search_type": "not_title",
                    "note": "This appears to be a keyword, not a title. Please try filtering and choosing 'Keywords' if you want to search a keyword."
                })

        # Minimum similarity threshold (set to 35% to filter out titles with low similarity
        # Titles with similarity below 35% will not be displayed in related titles)
        MIN_SIMILARITY_THRESHOLD = 35
        
        print(f"📊 Semantic Search for: '{title[:50]}...' (Program: {program or 'All'})")
        
        # ---------------------------------------------------------
        # EXACT TITLE MATCH CHECK - Returns 100% if title exists in DB
        # Improved matching: normalize whitespace and punctuation
        # ---------------------------------------------------------
        exact_match_found = False
        exact_match_result = None
        subset_match_result = None
        subset_match_similarity = 0
        
        # Normalize input: lowercase, remove extra whitespace, normalize punctuation
        # More flexible normalization - replace multiple spaces with single space, normalize punctuation
        normalized_input = re.sub(r'\s+', ' ', title.strip().lower())
        # Normalize punctuation: replace colons, dashes, etc. with space for better matching
        normalized_input = re.sub(r'[:;,\-–—]+', ' ', normalized_input)
        normalized_input = re.sub(r'\s+', ' ', normalized_input).strip()
        
        connection = get_connection()
        total_titles_in_db = 0
        if connection:
            try:
                cursor = connection.cursor(dictionary=True)
                # Get total count of titles in database (always fetch fresh count)
                cursor.execute("""
                    SELECT COUNT(*) as total FROM projects
                    WHERE title IS NOT NULL AND title != ''
                """)
                total_result = cursor.fetchone()
                total_titles_in_db = total_result.get('total', 0) if total_result else 0
                print(f"📊 Total titles in database: {total_titles_in_db}")
                
                # Get all titles and check for exact/fuzzy match
                cursor.execute("""
                    SELECT id, title, published_date, program, keywords, objectives, abstract, scope, limitations
                    FROM projects
                    WHERE title IS NOT NULL AND title != ''
                """)
                all_rows = cursor.fetchall()
                
                # Check for exact match and subset matches (case-insensitive, normalized)
                for row in all_rows:
                    db_title = row.get('title', '').strip()
                    if not db_title:
                        continue
                    
                    # Normalize database title the same way
                    normalized_db_title = re.sub(r'\s+', ' ', db_title.lower())
                    normalized_db_title = re.sub(r'[:;,\-–—]+', ' ', normalized_db_title)
                    normalized_db_title = re.sub(r'\s+', ' ', normalized_db_title).strip()
                    
                    # Check for exact match (after normalization)
                    if normalized_input == normalized_db_title:
                        exact_match_found = True
                        exact_match_result = {
                            "id": row.get("id"),
                            "title": row.get("title", ""),
                            "similarity": 100.0,  # Exact match = 100%
                            "published_date": str(row.get("published_date", "")) if row.get("published_date") else "",
                            "program": row.get("program", ""),
                            "keywords": row.get("keywords", ""),
                            "objectives": row.get("objectives", ""),
                            "abstract": row.get("abstract", ""),
                            "scope": row.get("scope", ""),
                            "limitations": row.get("limitations", "")
                        }
                        print(f"✅ Exact title match found! ID: {row.get('id')} - Title: {db_title[:50]}...")
                        break
                    # Also try case-insensitive direct match as fallback (without normalization)
                    elif title.strip().lower() == db_title.strip().lower():
                        exact_match_found = True
                        exact_match_result = {
                            "id": row.get("id"),
                            "title": row.get("title", ""),
                            "similarity": 100.0,  # Exact match = 100%
                            "published_date": str(row.get("published_date", "")) if row.get("published_date") else "",
                            "program": row.get("program", ""),
                            "keywords": row.get("keywords", ""),
                            "objectives": row.get("objectives", ""),
                            "abstract": row.get("abstract", ""),
                            "scope": row.get("scope", ""),
                            "limitations": row.get("limitations", "")
                        }
                        print(f"✅ Exact title match found (case-insensitive)! ID: {row.get('id')} - Title: {db_title[:50]}...")
                        break
                    # Check if input is a subset of database title (or vice versa)
                    # This handles cases where user removes words from an existing title
                    elif not exact_match_found:
                        # Split into words for comparison (filter out very short words and common stop words)
                        stop_words = {'a', 'an', 'the', 'on', 'in', 'of', 'at', 'to', 'for', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could', 'may', 'might', 'must', 'can'}
                        input_words = [w for w in normalized_input.split() if len(w) > 2 and w not in stop_words]
                        db_words = [w for w in normalized_db_title.split() if len(w) > 2 and w not in stop_words]
                        
                        # Convert to sets for intersection
                        input_words_set = set(input_words)
                        db_words_set = set(db_words)
                        
                        # Calculate word overlap
                        if len(input_words_set) > 0 and len(db_words_set) > 0:
                            common_words = input_words_set.intersection(db_words_set)
                            
                            # Calculate coverage in both directions
                            input_coverage = len(common_words) / len(input_words_set) if len(input_words_set) > 0 else 0
                            db_coverage = len(common_words) / len(db_words_set) if len(db_words_set) > 0 else 0
                            
                            # More lenient matching: require at least 3 matching meaningful words
                            # OR if at least 30% of words match (allows matching even when many words are removed)
                            min_matching_words = 3
                            
                            # Check if we have enough matching words OR sufficient coverage
                            has_enough_words = len(common_words) >= min_matching_words
                            has_sufficient_coverage = input_coverage >= 0.3 or db_coverage >= 0.3
                            
                            # Match if we have enough words OR sufficient coverage
                            if has_enough_words or has_sufficient_coverage:
                                # Calculate similarity based on word overlap
                                # Use the higher coverage to determine similarity
                                max_coverage = max(input_coverage, db_coverage)
                                # Also factor in the absolute number of matching words
                                word_match_ratio = len(common_words) / max(len(input_words_set), len(db_words_set))
                                
                                # Combine both factors for similarity score
                                # Higher coverage and more matching words = higher similarity
                                combined_score = (max_coverage * 0.6) + (word_match_ratio * 0.4)
                                
                                # Map to similarity score (75-95% for subset matches)
                                # Even with 30% overlap, give at least 75% similarity if enough words match
                                subset_sim = 75 + (combined_score * 20)  # 75-95% range
                                
                                # Boost similarity if we have many matching words (even if percentage is lower)
                                if len(common_words) >= 5:
                                    subset_sim = min(95, subset_sim + 5)  # Boost by 5% if 5+ words match
                                
                                if subset_sim > subset_match_similarity:
                                    subset_match_similarity = subset_sim
                                    subset_match_result = {
                                        "id": row.get("id"),
                                        "title": row.get("title", ""),
                                        "similarity": round(subset_sim, 2),
                                        "published_date": str(row.get("published_date", "")) if row.get("published_date") else "",
                                        "program": row.get("program", ""),
                                        "keywords": row.get("keywords", ""),
                                        "objectives": row.get("objectives", ""),
                                        "abstract": row.get("abstract", ""),
                                        "scope": row.get("scope", ""),
                                        "limitations": row.get("limitations", "")
                                    }
                                    print(f"✅ Subset match found! ID: {row.get('id')} - Title: {db_title[:50]}... - Similarity: {subset_sim:.2f}% (Matched {len(common_words)}/{len(input_words_set)} input words, {len(common_words)}/{len(db_words_set)} DB words)")
                
                cursor.close()
                connection.close()
            except Exception as e:
                print(f"⚠️ Error checking exact match: {e}")
                import traceback
                traceback.print_exc()
        
        # Load/initialize model if not available
        global model
        if model is None or not hasattr(model, 'encode'):
            print("📊 Loading all-MiniLM-L12-v2 model for semantic search...")
            try:
                model = SentenceTransformer("all-MiniLM-L12-v2")
                print("✅ Model loaded successfully")
            except Exception as e:
                print(f"❌ Error loading SentenceTransformer model: {e}")
                import traceback
                traceback.print_exc()
                # If exact match was found, we can still return it even without model
                if exact_match_found and exact_match_result:
                    # Generate message using Gemma (even if model loading failed, try Gemma)
                    try:
                        gemma_message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
                        if gemma_message and len(gemma_message.strip()) > 10:
                            note_message = gemma_message
                        else:
                            # Retry if message is too short
                            note_message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
                            if not note_message or len(note_message.strip()) < 10:
                                note_message = "Please revise your title as an exact match was found in the database."
                    except Exception as gemma_error:
                        print(f"⚠️ Error generating Gemma message: {gemma_error}")
                        # Try one more time
                        try:
                            note_message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
                            if not note_message or len(note_message.strip()) < 10:
                                note_message = "Please revise your title as an exact match was found in the database."
                        except:
                            note_message = "Please revise your title as an exact match was found in the database."
                    
                    # Get total count for exact match case (model loading failed)
                    total_titles_in_db = 0
                    try:
                        temp_conn = get_connection()
                        if temp_conn:
                            temp_cursor = temp_conn.cursor(dictionary=True)
                            temp_cursor.execute("""
                                SELECT COUNT(*) as total FROM projects
                                WHERE title IS NOT NULL AND title != ''
                            """)
                            total_result = temp_cursor.fetchone()
                            total_titles_in_db = total_result.get('total', 0) if total_result else 0
                            temp_cursor.close()
                            temp_conn.close()
                    except:
                        pass
                    
                    return jsonify({
                        "results": [exact_match_result],
                        "max_similarity": 100.0,
                        "category": "HIGH SIMILARITY",
                        "note": note_message,
                        "total_titles_in_db": total_titles_in_db
                    })
                # Otherwise return error only if we have no matches at all
                # If we have subset match, return it; otherwise return proper no-results message
                if subset_match_result:
                    try:
                        message = generate_gemma_advice(title, subset_match_result.get("title", ""), subset_match_result.get("similarity", 85))
                        if not message or len(message.strip()) < 10:
                            message = generate_gemma_advice(title, subset_match_result.get("title", ""), subset_match_result.get("similarity", 85))
                    except Exception as e:
                        print(f"⚠️ Error generating Gemma message: {e}")
                        message = f"A similar title was found in the database. Please revise your title."
                    
                    return jsonify({
                        "results": [subset_match_result],
                        "max_similarity": subset_match_result.get("similarity", 85),
                        "category": "HIGH SIMILARITY",
                        "note": message,
                        "total_titles_in_db": total_titles_in_db if 'total_titles_in_db' in locals() else 0
                    })
                
                # No matches at all and model failed - generate proper no-results message
                try:
                    unique_message = generate_gemma_advice(title, "", 0)
                    if not unique_message or len(unique_message.strip()) < 10:
                        unique_message = "No similar titles found in the database. Your title appears to be unique."
                except Exception as e:
                    print(f"⚠️ Error generating unique title message: {e}")
                    unique_message = "No similar titles found in the database. Your title appears to be unique."
                
                return jsonify({
                    "error": "Search model not available",
                    "results": [],
                    "max_similarity": 0,
                    "category": "NO SIGNIFICANT SIMILARITY",
                    "note": unique_message,
                    "total_titles_in_db": total_titles_in_db if 'total_titles_in_db' in locals() else 0
                }), 500
        
        # Ensure FAISS index is loaded
        if faiss_index is None or not faiss_metadata:
            print("⚠️ FAISS index not available, loading...")
            load_faiss_index()
            
            if faiss_index is None or not faiss_metadata:
                # Try to build index if it doesn't exist
                print("⚠️ FAISS index not found, building new index...")
                build_faiss_index()
        
        # If exact match found, we can still return it even without FAISS
        if faiss_index is None:
            if exact_match_found and exact_match_result:
                # Return exact match even if FAISS is unavailable - generate message using Gemma
                try:
                    message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
                    # If Gemma didn't generate a good message, retry
                    if not message or len(message.strip()) < 10:
                        message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
                except Exception as e:
                    print(f"⚠️ Error generating Gemma message: {e}")
                    # Try one more time
                    try:
                        message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
                    except:
                        message = "An exact match was found in the database. Please revise your title."
                # Get total count for exact match case (FAISS unavailable)
                total_titles_in_db = 0
                try:
                    temp_conn = get_connection()
                    if temp_conn:
                        temp_cursor = temp_conn.cursor(dictionary=True)
                        temp_cursor.execute("""
                            SELECT COUNT(*) as total FROM projects
                            WHERE title IS NOT NULL AND title != ''
                        """)
                        total_result = temp_cursor.fetchone()
                        total_titles_in_db = total_result.get('total', 0) if total_result else 0
                        temp_cursor.close()
                        temp_conn.close()
                except:
                    pass
                
                return jsonify({
                    "results": [exact_match_result],
                    "max_similarity": 100.0,
                    "category": "HIGH SIMILARITY",
                    "note": message,
                    "total_titles_in_db": total_titles_in_db
                })
            elif subset_match_result:
                # Return subset match even if FAISS is unavailable - generate message using Gemma
                try:
                    message = generate_gemma_advice(title, subset_match_result.get("title", ""), subset_match_result.get("similarity", 85))
                    if not message or len(message.strip()) < 10:
                        message = generate_gemma_advice(title, subset_match_result.get("title", ""), subset_match_result.get("similarity", 85))
                except Exception as e:
                    print(f"⚠️ Error generating Gemma message: {e}")
                    message = f"A similar title was found in the database. Please revise your title."
                
                # Get total count
                total_titles_in_db = 0
                try:
                    temp_conn = get_connection()
                    if temp_conn:
                        temp_cursor = temp_conn.cursor(dictionary=True)
                        temp_cursor.execute("""
                            SELECT COUNT(*) as total FROM projects
                            WHERE title IS NOT NULL AND title != ''
                        """)
                        total_result = temp_cursor.fetchone()
                        total_titles_in_db = total_result.get('total', 0) if total_result else 0
                        temp_cursor.close()
                        temp_conn.close()
                except:
                    pass
                
                return jsonify({
                    "results": [subset_match_result],
                    "max_similarity": subset_match_result.get("similarity", 85),
                    "category": "HIGH SIMILARITY",
                    "note": message,
                    "total_titles_in_db": total_titles_in_db
                })
            # Only return error if model actually failed AND we have no matches
            return jsonify({
                "error": "Search index not available",
                "results": [],
                "max_similarity": 0,
                "category": "NO SIGNIFICANT SIMILARITY",
                "note": "⚠️ Search index is being built. Please try again in a few moments.",
                "total_titles_in_db": total_titles_in_db if 'total_titles_in_db' in locals() else 0
            }), 500
      
        search_query = title.strip()
        
        # Search using FAISS with all-MiniLM-L12-v2 embeddings
        print(f"🔍 Searching with cosine similarity using all-MiniLM-L12-v2...")
        results = search_faiss(search_query, top_k=50, program_filter=program if program else None)
        
        # Also perform keyword matching for single-word or short keyword queries
        # This ensures titles containing the keyword are found even if semantic similarity is low
        search_words = [w.strip().lower() for w in search_query.split() if w.strip()]
        is_keyword_query = len(search_words) <= 3 and all(len(w) >= 3 for w in search_words)
        
        keyword_results = []
        if is_keyword_query and search_words:
            print(f"🔍 Also performing keyword matching for query: '{search_query}'")
            try:
                connection = get_connection()
                if connection:
                    cursor = connection.cursor(dictionary=True)
                    
                    # Get word variants for better matching (e.g., "gamified" -> "gamify", "gamification")
                    def get_word_variants(word):
                        """Get plural/singular and other common variants of a word"""
                        variants = set()
                        w = word.lower()
                        variants.add(w)
                        
                        # Handle past participles ending in -ied (gamified, applied, etc.)
                        if w.endswith('ied') and len(w) > 3:
                            base = w[:-3]
                            variants.add(base + 'y')  # gamified -> gamify
                            variants.add(base + 'ies')  # gamified -> gamifies
                            variants.add(base + 'ying')  # gamified -> gamifying
                            variants.add(base + 'ication')  # gamified -> gamification
                            variants.add(base + 'ications')  # gamified -> gamifications
                        # Handle past participles ending in -ed (not -ied)
                        elif w.endswith('ed') and len(w) > 3 and not w.endswith('ied'):
                            base = w[:-2]
                            variants.add(base)  # applied -> apply
                            variants.add(base + 'e')  # used -> use
                            variants.add(base + 's')  # applied -> applies
                            variants.add(base + 'ing')  # applied -> applying
                            # For -ify verbs: gamify -> gamified
                            if base.endswith('if'):
                                variants.add(base + 'y')  # gamif -> gamify
                                variants.add(base + 'ication')  # gamif -> gamification
                        # Handle -ify verbs
                        elif w.endswith('ify') and len(w) > 3:
                            base = w[:-3]
                            variants.add(base + 'ied')  # gamify -> gamified
                            variants.add(base + 'ies')  # gamify -> gamifies
                            variants.add(base + 'ying')  # gamify -> gamifying
                            variants.add(base + 'ication')  # gamify -> gamification
                            variants.add(base + 'ications')  # gamify -> gamifications
                        # Handle -ification nouns
                        elif w.endswith('ification') and len(w) > 9:
                            base = w[:-9]  # gamification -> gam
                            # For -ification, we need to add 'if' before adding suffixes
                            base_with_if = base + 'if'  # gam -> gamif
                            variants.add(base_with_if + 'y')  # gamif -> gamify
                            variants.add(base_with_if + 'ied')  # gamif -> gamified
                            variants.add(base_with_if + 'ies')  # gamif -> gamifies
                            variants.add(base_with_if + 'ying')  # gamif -> gamifying
                            variants.add(w + 's')  # gamification -> gamifications
                            # Also add the -ification form itself
                            variants.add(w)  # Keep original
                        
                        # Handle plural -> singular
                        if w.endswith('ations'):
                            variants.add(w[:-1])  # applications -> application
                        elif w.endswith('ation'):
                            variants.add(w + 's')  # application -> applications
                        elif w.endswith('ies'):
                            variants.add(w[:-3] + 'y')  # studies -> study
                        elif w.endswith('y') and len(w) > 2 and w[-2] not in 'aeiou':
                            variants.add(w[:-1] + 'ies')  # study -> studies
                        elif w.endswith('es') and len(w) > 3:
                            variants.add(w[:-2])  # processes -> process
                        elif w.endswith('s') and not w.endswith('ss') and len(w) > 3:
                            variants.add(w[:-1])  # apps -> app
                        else:
                            variants.add(w + 's')  # app -> apps
                        
                        return list(variants)
                    
                    # Build keyword search query with word variants
                    conditions = []
                    params = []
                    
                    for word in search_words:
                        # ALWAYS include the exact word first (most important)
                        exact_word = word.lower().strip()
                        
                        # Get word variants for additional matches
                        word_variants = get_word_variants(word)
                        word_variants = list(set(word_variants))
                        
                        # CRITICAL: Always ensure the exact word is included and prioritized
                        # Remove exact word from variants list if present, we'll add it first
                        word_variants = [v for v in word_variants if v != exact_word]
                        # Put exact word first in the list
                        all_search_terms = [exact_word] + word_variants
                        
                        # Build condition for this word and its variants
                        word_conditions = []
                        word_params = []
                        
                        for search_term in all_search_terms:
                            search_param = f"%{search_term}%"
                            # Search in title OR keywords for this search term
                            word_conditions.append("(LOWER(COALESCE(title, '')) LIKE %s OR LOWER(COALESCE(keywords, '')) LIKE %s)")
                            word_params.extend([search_param, search_param])
                        
                        # Combine all search terms with OR (exact word OR any variant can match)
                        word_condition = "(" + " OR ".join(word_conditions) + ")"
                        conditions.append(word_condition)
                        params.extend(word_params)
                    
                    # Use AND logic: all search words must be found
                    like_condition = " AND ".join(conditions)
                    
                    program_condition = ""
                    if program:
                        program_condition = " AND program = %s"
                        params.append(program)
                    
                    keyword_query = f"""
                        SELECT id, title, published_date, program, keywords, objectives, abstract, scope, limitations
                        FROM projects
                        WHERE title IS NOT NULL AND title != '' AND ({like_condition}){program_condition}
                        LIMIT 50
                    """
                    
                    cursor.execute(keyword_query, tuple(params))
                    keyword_rows = cursor.fetchall()
                    
                    # Convert to result format with similarity scores
                    # Give keyword matches a base similarity of 60-80% depending on whether match is in title or keywords
                    for row in keyword_rows:
                        db_title = (row.get('title', '') or '').lower()
                        db_keywords = (row.get('keywords', '') or '').lower()
                        query_lower = search_query.lower()
                        
                        # Check if keyword appears in title (higher score) or keywords field (lower score)
                        # Prioritize exact word matches
                        in_title = any(word.lower() in db_title for word in search_words) or any(variant in db_title for word in search_words for variant in get_word_variants(word))
                        in_keywords = any(word.lower() in db_keywords for word in search_words) or any(variant in db_keywords for word in search_words for variant in get_word_variants(word))
                        
                        # Calculate similarity: higher for title matches, lower for keyword-only matches
                        # Ensure keyword matches are above the 35% threshold and get good visibility
                        if in_title:
                            # Exact word match in title gets highest score
                            exact_match_in_title = any(word.lower() in db_title for word in search_words)
                            similarity = 85.0 if exact_match_in_title else 80.0  # Higher for exact match
                        elif in_keywords:
                            similarity = 70.0  # Match in keywords only - still good enough to show
                        else:
                            similarity = 60.0  # Fallback - still above threshold
                        
                        keyword_results.append({
                            "id": row.get("id"),
                            "title": row.get("title", ""),
                            "similarity": similarity,
                            "published_date": str(row.get("published_date", "")) if row.get("published_date") else "",
                            "program": row.get("program", ""),
                            "keywords": row.get("keywords", ""),
                            "objectives": row.get("objectives", ""),
                            "abstract": row.get("abstract", ""),
                            "scope": row.get("scope", ""),
                            "limitations": row.get("limitations", "")
                        })
                    
                    cursor.close()
                    connection.close()
                    
                    if keyword_results:
                        print(f"✅ Keyword matching found {len(keyword_results)} additional results")
                        # Merge keyword results with FAISS results (avoid duplicates)
                        existing_ids = {r.get("id") for r in results}
                        for kr in keyword_results:
                            if kr.get("id") not in existing_ids:
                                results.append(kr)
                                existing_ids.add(kr.get("id"))
            except Exception as keyword_err:
                print(f"⚠️ Error in keyword matching: {keyword_err}")
                import traceback
                traceback.print_exc()
        
        # If search_faiss failed or returned empty, check if we have exact match
        if not results and exact_match_found and exact_match_result:
            # Return exact match if FAISS search failed - generate message using Gemma
            try:
                message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
                # If Gemma didn't generate a good message, retry
                if not message or len(message.strip()) < 10:
                    message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
            except Exception as e:
                print(f"⚠️ Error generating Gemma message: {e}")
                # Try one more time
                try:
                    message = generate_gemma_advice(title, exact_match_result.get("title", ""), 100.0)
                except:
                    message = "An exact match was found in the database. Please revise your title."
            return jsonify({
                "results": [exact_match_result],
                "max_similarity": 100.0,
                "category": "HIGH SIMILARITY",
                "note": message
            })
        
        # If exact match was found, always include it at the top with 100% similarity
        if exact_match_found and exact_match_result:
            exact_id = exact_match_result["id"]
            exact_title = (exact_match_result.get("title", "") or "").strip().lower()
            # Remove any existing entry with same ID or title from results
            results = [r for r in results if r.get("id") != exact_id and (r.get("title", "") or "").strip().lower() != exact_title]
            # Add exact match at the top with 100% similarity
            results.insert(0, exact_match_result)
            print(f"✅ Exact match added to results: {exact_match_result.get('title', '')[:50]}...")
        
        # If subset match was found, include it in results (even if FAISS didn't find it)
        # But only if it's not already an exact match
        if subset_match_result:
            subset_id = subset_match_result["id"]
            subset_title = (subset_match_result.get("title", "") or "").strip().lower()
            # Check if this subset match is the same as exact match
            if exact_match_found and exact_match_result and exact_match_result.get("id") == subset_id:
                # Skip - it's already the exact match
                subset_match_result = None
            else:
                # Remove any existing entry with same ID or title from results
                results = [r for r in results if r.get("id") != subset_id and (r.get("title", "") or "").strip().lower() != subset_title]
                # Add subset match at the top (after exact match if any)
                insert_pos = 1 if exact_match_found else 0
                results.insert(insert_pos, subset_match_result)
                print(f"✅ Subset match added to results: {subset_match_result.get('title', '')[:50]}...")
        
        # Deduplicate results immediately after combining all sources (by ID and title)
        # This ensures we don't have duplicates before filtering
        seen_ids = {}
        seen_titles = {}
        deduplicated_results = []
        for r in results:
            result_id = r.get("id")
            result_title = (r.get("title", "") or "").strip().lower()
            
            # Check for duplicate by ID
            if result_id and result_id in seen_ids:
                # Duplicate ID found - keep the one with higher similarity
                # BUT always prefer exact matches (100%) over any other score
                existing_sim = seen_ids[result_id].get("similarity", 0)
                current_sim = r.get("similarity", 0)
                # If either is 100%, always keep the 100% one
                if current_sim == 100.0 and existing_sim != 100.0:
                    # Replace with exact match
                    index = deduplicated_results.index(seen_ids[result_id])
                    deduplicated_results[index] = r
                    seen_ids[result_id] = r
                    if result_title:
                        seen_titles[result_title] = r
                elif existing_sim == 100.0 and current_sim != 100.0:
                    # Keep existing exact match, skip current
                    pass
                elif current_sim > existing_sim:
                    # Replace with higher similarity version
                    index = deduplicated_results.index(seen_ids[result_id])
                    deduplicated_results[index] = r
                    seen_ids[result_id] = r
                    if result_title:
                        seen_titles[result_title] = r
                continue
            
            # Check for duplicate by title (normalized) if no ID or ID not seen
            if result_title and result_title in seen_titles:
                # Duplicate title found - keep the one with higher similarity
                # BUT always prefer exact matches (100%) over any other score
                existing_sim = seen_titles[result_title].get("similarity", 0)
                current_sim = r.get("similarity", 0)
                # If either is 100%, always keep the 100% one
                if current_sim == 100.0 and existing_sim != 100.0:
                    # Replace with exact match
                    existing_id = seen_titles[result_title].get("id")
                    if existing_id:
                        index = next((i for i, x in enumerate(deduplicated_results) if x.get("id") == existing_id), -1)
                        if index >= 0:
                            deduplicated_results[index] = r
                            seen_titles[result_title] = r
                            if result_id:
                                seen_ids[result_id] = r
                elif existing_sim == 100.0 and current_sim != 100.0:
                    # Keep existing exact match, skip current
                    pass
                elif current_sim > existing_sim:
                    # Replace with higher similarity version
                    existing_id = seen_titles[result_title].get("id")
                    if existing_id:
                        index = next((i for i, x in enumerate(deduplicated_results) if x.get("id") == existing_id), -1)
                        if index >= 0:
                            deduplicated_results[index] = r
                            seen_titles[result_title] = r
                            if result_id:
                                seen_ids[result_id] = r
                continue
            
            # New unique result - add it
            if result_id:
                seen_ids[result_id] = r
            if result_title:
                seen_titles[result_title] = r
            deduplicated_results.append(r)
        
        # Use deduplicated results for filtering
        results = deduplicated_results
        
        # Filter by minimum similarity threshold (only show relevant results based on cosine similarity)
        # Cosine similarity scores are computed using normalized embeddings from all-MiniLM-L12-v2
        # BUT always include exact matches and subset matches even if they somehow don't meet threshold
        filtered_results = []
        exact_matches_in_filtered = []
        subset_matches_in_filtered = []
        
        for r in results:
            similarity_score = r.get("similarity", 0)  # Cosine similarity percentage (0-100%)
            if similarity_score >= MIN_SIMILARITY_THRESHOLD:
                filtered_results.append(r)
            elif similarity_score == 100.0:  # Always include exact matches
                exact_matches_in_filtered.append(r)
            elif similarity_score >= 85.0:  # Always include subset matches (85%+)
                subset_matches_in_filtered.append(r)
        
        # Add exact matches if they weren't already included
        for exact in exact_matches_in_filtered:
            if exact not in filtered_results:
                filtered_results.insert(0, exact)
        
        # Add subset matches if they weren't already included
        for subset in subset_matches_in_filtered:
            if subset not in filtered_results:
                # Insert after exact matches but before other results
                insert_pos = len([r for r in filtered_results if r.get("similarity", 0) == 100.0])
                filtered_results.insert(insert_pos, subset)
        
        print(f"✅ Found {len(results)} total results, {len(filtered_results)} after filtering (>= {MIN_SIMILARITY_THRESHOLD}% cosine similarity)")
        
        # Additional concept-based filtering: exclude results without meaningful concept overlap
        # This prevents unrelated results from appearing even if they have high embedding similarity
        concept_filtered_results = []
        stop_words_for_concept_check = {
            'a', 'an', 'the', 'on', 'in', 'of', 'at', 'to', 'for', 'with', 'by', 'from', 'as', 'is', 'was', 
            'are', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 
            'should', 'could', 'may', 'might', 'must', 'can', 'and', 'or', 'but', 'not', 'this', 'that', 
            'these', 'those', 'using', 'based', 'application', 'applications', 'implementing', 'technology', 
            'tool', 'tools', 'support', 'alternative', 'integrating', 'information', 'retrieval', 'query', 
            'technique', 'techniques', 'method', 'methods', 'system', 'systems', 'approach', 'approaches',
            'development', 'implementation', 'evaluation', 'analysis', 'study', 'studies', 'project', 
            'projects', 'framework', 'management', 'during', 'about', 'into', 'against', 'through'
        }
        
        # Extract query concepts for concept-based filtering
        normalized_query_text = re.sub(r'[^\w\s-]', ' ', title.strip())
        all_query_words = re.split(r'[\s-]+', normalized_query_text)
        query_concepts_for_filter = set()
        for w in all_query_words:
            w_clean = w.strip().lower()
            if w_clean and w_clean not in stop_words_for_concept_check:
                if len(w_clean) > 3 or (len(w_clean) == 2 and w.isupper()):
                    query_concepts_for_filter.add(w_clean)
        
        MIN_CONCEPT_MATCHES_REQUIRED = 2  # Require at least 2 meaningful concept matches
        
        for r in filtered_results:
            # Skip concept check for exact matches (100%) and very high similarity matches (95%+)
            # These are likely truly similar regardless of concept count
            similarity_score = r.get("similarity", 0)
            if similarity_score >= 95.0:
                concept_filtered_results.append(r)
                continue
            
            # For other results, check concept overlap
            result_title = r.get("title", "")
            if result_title and query_concepts_for_filter:
                # Extract concepts from result title
                normalized_result = re.sub(r'[^\w\s-]', ' ', result_title)
                all_result_words = re.split(r'[\s-]+', normalized_result)
                result_concepts = set()
                for w in all_result_words:
                    w_clean = w.strip().lower()
                    if w_clean and w_clean not in stop_words_for_concept_check:
                        if len(w_clean) > 3 or (len(w_clean) == 2 and w.isupper()):
                            result_concepts.add(w_clean)
                
                # Check if there are enough meaningful concept matches
                if result_concepts:
                    common_concepts = query_concepts_for_filter.intersection(result_concepts)
                    num_shared_concepts = len(common_concepts)
                    
                    # Only include if there are at least MIN_CONCEPT_MATCHES_REQUIRED shared concepts
                    # OR if similarity is very high (90%+) which suggests semantic similarity despite low concept count
                    if num_shared_concepts >= MIN_CONCEPT_MATCHES_REQUIRED or similarity_score >= 90.0:
                        concept_filtered_results.append(r)
                    else:
                        print(f"🚫 Filtered out '{result_title[:60]}...' - insufficient concept overlap ({num_shared_concepts} < {MIN_CONCEPT_MATCHES_REQUIRED} required)")
                else:
                    # If no concepts extracted, only include if similarity is very high
                    if similarity_score >= 90.0:
                        concept_filtered_results.append(r)
            else:
                # If no title or no query concepts, include it (shouldn't happen, but be safe)
                concept_filtered_results.append(r)
        
        print(f"✅ Concept-based filtering: {len(filtered_results)} -> {len(concept_filtered_results)} results")
        
        # Use concept-filtered results
        results = concept_filtered_results
        
        # Sort results by similarity (descending) to ensure max similarity is first
        # This is important for correct category determination
        results = sorted(results, key=lambda x: -x.get("similarity", 0))
        
        # Get max similarity from filtered results for category determination based on cosine similarity
        # This ensures we only consider results that passed the minimum threshold
        max_similarity = 0
        most_similar_title = ""
        
        if results and len(results) > 0:
            max_similarity = results[0]["similarity"]  # Cosine similarity percentage (now guaranteed to be max)
            most_similar_title = results[0]["title"]
        
        
        if exact_match_found and exact_match_result:
            max_similarity = 100.0
            most_similar_title = exact_match_result.get("title", "")
      
        if max_similarity >= 76:
            category = "HIGH SIMILARITY"
        elif max_similarity >= 51:
            category = "PARTIALLY SIMILAR"
        else:
            category = "NO SIGNIFICANT SIMILARITY"
        
        print(f"📊 Category determined using cosine similarity: {category} (Max cosine similarity: {max_similarity}%)")
        
        # If no results after filtering (no truly similar titles), generate message using Gemma
        # BUT if we have an exact match or subset match, always return it
        if not filtered_results:
            # Check if we have an exact match that should be returned
            if exact_match_found and exact_match_result:
                # Return exact match even if no other results
                max_similarity = 100.0
                most_similar_title = exact_match_result.get("title", "")
                category = "HIGH SIMILARITY"
                
                # Generate prescription for exact match using Gemma
                try:
                    message = generate_gemma_advice(title, most_similar_title, max_similarity)
                    # If Gemma didn't generate a good message, retry
                    if not message or len(message.strip()) < 10:
                        message = generate_gemma_advice(title, most_similar_title, max_similarity)
                except Exception as e:
                    print(f"⚠️ Error generating prescription: {e}")
                    # Try one more time
                    try:
                        message = generate_gemma_advice(title, most_similar_title, max_similarity)
                    except:
                        message = "An exact match was found in the database. Please revise your title."
                
                # Get total count for exact match case (no filtered results)
                total_titles_in_db = 0
                try:
                    temp_conn = get_connection()
                    if temp_conn:
                        temp_cursor = temp_conn.cursor(dictionary=True)
                        temp_cursor.execute("""
                            SELECT COUNT(*) as total FROM projects
                            WHERE title IS NOT NULL AND title != ''
                        """)
                        total_result = temp_cursor.fetchone()
                        total_titles_in_db = total_result.get('total', 0) if total_result else 0
                        temp_cursor.close()
                        temp_conn.close()
                except:
                    pass
                
                return jsonify({
                    "results": [exact_match_result],
                    "max_similarity": 100.0,
                    "category": "HIGH SIMILARITY",
                    "note": message,
                    "total_titles_in_db": total_titles_in_db
                })
            # Check if we have a subset match that should be returned
            elif subset_match_result:
                # Return subset match even if no other results
                max_similarity = subset_match_result.get("similarity", 85)
                most_similar_title = subset_match_result.get("title", "")
                category = "HIGH SIMILARITY"
                
                # Generate prescription for subset match using Gemma
                try:
                    message = generate_gemma_advice(title, most_similar_title, max_similarity)
                    if not message or len(message.strip()) < 10:
                        message = generate_gemma_advice(title, most_similar_title, max_similarity)
                except Exception as e:
                    print(f"⚠️ Error generating prescription: {e}")
                    try:
                        message = generate_gemma_advice(title, most_similar_title, max_similarity)
                    except:
                        message = "A similar title was found in the database. Please revise your title."
                
                # Get total count
                total_titles_in_db = 0
                try:
                    temp_conn = get_connection()
                    if temp_conn:
                        temp_cursor = temp_conn.cursor(dictionary=True)
                        temp_cursor.execute("""
                            SELECT COUNT(*) as total FROM projects
                            WHERE title IS NOT NULL AND title != ''
                        """)
                        total_result = temp_cursor.fetchone()
                        total_titles_in_db = total_result.get('total', 0) if total_result else 0
                        temp_cursor.close()
                        temp_conn.close()
                except:
                    pass
                
                return jsonify({
                    "results": [subset_match_result],
                    "max_similarity": max_similarity,
                    "category": category,
                    "note": message,
                    "total_titles_in_db": total_titles_in_db
                })
            
            # No exact match, no subset match, and no results - title is unique
            print(f"⚠️ No results found above {MIN_SIMILARITY_THRESHOLD}% similarity threshold")
            # Generate unique title message using Gemma 3:1b
            try:
                unique_message = generate_gemma_advice(title, "", 0)
                # If Gemma generates a message, use it; otherwise use a simple fallback
                if not unique_message or len(unique_message.strip()) < 10:
                    unique_message = "No similar titles found in the database. Your title appears to be unique."
            except Exception as e:
                print(f"⚠️ Error generating unique title message: {e}")
                unique_message = "No similar titles found in the database. Your title appears to be unique."
            
            # Get total count for unique title case
            total_titles_in_db = 0
            try:
                temp_conn = get_connection()
                if temp_conn:
                    temp_cursor = temp_conn.cursor(dictionary=True)
                    temp_cursor.execute("""
                        SELECT COUNT(*) as total FROM projects
                        WHERE title IS NOT NULL AND title != ''
                    """)
                    total_result = temp_cursor.fetchone()
                    total_titles_in_db = total_result.get('total', 0) if total_result else 0
                    temp_cursor.close()
                    temp_conn.close()
            except:
                pass
            
            return jsonify({
                "results": [],
                "max_similarity": 0,
                "category": "NO SIGNIFICANT SIMILARITY",
                "note": unique_message,
                "total_titles_in_db": total_titles_in_db
            })
        
        # Generate prescription message using Gemma 3:1b
        try:
            message = generate_gemma_advice(title, most_similar_title, max_similarity)
        except Exception as e:
            print(f"⚠️ Error generating prescription: {e}")
            message = f"Similarity analysis: {category} ({max_similarity}%)"

        # Remove duplicates by ID (keep the one with highest similarity)
        # Also deduplicate by title (normalized) in case of ID issues
        seen_ids = {}
        seen_titles = {}  # Track by normalized title as well
        deduplicated_results = []
        for r in results:
            result_id = r.get("id")
            result_title = (r.get("title", "") or "").strip().lower()
            
            # Check for duplicate by ID
            if result_id and result_id in seen_ids:
                # Duplicate ID found - keep the one with higher similarity
                existing_sim = seen_ids[result_id].get("similarity", 0)
                current_sim = r.get("similarity", 0)
                if current_sim > existing_sim:
                    # Replace with higher similarity version
                    index = deduplicated_results.index(seen_ids[result_id])
                    deduplicated_results[index] = r
                    seen_ids[result_id] = r
                    if result_title:
                        seen_titles[result_title] = r
                # Skip this duplicate (keep existing one)
                continue
            
            # Check for duplicate by title (normalized) if no ID or ID not seen
            if result_title and result_title in seen_titles:
                # Duplicate title found - keep the one with higher similarity
                existing_sim = seen_titles[result_title].get("similarity", 0)
                current_sim = r.get("similarity", 0)
                if current_sim > existing_sim:
                    # Replace with higher similarity version
                    existing_id = seen_titles[result_title].get("id")
                    if existing_id:
                        # Find and replace by ID
                        index = next((i for i, x in enumerate(deduplicated_results) if x.get("id") == existing_id), -1)
                        if index >= 0:
                            deduplicated_results[index] = r
                            seen_titles[result_title] = r
                            if result_id:
                                seen_ids[result_id] = r
                # Skip this duplicate (keep existing one)
                continue
            
            # New unique result - add it
            if result_id:
                seen_ids[result_id] = r
            if result_title:
                seen_titles[result_title] = r
            deduplicated_results.append(r)

        # Sort results: exact match first, then by similarity
        sorted_results = sorted(
            deduplicated_results,
            key=lambda x: (x.get("similarity", 0) != 100.0, -x.get("similarity", 0))
        )

        # Always get fresh total count (in case new titles were added)
        try:
            temp_conn = get_connection()
            if temp_conn:
                temp_cursor = temp_conn.cursor(dictionary=True)
                temp_cursor.execute("""
                    SELECT COUNT(*) as total FROM projects
                    WHERE title IS NOT NULL AND title != ''
                """)
                total_result = temp_cursor.fetchone()
                total_titles_in_db = total_result.get('total', 0) if total_result else 0
                temp_cursor.close()
                temp_conn.close()
                print(f"📊 Fresh total count fetched: {total_titles_in_db}")
        except Exception as e:
            print(f"⚠️ Error fetching fresh total count: {e}")
            # Use existing count if fetch fails
        
        # Return all results (no limit, show all related titles)
        return jsonify({
            "results": sorted_results,
            "max_similarity": max_similarity,
            "category": category,
            "note": message,
            "total_titles_in_db": total_titles_in_db
        })

    except Exception as e:
        print("❌ Semantic Search Error:", e)
        import traceback
        traceback.print_exc()
        return jsonify({
            "error": "Failed to perform semantic search",
            "results": [],
            "max_similarity": 0,
            "category": "Not Saturated",
            "note": "An error occurred while searching. Please try again or contact support if the issue persists."
        }), 500


# ---------------------------------------------------------
# FAISS INDEX ENDPOINTS
# ---------------------------------------------------------
@app.route("/rebuild-faiss-index", methods=["POST"])
def rebuild_faiss_index():
    """
    Rebuild the FAISS index from the database.
    Call this endpoint after adding new projects to update the search index.
    """
    try:
        print("🔄 Rebuilding FAISS index...")
        index, metadata = build_faiss_index()
        
        if index is not None:
            return jsonify({
                "success": True,
                "message": f"FAISS index rebuilt successfully with {index.ntotal} vectors"
            })
        else:
            return jsonify({
                "success": False,
                "message": "Failed to rebuild FAISS index"
            }), 500
    except Exception as e:
        print(f"❌ Error rebuilding FAISS index: {e}")
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


@app.route("/faiss-add", methods=["POST"])
def faiss_add_project():
    """
    Add a single project to FAISS index.
    Called by Node.js backend when a new project is added.
    
    Request body:
    {
        "id": 123,
        "title": "Project Title",
        "keywords": "keyword1, keyword2",
        "program": "BSIT",
        "abstract": "...",
        "objectives": "...",
        "scope": "...",
        "limitations": "..."
    }
    """
    try:
        data = request.get_json()
        
        if not data or not data.get("title"):
            return jsonify({"success": False, "message": "Title is required"}), 400
        
        success = add_to_faiss_index(data)
        
        if success:
            return jsonify({
                "success": True,
                "message": f"Project added to FAISS index"
            })
        else:
            return jsonify({
                "success": False,
                "message": "Failed to add project to FAISS index"
            }), 500
            
    except Exception as e:
        print(f"❌ Error in faiss-add: {e}")
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


@app.route("/faiss-remove", methods=["POST"])
def faiss_remove_project():
    """
    Remove a project from FAISS index.
    Called by Node.js backend when a project is deleted.
    
    Request body:
    {
        "id": 123
    }
    """
    try:
        data = request.get_json()
        project_id = data.get("id")
        
        if not project_id:
            return jsonify({"success": False, "message": "Project ID is required"}), 400
        
        success = remove_from_faiss_index(project_id)
        
        if success:
            return jsonify({
                "success": True,
                "message": f"Project removed from FAISS index"
            })
        else:
            return jsonify({
                "success": False,
                "message": "Failed to remove project from FAISS index"
            }), 500
            
    except Exception as e:
        print(f"❌ Error in faiss-remove: {e}")
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


@app.route("/faiss-update", methods=["POST"])
def faiss_update_project():
    """
    Update a project in FAISS index (remove old, add new).
    Called by Node.js backend when a project is updated.
    """
    try:
        data = request.get_json()
        project_id = data.get("id")
        
        if not project_id or not data.get("title"):
            return jsonify({"success": False, "message": "ID and title are required"}), 400
        
        # Remove old and add new
        remove_from_faiss_index(project_id)
        success = add_to_faiss_index(data)
        
        if success:
            return jsonify({
                "success": True,
                "message": f"Project updated in FAISS index"
            })
        else:
            return jsonify({
                "success": False,
                "message": "Failed to update project in FAISS index"
            }), 500
            
    except Exception as e:
        print(f"❌ Error in faiss-update: {e}")
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


def extract_keywords_from_title(title_text):
    """
    Extract meaningful keywords from a title, excluding stopwords.
    """
    if not title_text:
        return []
    
    # Clean and split
    cleaned = clean_text(title_text)
    words = cleaned.split()
    
    # Filter out stopwords and short words
    keywords = [w for w in words if len(w) >= 4 and w not in STOPWORDS]
    
    # Return top 5-7 keywords
    return keywords[:7]


def clean_generated_text(text):
 
    if not text:
        return ""
    
    # Remove common artifacts
    text = re.sub(r'\d+:\s*\n', '', text)  # Remove lines like "1:", "2:", etc.
    text = re.sub(r'^\d+\.\s*$', '', text, flags=re.MULTILINE)  # Remove standalone numbers
    
    # Split into sentences
    sentences = re.split(r'[.!?]+\s+', text)
    cleaned_sentences = []
    seen_phrases = set()
    
    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence or len(sentence) < 10:
            continue
        
        # Remove sentences that are just numbers or single words
        if re.match(r'^\d+[\s:]*$', sentence):
            continue
        
        # Remove very short or incomplete sentences
        if len(sentence.split()) < 3:
            continue
        
        # Check for repetition (if sentence is too similar to previous ones)
        sentence_lower = sentence.lower()
        is_duplicate = False
        for seen in seen_phrases:
            # Check if sentences are too similar (more than 80% word overlap)
            words1 = set(sentence_lower.split())
            words2 = set(seen.split())
            if len(words1) > 0 and len(words2) > 0:
                overlap = len(words1 & words2) / max(len(words1), len(words2))
                if overlap > 0.8:
                    is_duplicate = True
                    break
        
        if not is_duplicate:
            cleaned_sentences.append(sentence)
            seen_phrases.add(sentence_lower)
    
    return '. '.join(cleaned_sentences) + '.' if cleaned_sentences else text



def generate_gemma_advice(title, most_similar_title, similarity_percent):
    """
    Generate recommendation message using Gemma 3:1b.
    Returns only the recommendation section based on similarity score.
    """

    if not title:
        return "Please provide a research title for analysis."
    
    # Handle case when no similar titles found (similarity is 0 or very low)
    if similarity_percent == 0 or (not most_similar_title and similarity_percent < 35):
        # Generate message for unique title scenario using Gemma 3:1b - short and enthusiastic
        prompt = f"""A researcher has proposed this research title: "{title}"

After searching the entire database thoroughly, no similar or matching research titles were found. This indicates that the title is original and unique.

Generate ONE short, enthusiastic message (1-2 sentences) informing the researcher that:
- Their title is unique and they've found no matches in the database
- This is great news and an exciting start to their work

Write ONLY ONE message. Do not provide multiple options. Keep it short, enthusiastic, and natural. Do not use bullet points or numbered options.
Response:"""

        try:
            response = ollama.generate(
                model=OLLAMA_MODEL,
                prompt=prompt,
                options={
                    'temperature': 0.8,  # Higher temperature for more creative/natural paraphrasing
                    'top_p': 0.9,
                    'top_k': 40,
                    'num_predict': 250
                }
            )
            generated_text = response.get('response', '').strip()
            
            # Extract response after "Response:" if present
            if "Response:" in generated_text:
                generated_text = generated_text.split("Response:", 1)[-1].strip()
            
            # Clean up any formatting artifacts but keep the message natural
            generated_text = re.sub(r'^(Response|Message|Note|Output):\s*', '', generated_text, flags=re.IGNORECASE)
            # Remove any "Option 1", "Option 2", "Option 3" text and keep only the message
            generated_text = re.sub(r'\*\*Option\s+\d+[^:]*:\*\*\s*', '', generated_text, flags=re.IGNORECASE)
            generated_text = re.sub(r'Option\s+\d+[^:]*:\s*', '', generated_text, flags=re.IGNORECASE)
            generated_text = re.sub(r'\*\*[^*]+\*\*:\s*', '', generated_text)  # Remove any bold headers
            generated_text = generated_text.strip()
            
            # If there are multiple quoted messages, extract only the first one (Option 3 style - short & enthusiastic)
            if '"' in generated_text:
                # Extract the first complete quoted message
                quoted_matches = re.findall(r'"([^"]+)"', generated_text)
                if quoted_matches:
                    # Use the shortest one (Option 3 style)
                    generated_text = min(quoted_matches, key=len)
            # Remove any remaining option markers
            generated_text = re.sub(r'^Option\s+\d+[^:]*:\s*', '', generated_text, flags=re.IGNORECASE | re.MULTILINE)
            
            # Ensure the message is meaningful and mentions key concepts
            if generated_text and len(generated_text) > 20:
                # Check if it mentions the key concepts (similar titles, unique, database)
                key_concepts = [
                    "similar" in generated_text.lower(),
                    "unique" in generated_text.lower() or "original" in generated_text.lower(),
                    "found" in generated_text.lower() or "no" in generated_text.lower() or "database" in generated_text.lower()
                ]
                if any(key_concepts):
                    return generated_text
            
            # Retry with a more direct prompt if first attempt was too generic
            retry_prompt = f"""After searching the database, no similar research titles were found for: "{title}"

Write ONE short, enthusiastic message (1-2 sentences) telling the researcher this is great news - their title is unique and they've found no matches in the database. This is an exciting start to their work. Write only one message, do not provide multiple options.
Response:"""
            
            try:
                retry_response = ollama.generate(
                    model=OLLAMA_MODEL,
                    prompt=retry_prompt,
                    options={
                        'temperature': 0.85,  
                        'top_p': 0.95,
                        'top_k': 40,
                        'num_predict': 200
                    }
                )
                retry_text = retry_response.get('response', '').strip()
                if "Response:" in retry_text:
                    retry_text = retry_text.split("Response:", 1)[-1].strip()
                # Remove any option markers
                retry_text = re.sub(r'\*\*Option\s+\d+[^:]*:\*\*\s*', '', retry_text, flags=re.IGNORECASE)
                retry_text = re.sub(r'Option\s+\d+[^:]*:\s*', '', retry_text, flags=re.IGNORECASE)
                retry_text = re.sub(r'\*\*[^*]+\*\*:\s*', '', retry_text)
                # Extract first quoted message if multiple exist
                if '"' in retry_text:
                    quoted_matches = re.findall(r'"([^"]+)"', retry_text)
                    if quoted_matches:
                        retry_text = min(quoted_matches, key=len)
                retry_text = retry_text.strip()
                if retry_text and len(retry_text) > 20:
                    # Validate it conveys the right meaning
                    if ("similar" in retry_text.lower() or "match" in retry_text.lower() or "duplicate" in retry_text.lower()) and \
                       ("unique" in retry_text.lower() or "original" in retry_text.lower() or "distinct" in retry_text.lower()):
                        return retry_text
            except Exception as retry_error:
                print(f"⚠️ Retry attempt failed: {retry_error}")
                
        except Exception as e:
            print(f"⚠️ Error generating unique title message with Gemma: {e}")
            # Try one final attempt with ultra-simple prompt
            try:
                final_prompt = f"""Tell the researcher in ONE short, enthusiastic message that no similar titles were found for "{title}" and their title is unique. This is great news and an exciting start. Write only one message, no options.
Response:"""
                final_response = ollama.generate(
                    model=OLLAMA_MODEL,
                    prompt=final_prompt,
                    options={'temperature': 0.7, 'num_predict': 150}
                )
                final_text = final_response.get('response', '').strip()
                if "Response:" in final_text:
                    final_text = final_text.split("Response:", 1)[-1].strip()
                if final_text and len(final_text) > 15:
                    return final_text
            except:
                pass
        
        # Last resort fallback - should rarely happen
        print("⚠️ All Gemma attempts failed, using minimal fallback")
        return "No similar titles found in the database. Your title appears to be unique."
    
    # Special handling for 100% exact match - must tell user it's an exact match and advise revision
    if similarity_percent == 100.0 and most_similar_title:
        # Generate message for exact match scenario using Gemma 3:1b
        prompt = f"""A researcher is proposing this research title: "{title}"

An EXACT MATCH (100% identical) was found in the database. The existing title is: "{most_similar_title}"

This means the proposed title already exists in the database and is identical to an existing research project.

Generate a clear, helpful recommendation (1-2 sentences) that:
- Informs the researcher that an exact match was found in the database
- Advises them to revise their title significantly or choose a different research focus
- Be direct and actionable

Write it naturally and professionally. Only provide the recommendation text.
Response:"""
        
        try:
            response = ollama.generate(
                model=OLLAMA_MODEL,
                prompt=prompt,
                options={
                    'temperature': 0.7,
                    'top_p': 0.9,
                    'top_k': 40,
                    'num_predict': 200
                }
            )
            generated_text = response.get('response', '').strip()
            
            # Extract response after "Response:" if present
            if "Response:" in generated_text:
                generated_text = generated_text.split("Response:", 1)[-1].strip()
            
            # Clean up any section headers
            generated_text = re.sub(r'^(AI Analysis|NLP Similarity Result|Recommendation):\s*', '', generated_text, flags=re.IGNORECASE | re.MULTILINE)
            generated_text = generated_text.strip()
            
            # Validate that it mentions exact match or revision
            if generated_text and len(generated_text) > 20:
                key_indicators = [
                    "exact" in generated_text.lower() or "identical" in generated_text.lower() or "match" in generated_text.lower() or "found" in generated_text.lower(),
                    "revise" in generated_text.lower() or "change" in generated_text.lower() or "modify" in generated_text.lower() or "different" in generated_text.lower()
                ]
                if any(key_indicators):
                    return generated_text
            
            # Retry with simpler prompt if first attempt wasn't good
            retry_prompt = f"""The research title "{title}" was found as an EXACT MATCH (100%) in the database: "{most_similar_title}"

Write a brief recommendation (1-2 sentences) telling the researcher to revise their title because it already exists.
Response:"""
            
            try:
                retry_response = ollama.generate(
                    model=OLLAMA_MODEL,
                    prompt=retry_prompt,
                    options={
                        'temperature': 0.6,
                        'top_p': 0.9,
                        'top_k': 30,
                        'num_predict': 150
                    }
                )
                retry_text = retry_response.get('response', '').strip()
                if "Response:" in retry_text:
                    retry_text = retry_text.split("Response:", 1)[-1].strip()
                retry_text = re.sub(r'^(AI Analysis|NLP Similarity Result|Recommendation):\s*', '', retry_text, flags=re.IGNORECASE | re.MULTILINE)
                retry_text = retry_text.strip()
                
                if retry_text and len(retry_text) >= 15:
                    return retry_text
            except Exception as retry_error:
                print(f"⚠️ Retry attempt for exact match failed: {retry_error}")
                
        except Exception as e:
            print(f"⚠️ Error generating exact match message with Gemma: {e}")
            # Try one final attempt
            try:
                final_prompt = f"""Title "{title}" is an exact match (100%) with "{most_similar_title}" in the database. Recommend revising the title.
Response:"""
                final_response = ollama.generate(
                    model=OLLAMA_MODEL,
                    prompt=final_prompt,
                    options={'temperature': 0.5, 'num_predict': 100}
                )
                final_text = final_response.get('response', '').strip()
                if "Response:" in final_text:
                    final_text = final_text.split("Response:", 1)[-1].strip()
                # Remove any option markers
                final_text = re.sub(r'\*\*Option\s+\d+[^:]*:\*\*\s*', '', final_text, flags=re.IGNORECASE)
                final_text = re.sub(r'Option\s+\d+[^:]*:\s*', '', final_text, flags=re.IGNORECASE)
                final_text = re.sub(r'\*\*[^*]+\*\*:\s*', '', final_text)
                # Extract first quoted message if multiple exist
                if '"' in final_text:
                    quoted_matches = re.findall(r'"([^"]+)"', final_text)
                    if quoted_matches:
                        final_text = min(quoted_matches, key=len)
                final_text = final_text.strip()
                if final_text and len(final_text) >= 15:
                    return final_text
            except:
                pass
        
        # Last resort - very minimal fallback (should rarely happen)
        print("⚠️ All Gemma attempts for exact match failed, using minimal fallback")
        return "An exact match for this title was found in the database. Please revise your title significantly or choose a different research focus."
    

    if similarity_percent >= 76:
        category = "HIGH SIMILARITY"
    elif similarity_percent >= 51:
        category = "PARTIALLY SIMILAR"
    else:
        category = "NO SIGNIFICANT SIMILARITY"
    
    # Build prompt for Gemma 3:1b to generate simple, easy-to-understand recommendation
    # Map category to simple descriptions
    if category == "HIGH SIMILARITY":
        similarity_desc = "very similar"
        action_guidance = "Tell the researcher their title is VERY SIMILAR to an existing one and they MUST revise it significantly or choose a different focus."
    elif category == "PARTIALLY SIMILAR":
        similarity_desc = "somewhat similar"
        action_guidance = "Tell the researcher their title is SOMEWHAT SIMILAR but different enough. They can proceed, but should consider making it more specific or unique to avoid confusion."
    else:  # NO SIGNIFICANT SIMILARITY
        similarity_desc = "not very similar"
        # Sub-categories for NO SIGNIFICANT SIMILARITY
        if similarity_percent >= 30:
            # 30-51%: Can use but need to enhance it more
            action_guidance = "Tell the researcher their title is NOT VERY SIMILAR to existing ones. They CAN USE the title, but they NEED TO ENHANCE IT MORE to make it clearer and more specific."
        else:
            # Below 30%: Can use with refinement, then proceed with confidence
            action_guidance = "Tell the researcher their title is NOT VERY SIMILAR to existing ones. They CAN USE the title, but should do ANOTHER REFINEMENT to polish it, then they can proceed with confidence."
    
    prompt = f"""A researcher wants to use this title: "{title}"

A similar title was found in the database: "{most_similar_title if most_similar_title else 'None found'}"

The similarity is {similarity_percent}% - this means the titles are {similarity_desc}.

IMPORTANT: Based on the similarity level, you must write a recommendation that matches:
- If similarity is 76% or higher (VERY SIMILAR): Tell them to revise the title significantly
- If similarity is 51-75% (SOMEWHAT SIMILAR): Tell them they can proceed but should make it more specific
- If similarity is 30-51% (NOT VERY SIMILAR): Tell them they CAN USE the title but NEED TO ENHANCE IT MORE
- If similarity is below 30% (NOT VERY SIMILAR): Tell them they CAN USE the title, but should do ANOTHER REFINEMENT, then they can proceed with confidence

{action_guidance}

Write a simple, clear recommendation in plain language (1-2 sentences). Use simple words that anyone can understand. Be direct and match the similarity level exactly.

Response:"""

    try:
        response = ollama.generate(
            model=OLLAMA_MODEL,
            prompt=prompt,
            options={
                'temperature': 0.7,
                'top_p': 0.9,
                'top_k': 40,
                'num_predict': 200
            }
        )
        generated_text = response.get('response', '').strip()
        
        # Extract response after "Response:" if present
        if "Response:" in generated_text:
            generated_text = generated_text.split("Response:", 1)[-1].strip()
        
        # Clean up any section headers that might have been generated
        generated_text = re.sub(r'^(AI Analysis|NLP Similarity Result|Recommendation):\s*', '', generated_text, flags=re.IGNORECASE | re.MULTILINE)
        generated_text = generated_text.strip()
        
        # Ensure we have a valid recommendation - retry if too short
        if not generated_text or len(generated_text) < 20:
            # Retry with a simpler, more direct prompt - use category to ensure consistency
            if category == "HIGH SIMILARITY":
                retry_action = "Tell them to change the title because it's too similar to existing research."
            elif category == "PARTIALLY SIMILAR":
                retry_action = "Tell them they can proceed but should make the title more specific or unique."
            else:  # NO SIGNIFICANT SIMILARITY
                # Sub-categories for NO SIGNIFICANT SIMILARITY
                if similarity_percent >= 30:
                    retry_action = "Tell them they CAN USE the title but NEED TO ENHANCE IT MORE to make it clearer."
                else:
                    retry_action = "Tell them they CAN USE the title, but should do ANOTHER REFINEMENT, then they can proceed with confidence."
            
            retry_prompt = f"""Title: "{title}"
Similarity: {similarity_percent}% ({category})

{retry_action}

Write a simple recommendation (1-2 sentences) in plain language. Match the similarity level exactly - do not say 'very similar' if it's only somewhat similar or not very similar.

Response:"""
            
            try:
                retry_response = ollama.generate(
                    model=OLLAMA_MODEL,
                    prompt=retry_prompt,
                    options={
                        'temperature': 0.6,
                        'top_p': 0.9,
                        'top_k': 30,
                        'num_predict': 150
                    }
                )
                retry_text = retry_response.get('response', '').strip()
                if "Response:" in retry_text:
                    retry_text = retry_text.split("Response:", 1)[-1].strip()
                retry_text = re.sub(r'^(AI Analysis|NLP Similarity Result|Recommendation):\s*', '', retry_text, flags=re.IGNORECASE | re.MULTILINE)
                retry_text = retry_text.strip()
                
                if retry_text and len(retry_text) >= 20:
                    return retry_text
            except Exception as retry_error:
                print(f"⚠️ Retry attempt failed: {retry_error}")
        
        # If still no valid response, try one more ultra-simple attempt
        if not generated_text or len(generated_text) < 20:
            try:
                simple_prompt = f"""Recommendation for research title "{title}" with {similarity_percent}% similarity:
Response:"""
                simple_response = ollama.generate(
                    model=OLLAMA_MODEL,
                    prompt=simple_prompt,
                    options={'temperature': 0.5, 'num_predict': 100}
                )
                simple_text = simple_response.get('response', '').strip()
                if "Response:" in simple_text:
                    simple_text = simple_text.split("Response:", 1)[-1].strip()
                if simple_text and len(simple_text) >= 15:
                    return simple_text
            except:
                pass
        
        # Only return short/empty text if all attempts fail (should be rare)
        return generated_text if generated_text else "Please try again."
        
    except Exception as e:
        print(f"⚠️ Ollama generation error: {e}")
        # Try emergency retry if initial call failed
        try:
            emergency_prompt = f"""Give a recommendation for research title "{title}" with {similarity_percent}% similarity.
Response:"""
            emergency_response = ollama.generate(
                model=OLLAMA_MODEL,
                prompt=emergency_prompt,
                options={'temperature': 0.5, 'num_predict': 100}
            )
            emergency_text = emergency_response.get('response', '').strip()
            if "Response:" in emergency_text:
                emergency_text = emergency_text.split("Response:", 1)[-1].strip()
            if emergency_text and len(emergency_text) >= 15:
                return emergency_text
        except:
            pass
        
        # Last resort - should rarely happen
        return "Unable to generate recommendation at this time. Please try again."


# ---------------------------------------------------------
# POPULAR RESEARCH TOPICS ENDPOINT - Dynamic clustering from search_logs
# ---------------------------------------------------------
def clean_search_term(term):
    if not term:
        return ""
    
    # Convert to lowercase
    cleaned = term.lower().strip()
    
    # Remove special characters (keep only alphanumeric and spaces)
    cleaned = re.sub(r'[^\w\s]', ' ', cleaned)
    
    # Remove stopwords
    words = cleaned.split()
    filtered_words = [w for w in words if w not in STOPWORDS and len(w) >= 3]
    
    return " ".join(filtered_words)


def extract_meaningful_phrases(search_terms):
    """
    Extract meaningful phrases (bigrams/trigrams) from search terms.
    Uses frequency and co-occurrence to identify important phrases.
    
    Args:
        search_terms: List of search term strings
        
    Returns:
        dict: {phrase: frequency}
    """
    phrase_freq = defaultdict(int)
    
    for term in search_terms:
        words = term.split()
        
        # Extract bigrams
        for i in range(len(words) - 1):
            bigram = f"{words[i]} {words[i+1]}"
            if len(bigram) >= 6:  # Minimum meaningful length
                phrase_freq[bigram] += 1
        
        # Extract trigrams
        for i in range(len(words) - 2):
            trigram = f"{words[i]} {words[i+1]} {words[i+2]}"
            if len(trigram) >= 9:  # Minimum meaningful length
                phrase_freq[trigram] += 1
    
    return phrase_freq



def generate_topic_from_tfidf(tfidf_vectorizer, feature_names, top_indices, min_score=0.1):

    if not top_indices or len(top_indices) == 0:
        return "General Research"
    
    # Get top terms from TF-IDF
    top_terms = []
    for idx in top_indices[:4]:  # Limit to 4 terms max
        if idx < len(feature_names):
            term = feature_names[idx]
            # Skip if it's a generic term
            if term not in GENERIC_RESEARCH_TERMS and len(term) >= 3:
                top_terms.append(term)
    
    if not top_terms:
        return "General Research"
    
    # Remove duplicates while preserving order
    seen = set()
    unique_terms = []
    for term in top_terms:
        term_lower = term.lower()
        if term_lower not in seen:
            seen.add(term_lower)
            unique_terms.append(term)
    
    # Limit to 1-4 words
    unique_terms = unique_terms[:4]
    
    # Check for invalid patterns
    if len(unique_terms) == 1:
        single_term = unique_terms[0].lower()
        if single_term in ['science', 'life', 'research', 'topic', 'study', 'analysis']:
            return "General Research"
    
    # Check for repeated words in the same term (e.g., "crimes crimes")
    final_terms = []
    for term in unique_terms:
        words = term.split()
        # Remove duplicate words within the term
        seen_words = set()
        unique_words = []
        for word in words:
            if word.lower() not in seen_words:
                seen_words.add(word.lower())
                unique_words.append(word)
        if unique_words:
            final_terms.append(" ".join(unique_words))
    
    if not final_terms:
        return "General Research"
    
    # Create topic label (1-4 words)
    topic_label = " ".join(final_terms[:4])
    
    # Validate length
    if len(topic_label) > 50 or len(topic_label.split()) > 4:
        # Take only first 2 terms
        topic_label = " ".join(final_terms[:2])
    
    # Title case
    words = topic_label.split()
    title_cased = []
    small_words = {'and', 'or', 'of', 'in', 'on', 'the', 'a', 'an', 'for', 'with'}
    for i, word in enumerate(words):
        if i == 0 or word.lower() not in small_words:
            title_cased.append(word.capitalize())
        else:
            title_cased.append(word.lower())
    
    return " ".join(title_cased)


# ---------------------------------------------------------
# HELPER FUNCTION - Detect if text is human-readable (not gibberish)
# ---------------------------------------------------------
def is_human_readable(text):
    """
    Check if a word or phrase is human-readable (not gibberish).
    
    Gibberish detection criteria:
    1. Must contain at least one vowel
    2. Cannot have more than 4 consecutive consonants
    3. Must be at least 2 characters long
    4. Must contain mostly alphabetic characters
    5. Check against common word patterns
    
    Args:
        text (str): The text to check
        
    Returns:
        bool: True if human-readable, False if gibberish
    """
    if not text or len(text.strip()) < 2:
        return False
    
    text = text.lower().strip()
    
    # Check each word in the text
    words = text.split()
    for word in words:
        # Remove non-alphabetic characters for checking
        alpha_word = ''.join(c for c in word if c.isalpha())
        
        if len(alpha_word) < 2:
            continue
        
        # Check if word has at least one vowel
        vowels = set('aeiou')
        has_vowel = any(c in vowels for c in alpha_word)
        if not has_vowel and len(alpha_word) > 2:
            return False
        
        # Check for too many consecutive consonants (more than 4)
        consonants = set('bcdfghjklmnpqrstvwxyz')
        consecutive_consonants = 0
        max_consecutive = 0
        for c in alpha_word:
            if c in consonants:
                consecutive_consonants += 1
                max_consecutive = max(max_consecutive, consecutive_consonants)
            else:
                consecutive_consonants = 0
        
        if max_consecutive > 4:
            return False
        
        # Check vowel-to-consonant ratio (should be reasonable)
        vowel_count = sum(1 for c in alpha_word if c in vowels)
        consonant_count = len(alpha_word) - vowel_count
        
        # If word is longer than 4 chars, it should have at least 20% vowels
        if len(alpha_word) > 4 and vowel_count / len(alpha_word) < 0.15:
            return False
        
        # Check for repeated characters (more than 2 same char in a row)
        for i in range(len(alpha_word) - 2):
            if alpha_word[i] == alpha_word[i+1] == alpha_word[i+2]:
                return False
    
    return True


@app.route("/popular-research-topics", methods=["GET"])
def popular_research_topics():
    """
    Get the most popular research topics from user search logs.
    Returns the most searched terms with their counts, filtered for human readability.
    Only displays complete, meaningful search terms (not fragmented or nonsense).
    """
    try:
        # Always return top 10 highest counts
        limit = 10
        
        print(f"📊 Fetching top 10 most popular research topics from search_logs (by search count)...")
        
        connection = get_connection()
        if not connection:
            print("❌ Database connection failed")
            return jsonify({
                "success": False,
                "error": "Database connection failed",
                "topics": []
            }), 500
        
        try:
            cursor = connection.cursor(dictionary=True)
            
            # Step 1: Fetch search terms with their frequencies from search_logs
            # COUNT(*) gives us how many times each search_term was searched
            cursor.execute("""
                SELECT search_term, COUNT(*) as frequency
                FROM search_logs
                WHERE search_term IS NOT NULL 
                  AND search_term != ''
                  AND TRIM(search_term) != ''
                GROUP BY search_term
                HAVING frequency > 0
                ORDER BY frequency DESC
            """)
            rows = cursor.fetchall()
            cursor.close()
            connection.close()
            
            print(f"📋 Found {len(rows)} unique search terms with frequencies")
            
            # Debug: Print first few rows to see what we're getting
            if rows:
                print(f"🔍 Sample data from database (first 3 rows):")
                for i, row in enumerate(rows[:3], 1):
                    print(f"   Row {i}: {row}")
                    print(f"   - Keys: {list(row.keys())}")
                    print(f"   - search_term: '{row.get('search_term')}'")
                    print(f"   - frequency: {row.get('frequency')} (type: {type(row.get('frequency'))})")
            
            if not rows:
                print("⚠️ No search terms found in database")
                return jsonify({
                    "success": True,
                    "topics": []
                })
            
            # Step 2: Filter and validate search terms
            topics_list = []
            filtered_count = 0
            total_processed = 0
            
            for row in rows:
                total_processed += 1
                search_term = (row.get('search_term') or '').strip()
                
                # Try different possible column names for frequency
                frequency = row.get('frequency') or row.get('Frequency') or row.get('FREQUENCY') or row.get('count') or row.get('Count') or 0
                
                # Convert to int, handling different types
                try:
                    if isinstance(frequency, (int, float)):
                        frequency = int(frequency)
                    elif isinstance(frequency, str):
                        frequency = int(float(frequency))
                    else:
                        frequency = 0
                except (ValueError, TypeError):
                    frequency = 0
                
                # Debug first few items
                if total_processed <= 3:
                    print(f"🔍 Processing row {total_processed}: search_term='{search_term}', frequency={frequency} (raw: {row.get('frequency')})")
                
                # Skip if empty or zero frequency
                if not search_term or frequency == 0:
                    filtered_count += 1
                    if total_processed <= 3:
                        print(f"   ⚠️ Skipping: empty term or zero frequency")
                    continue
                
                # Split into words to check if it's a full title or just keywords
                words = search_term.split()
                
                # Check for comma-separated keywords vs full titles with commas
                # Distinguish between:
                # - Comma-separated keywords: "application,banana,mobile" (short parts, 1-3 words each)
                # - Full titles with commas: "ENTERPRISE DEVELOPMENT PROJECT ON MANSANITAS TUPIG IN THE CITY OF MATI, DAVAO ORIENTAL" (long title, 5+ words total)
                if ',' in search_term:
                    # Split by comma to check each part
                    comma_parts = [part.strip() for part in search_term.split(',') if part.strip()]
                    
                    # If it's a long title (5+ words total), it's likely a full title even with commas
                    if len(words) >= 5:
                        # Long title with comma - likely a full title (e.g., "PROJECT IN CITY, LOCATION")
                        print(f"   ✅ Including: long title with comma ({len(words)} words) - '{search_term[:60]}...'")
                    else:
                        # Check if comma-separated parts are all short (1-3 words each) - these are keywords
                        all_parts_short = all(len(part.split()) <= 3 for part in comma_parts)
                        if all_parts_short and len(comma_parts) > 1:
                            # Short comma-separated keywords - filter out
                            filtered_count += 1
                            if total_processed <= 5:
                                print(f"   ⚠️ Skipping: comma-separated keywords (fragmented) - '{search_term}'")
                            continue
                        else:
                            # Mixed - might be a title, include it
                            print(f"   ✅ Including: mixed format with comma - '{search_term[:60]}...'")
                
                # Filter out single words or very short phrases (2 words or less) - these are keywords, not full titles
                # Only show full titles (3+ words) that look like complete research titles
                if len(words) <= 2:
                    filtered_count += 1
                    if total_processed <= 5:
                        print(f"   ⚠️ Skipping: too short (1-2 words, likely keyword) - '{search_term}'")
                    continue
                
                # Filter out gibberish/non-human-readable terms
                if not is_human_readable(search_term):
                    filtered_count += 1
                    if total_processed <= 5:
                        print(f"   ⚠️ Skipping: not human readable - '{search_term}'")
                    continue
                
                # Filter out fragmented/nonsense terms:
                # - Too short (less than 5 characters for a full title) - relaxed from 10 to allow more titles
                if len(search_term) < 5:
                    filtered_count += 1
                    if total_processed <= 5:
                        print(f"   ⚠️ Skipping: too short (less than 5 chars) - '{search_term}'")
                    continue
                
                # - Too many single characters or fragments
                single_char_words = sum(1 for w in words if len(w) == 1)
                if single_char_words > len(words) / 2:  # More than half are single chars
                    continue
                
                # - Contains too many numbers (likely not a research topic)
                digit_count = sum(1 for c in search_term if c.isdigit())
                if digit_count > len(search_term) / 2:  # More than half are digits
                    continue
                
                # - Check for repeated nonsense patterns (e.g., "aaa", "abc abc")
                if len(set(words)) == 1 and len(words) > 2:  # Same word repeated many times
                    continue
                
                # Keep the original search term as-is (it's a full title that was searched)
                # Only normalize whitespace (multiple spaces to single space)
                formatted_term = " ".join(search_term.split())
                
                topics_list.append({
                    "topic": formatted_term,
                    "count": frequency  # Number of times this search term was searched
                })
            
            print(f"📊 Filtering summary: {len(topics_list)} passed filters out of {total_processed} total (filtered out: {filtered_count})")
            
            # Step 3: Sort by count descending (highest counts first)
            topics_list.sort(key=lambda x: x["count"], reverse=True)
            
            # Step 4: Get top 10 highest counts
            result_topics = topics_list[:limit]
            
            # Debug: Print top results with their counts
            if result_topics:
                print(f"📊 Top {len(result_topics)} research topics by search count:")
                for i, topic in enumerate(result_topics, 1):
                    print(f"   {i}. '{topic['topic']}': {topic['count']} searches")
            else:
                print("⚠️ No topics passed the filters!")
                # If no topics passed, let's see what we have
                if topics_list:
                    print(f"   But we have {len(topics_list)} topics in list before limit")
                else:
                    print(f"   topics_list is empty after filtering")
            
            print(f"✅ Generated {len(result_topics)} popular research topics (top {limit} by search count)")
            
            # Final verification: Check that all topics have valid counts
            for topic in result_topics:
                if topic.get('count', 0) == 0:
                    print(f"⚠️ WARNING: Topic '{topic.get('topic')}' has count=0!")
            
            # Verify response structure
            if result_topics:
                print(f"🔍 Final response sample (first topic): {result_topics[0]}")
            else:
                print("⚠️ WARNING: No topics to return! Check filtering logic.")
                # Show what was filtered out for debugging
                if rows:
                    print(f"   Total rows from DB: {len(rows)}")
                    print(f"   Sample of filtered rows (first 5):")
                    for i, row in enumerate(rows[:5], 1):
                        print(f"      {i}. '{row.get('search_term', '')[:60]}' (freq: {row.get('frequency', 0)})")
            
            return jsonify({
                "success": True,
                "popular_research_topics": result_topics,
                "topics": result_topics  # Keep for backward compatibility with frontend
            })
            
        except Error as e:
            print("❌ Database Query Error:", e)
            if connection:
                connection.close()
            return jsonify({
                "success": False,
                "error": "Failed to fetch search logs",
                "topics": []
            }), 500
            
    except Exception as e:
        print("❌ Popular Research Topics Error:", e)
        import traceback
        traceback.print_exc()
        return jsonify({
            "success": False,
            "error": "Failed to generate popular research topics",
            "topics": []
        }), 500


# ---------------------------------------------------------
# POPULAR KEYWORDS ENDPOINT - Dynamic clustering from search_logs
# ---------------------------------------------------------
@app.route("/popular-keywords", methods=["GET"])
def popular_keywords():
    """
    Get popular keywords from search_logs by simple frequency counting.
    Extracts individual words from search_term, removes stopwords, and counts frequency.
    No embeddings, no BERTopic, no topic modeling - just simple frequency counting.
    """
    connection = None
    try:
        limit = int(request.args.get("limit", 10))
        
        print(f"📊 Fetching popular keywords from search_logs (limit={limit})...")
        
        connection = get_connection()
        if not connection:
            return jsonify({
                "success": False,
                "error": "Database connection failed",
                "keywords": [],
                "popular_keywords": []
            }), 500
        
        try:
            cursor = connection.cursor(dictionary=True)
            
            # Step 1: Fetch all search terms from search_logs
            cursor.execute("""
                SELECT search_term
                FROM search_logs
                WHERE search_term IS NOT NULL 
                  AND search_term != ''
                  AND TRIM(search_term) != ''
            """)
            rows = cursor.fetchall()
            cursor.close()
            connection.close()
            
            print(f"📋 Found {len(rows)} search log entries")
            
            if not rows:
                return jsonify({
                    "success": True,
                    "keywords": [],
                    "popular_keywords": []
                })
            
            # Step 2: Define stopwords to filter out
            stopwords = {
                "the", "a", "an", "and", "or", "but", "nor", "for", "so", "yet",
                "of", "on", "in", "to", "for", "with", "by", "about", "into", "from",
                "at", "as", "during", "using", "based", "through", "across", "against",
                "is", "are", "be", "was", "were", "been", "being", "have", "has", "had",
                "do", "does", "did", "will", "would", "should", "could", "may", "might",
                "must", "can", "cannot", "shall",
                "this", "that", "these", "those", "it", "its", "they", "them", "their",
                "what", "which", "who", "whom", "whose", "where", "when", "why", "how"
            }
            
            # Step 3: Extract and count keywords
            keyword_counts = Counter()
            
            for row in rows:
                search_term = (row.get('search_term') or '').strip()
                
                if not search_term:
                    continue
                
                # Convert to lowercase
                search_term_lower = search_term.lower()
                
                # First, if it's a comma-separated keyword (fragmented keywords like "application,banana,mobile"),
                # count it as a complete search term for popular keywords
                if ',' in search_term:
                    # Keep the comma-separated format but clean it up
                    # Remove extra spaces around commas: "application, banana, mobile" -> "application,banana,mobile"
                    cleaned_comma_term = re.sub(r'\s*,\s*', ',', search_term_lower.strip())
                    # Only count if it's meaningful (at least 2 characters per keyword part)
                    parts = cleaned_comma_term.split(',')
                    if all(len(part.strip()) >= 2 for part in parts):
                        keyword_counts[cleaned_comma_term] += 1
                        print(f"   ✅ Added comma-separated keyword: '{cleaned_comma_term}'")
                
                # Also count individual words from all search terms (for single-word searches)
                # Remove special characters and punctuation, keep only alphanumeric and spaces
                cleaned = re.sub(r'[^\w\s]', ' ', search_term_lower)
                
                # Remove extra spaces and split into words
                words = cleaned.split()
                
                # Count each word (excluding stopwords and very short words)
                for word in words:
                    word = word.strip()
                    # Only count words that are:
                    # - At least 2 characters long
                    # - Not a stopword
                    # - Not just numbers
                    if (len(word) >= 2 and 
                        word not in stopwords and 
                        not word.isdigit()):
                        keyword_counts[word] += 1
            
            print(f"📊 Extracted {len(keyword_counts)} unique keywords")
            
            if not keyword_counts:
                return jsonify({
                    "success": True,
                        "keywords": [],
                    "popular_keywords": []
                })
            
            # Step 4: Convert to list of dictionaries and sort by count
            keywords_list = []
            for keyword, count in keyword_counts.most_common():
                keywords_list.append({
                    "keyword": keyword,
                    "count": count,
                    # For backward compatibility with frontend
                    "search_term": keyword,
                    "frequency": count
                })
            
            # Already sorted by count descending (most_common does this)
            result_keywords = keywords_list[:limit]
            
            print(f"✅ Returning {len(result_keywords)} popular keywords")
            
            # Return in both formats for compatibility
            return jsonify({
                "success": True,
                "keywords": result_keywords,  # For frontend compatibility (uses search_term and frequency)
                "popular_keywords": [{"keyword": k["keyword"], "count": k["count"]} for k in result_keywords]  # User-requested format
            })
            
        except Error as e:
            print("❌ Database Query Error:", e)
            import traceback
            traceback.print_exc()
            if connection:
                try:
                    connection.close()
                except:
                    pass
            return jsonify({
                "success": False,
                "error": "Failed to fetch search logs",
                "details": str(e)
            }), 500
            
    except Exception as e:
        print("❌ Popular Keywords Error:", e)
        import traceback
        traceback.print_exc()
        # Ensure connection is closed on error
        if connection:
            try:
                connection.close()
            except:
                pass
        return jsonify({
            "success": False,
            "error": "Failed to generate popular keywords",
            "details": str(e),
            "keywords": [],
            "popular_keywords": []
        }), 500


# ---------------------------------------------------------
# EXTRACT TOPIC LABEL FROM PROJECT TEXT USING TF-IDF
# ---------------------------------------------------------
def extract_core_topic_from_title(title, acronym_expansions, methodological_terms):
    """
    Extract the core research topic from a project title by:
    1. Expanding acronyms (VAWC → Violence Against Women and Children)
    2. Removing methodological terms (survey, perception, respondents, etc.)
    3. Removing location references
    4. Extracting the substantive research concept
    """
    if not title:
        return None
    
    # Convert to lowercase for processing, but preserve original for acronyms
    title_lower = title.lower()
    original_title = title
    
    # Expand known acronyms
    for acronym, expansion in acronym_expansions.items():
        # Match acronym as whole word (case-insensitive)
        pattern = r'\b' + re.escape(acronym) + r'\b'
        if re.search(pattern, title, re.IGNORECASE):
            title = re.sub(pattern, expansion, title, flags=re.IGNORECASE)
            title_lower = title.lower()
    
    # Handle "Attitudinal Survey on X" → "X Survey"
    attitudinal_survey_pattern = r'^(?:attitudinal|perception|perceived)\s+survey\s+(?:on|of|about|regarding)\s+(.+)'
    attitudinal_match = re.search(attitudinal_survey_pattern, title, re.IGNORECASE)
    if attitudinal_match:
        core_topic = attitudinal_match.group(1).strip()
        # Remove location references
        core_topic = re.sub(r'\s+in\s+[A-Z][^.]*(?:city|municipality|province|barangay)[^.]*', '', core_topic, flags=re.IGNORECASE)
        # Extract meaningful words
        words = []
        for w in core_topic.split():
            w_lower = w.lower().strip('.,;:()[]{}')
            if (w_lower not in methodological_terms and 
                w_lower not in {'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at'} and
                len(w_lower) >= 2):
                words.append(w)
        if words:
            # Keep first 6 words, then add "Survey"
            result = ' '.join(words[:6])
            # Don't add "Survey" if already ends with it
            if not result.lower().endswith('survey'):
                result += ' Survey'
            return result[:60]  # Limit total length
    
    # Remove common methodological prefixes
    patterns_to_remove = [
        r'^(?:attitudinal|perception|perceived)\s+(?:survey|study)\s+(?:on|of|about|regarding)\s+',
        r'^perception\s+of\s+(?:the\s+)?respondents\s+(?:on|of|about)\s+',
        r'^survey\s+(?:on|of|about)\s+',
        r'^study\s+(?:on|of|about|regarding)\s+',
        r'^(?:an?\s+)?assessment\s+(?:on|of|about)\s+',
        r'^(?:an?\s+)?evaluation\s+(?:on|of|about)\s+',
    ]
    
    cleaned = title
    for pattern in patterns_to_remove:
        cleaned = re.sub(pattern, '', cleaned, flags=re.IGNORECASE)
    
    # Extract phrases that indicate the core topic
    # Look for patterns like "Impact of X on Y" or "X and Y"
    impact_pattern = r'impact\s+of\s+([^on]+?)\s+on\s+(.+)'
    impact_match = re.search(impact_pattern, cleaned, re.IGNORECASE)
    if impact_match:
        topic_part = impact_match.group(1).strip()
        outcome_part = impact_match.group(2).strip()
        
        # Clean topic part (remove methodological terms, location references)
        topic_words = []
        for w in topic_part.split():
            w_lower = w.lower().strip('.,;:()[]{}')
            if (w_lower not in methodological_terms and 
                w_lower not in {'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at'} and
                len(w_lower) >= 2):
                topic_words.append(w)
        
        # Clean outcome part - remove location references and methodological terms
        outcome_part = re.sub(r'\s+in\s+[A-Z][^.]*(?:city|municipality|province|barangay)[^.]*', '', outcome_part, flags=re.IGNORECASE)
        outcome_words = []
        for w in outcome_part.split():
            w_lower = w.lower().strip('.,;:()[]{}')
            if (w_lower not in methodological_terms and 
                w_lower not in {'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'the', 'prevalence'} and
                len(w_lower) >= 2):
                outcome_words.append(w)
        
        # Limit lengths
        topic_part = ' '.join(topic_words[:4])
        outcome_part = ' '.join(outcome_words[:3])
        
        if topic_part and outcome_part:
            # Combine: "Impact of X on Y"
            result = f"Impact of {topic_part} on {outcome_part}"
            words = result.split()
            # Remove duplicates while preserving order
            seen = set()
            unique_words = []
            for w in words:
                w_lower = w.lower()
                if w_lower not in seen:
                    seen.add(w_lower)
                    unique_words.append(w)
            return ' '.join(unique_words[:8])
    
    # Remove location references (e.g., "in Mati City", "in Davao Oriental")
    cleaned = re.sub(r'\s+in\s+[A-Z][A-Za-z\s]*(?:city|municipality|province|barangay|oriental)[^.]*', '', cleaned, flags=re.IGNORECASE)
    
    # Remove trailing methodological terms
    cleaned = re.sub(r'\s+(?:survey|study|research|analysis|assessment|evaluation)\s*$', '', cleaned, flags=re.IGNORECASE)
    
    # Extract meaningful words (remove methodological terms and short words)
    words = cleaned.split()
    meaningful_words = []
    seen = set()
    
    for word in words:
        word_lower = word.lower().strip('.,;:()[]{}')
        if (len(word_lower) >= 3 and 
            word_lower not in methodological_terms and
            word_lower not in {'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'with', 'by', 'from', 'of'} and
            word_lower not in seen):
            meaningful_words.append(word)
            seen.add(word_lower)
    
    if meaningful_words:
        # Limit to 8 words, prioritize the beginning (usually contains main concept)
        result = ' '.join(meaningful_words[:8])
        return result if len(result) >= 10 else None
    
    return None


def extract_core_topic_from_phrase(phrase, acronym_expansions, methodological_terms):
    """
    Extract core topic from a TF-IDF phrase by expanding acronyms and
    removing generic/methodological terms.
    """
    if not phrase:
        return None
    
    # Expand acronyms
    for acronym, expansion in acronym_expansions.items():
        pattern = r'\b' + re.escape(acronym) + r'\b'
        if re.search(pattern, phrase, re.IGNORECASE):
            phrase = re.sub(pattern, expansion, phrase, flags=re.IGNORECASE)
    
    # Remove methodological terms
    words = phrase.split()
    meaningful_words = []
    seen = set()
    
    for word in words:
        word_lower = word.lower().strip('.,;:()[]{}')
        if (len(word_lower) >= 3 and
            word_lower not in methodological_terms and
            word_lower not in seen):
            meaningful_words.append(word)
            seen.add(word_lower)
    
    return ' '.join(meaningful_words[:6]) if meaningful_words else None


def clean_title_to_topic(title):
    """
    Helper function to convert a project title into a clean topic label.
    Removes methodological terms and extracts the core concept.
    """
    if not title:
        return "Research Topic"
    
    # Methodological terms to remove
    methodological_patterns = [
        r'\b(?:attitudinal|perception|survey|study|studies|research|analysis)\s+(?:on|of|about|regarding)\s+',
        r'\bperception\s+of\s+the\s+respondents\s+on\s+',
        r'\bimpact\s+of\s+',
        r'\beffect\s+of\s+',
        r'\bin\s+[A-Z\s]+(?:city|municipality|province|barangay)',
        r'\brespondents\b',
        r'\bprevalence\s+of\s+',
    ]
    
    cleaned = title
    for pattern in methodological_patterns:
        cleaned = re.sub(pattern, '', cleaned, flags=re.IGNORECASE)
    
    # Remove location names
    cleaned = re.sub(r'\b(?:in|at|of)\s+[A-Z][a-z]+\s+(?:City|Municipality|Province|Barangay)\b', '', cleaned, flags=re.IGNORECASE)
    
    # Clean up extra spaces
    cleaned = ' '.join(cleaned.split())
    
    # Limit to first 8 meaningful words
    words = [w for w in cleaned.split() if len(w) >= 3][:8]
    return ' '.join(words) if words else title[:50]


def extract_topic_label_from_text(project_text, project_titles_list, top_n_phrases=3):
  
    if not project_text or len(project_text.strip()) < 5:
        # Fallback: use first project title if available
        if project_titles_list:
            return clean_title_to_topic(project_titles_list[0])
        return "Research Topic"
    
    try:
      
        methodological_terms = {
            'attitudinal', 'survey', 'perception', 'respondents', 'respondent',
            'perceived', 'assessment', 'evaluation', 'study', 'studies',
            'research', 'analysis', 'prevalence', 'frequency', 'impact',
            'effect', 'effects', 'influence', 'correlation', 'relationship',
            'comparison', 'case', 'level', 'degree', 'extent'
        }
        
        # Common acronym expansions
        acronym_expansions = {
            'vawc': 'Violence Against Women and Children',
            'train': 'TRAIN Law',
            'ict': 'ICT',
            'iot': 'IoT',
            'ai': 'Artificial Intelligence',
            'ml': 'Machine Learning'
        }
        
        # ====================================================================
        # STEP 2: EXTRACT MEANINGFUL PHRASES FROM TITLES USING TF-IDF
        # ====================================================================
        # Extract keyphrases from titles, focusing on substantive content
        vectorizer = TfidfVectorizer(
            max_features=50,
            ngram_range=(2, 5),  # Allow longer phrases for better context
            stop_words='english',
            min_df=1,
            token_pattern=r'\b[a-zA-Z]{3,}\b'  # Words with at least 3 characters
        )
        
        # Fit on the combined text
        tfidf_matrix = vectorizer.fit_transform([project_text])
        feature_names = vectorizer.get_feature_names_out()
        scores = np.array(tfidf_matrix.toarray()[0])
        
        # ====================================================================
        # STEP 3: USE SENTENCE EMBEDDINGS TO FIND MOST REPRESENTATIVE TITLE
        # ====================================================================
        # Find the title that best represents the cluster by comparing
        # embeddings of individual titles with the cluster centroid
        if project_titles_list and len(project_titles_list) > 0:
            # Create embeddings for all titles
            title_embeddings = model.encode(project_titles_list, convert_to_tensor=False)
            
            # Create embedding for combined text (cluster centroid)
            cluster_embedding = model.encode([project_text], convert_to_tensor=False)[0]
            
            # Find title closest to cluster centroid (most representative)
            distances = np.linalg.norm(title_embeddings - cluster_embedding, axis=1)
            most_representative_idx = np.argmin(distances)
            representative_title = project_titles_list[most_representative_idx]
            
            # Clean and extract topic from representative title
            topic_label = extract_core_topic_from_title(representative_title, acronym_expansions, methodological_terms)
            
            if topic_label and len(topic_label.split()) >= 3:
                # Validate it's not too long (max 8 words, then trim to 6)
                words = topic_label.split()
                if len(words) > 8:
                    words = words[:8]
                if len(words) > 6:
                    # Try to keep the most important parts
                    # Usually the beginning contains the main concept
                    words = words[:6]
                return ' '.join(words)
        
        # ====================================================================
        # STEP 4: FALLBACK - EXTRACT FROM TF-IDF PHRASES
        # ====================================================================
        # If title-based extraction didn't work well, use TF-IDF phrases
        generic_terms = {
            'application', 'web', 'desktop', 'system', 'systems', 'module', 'modules',
            'platform', 'software', 'app', 'program', 'programs', 'project', 'projects',
            'city', 'municipality', 'province', 'barangay', 'finder', 'date', 'notification',
            'notifications', 'based', 'using', 'via', 'through', 'national', 'high'
        }
        
        # Get top candidate phrases sorted by TF-IDF score
        top_indices = scores.argsort()[-20:][::-1]
        
        # Filter and extract meaningful phrases
        meaningful_phrases = []
        for idx in top_indices:
            if scores[idx] <= 0.15:
                continue
            phrase = feature_names[idx]
            phrase_lower = phrase.lower()
            phrase_words = phrase_lower.split()
            
            # Skip if mostly methodological or generic terms
            method_count = sum(1 for w in phrase_words if w in methodological_terms)
            generic_count = sum(1 for w in phrase_words if w in generic_terms)
            
            if method_count >= len(phrase_words) * 0.5 or generic_count >= len(phrase_words) * 0.6:
                continue
            
            meaningful_phrases.append((phrase, scores[idx], len(phrase_words)))
        
        if meaningful_phrases:
            # Sort by specificity (longer phrases first) and score
            meaningful_phrases.sort(key=lambda x: (x[2], x[1]), reverse=True)
            
            # Take the most meaningful phrase and clean it
            best_phrase = meaningful_phrases[0][0]
            topic_label = extract_core_topic_from_phrase(best_phrase, acronym_expansions, methodological_terms)
            
            if topic_label and 3 <= len(topic_label.split()) <= 8:
                words = topic_label.split()[:6]
                return ' '.join(words)
        
        # Final fallback
        if project_titles_list:
            return clean_title_to_topic(project_titles_list[0])[:60]
        return "Research Topic"
        
    except Exception as e:
        print(f"❌ Error extracting topic label: {e}")
        import traceback
        traceback.print_exc()
        # Fallback: use first project title
        return project_titles_list[0] if project_titles_list else "Research Topic"




@app.route("/titles-no-similar-concepts", methods=["POST"])
def titles_no_similar_concepts():
  
    try:
        data = request.get_json()
        program = data.get("program", "").strip()
        year = data.get("year", "").strip()
        top_n = int(data.get("top_n", 7))
        similarity_threshold = float(data.get("similarity_threshold", 0.5))

        if not program:
            return jsonify({"error": "Program is required"}), 400

        connection = get_connection()
        if not connection:
            return jsonify({"error": "Database connection failed"}), 500

        try:
            cursor = connection.cursor(dictionary=True)
            
            # Build SQL query to fetch projects with title
            query = """
                SELECT id, title, program, published_date
                FROM projects
                WHERE program = %s AND title IS NOT NULL AND title != ''
            """
            params = [program]

            # Add year filter if provided
            if year:
                try:
                    year_int = int(year)
                    query += " AND LEFT(published_date, 4) = %s"
                    params.append(str(year_int))
                except ValueError:
                    pass

            cursor.execute(query, tuple(params))
            rows = cursor.fetchall()
            cursor.close()
            connection.close()
            
            if not rows:
                return jsonify({"titles": []})
            
            if len(rows) < 2:
                # If only one title, it's automatically unique
                return jsonify({"titles": [{
                    "title": rows[0].get('title', ''),
                    "max_similarity": 0.0,
                    "id": rows[0].get('id')
                }]})
            
            print(f"📊 Processing {len(rows)} titles for program {program} to find unique concepts...")
            
            # Extract titles and IDs
            titles = []
            ids = []
            for row in rows:
                title = (row.get('title') or '').strip()
                if title:
                    titles.append(title)
                    ids.append(row.get('id'))
            
            if len(titles) < 2:
                return jsonify({"titles": []})
            
            # Initialize model if not available
            global model
            if model is None or not hasattr(model, 'encode'):
                print("📊 Loading all-MiniLM-L12-v2 model for similarity calculation...")
                try:
                    model = SentenceTransformer("all-MiniLM-L12-v2")
                    print("✅ Model loaded successfully")
                except Exception as e:
                    print(f"❌ Error loading model: {e}")
                    return jsonify({"error": "Failed to load embedding model"}), 500
            
            # Generate embeddings for all titles (as numpy array)
            embeddings = model.encode(titles, convert_to_numpy=True)
            
            # Calculate cosine similarity matrix using numpy
            from sklearn.metrics.pairwise import cosine_similarity
            similarity_matrix = cosine_similarity(embeddings)
            
            # Find titles with no similar concepts
            unique_titles = []
            for i in range(len(titles)):
                # Get similarities to all other titles (excluding self)
                similarities = []
                for j in range(len(titles)):
                    if i != j:
                        similarities.append(similarity_matrix[i][j])
                
                # Get maximum similarity to any other title
                max_sim = max(similarities) if similarities else 0.0
                
                # If max similarity is below threshold, this title is unique
                if max_sim < similarity_threshold:
                    unique_titles.append({
                        "title": titles[i],
                        "max_similarity": round(float(max_sim), 3),
                        "id": ids[i]
                    })
            
            # Sort by max_similarity (lowest first - most unique)
            unique_titles.sort(key=lambda x: x["max_similarity"])
            
            # Return top N unique titles
            result_titles = unique_titles[:top_n]
            
            print(f"✅ TITLES WITH NO SIMILAR CONCEPTS: Found {len(unique_titles)} unique titles out of {len(titles)} total")
            if result_titles:
                print(f"   Sample unique titles: {[(t['title'][:50], t['max_similarity']) for t in result_titles[:3]]}")
            
            return jsonify({"titles": result_titles})
            
        except Error as e:
            print("❌ Database Query Error:", e)
            if connection:
                connection.close()
            return jsonify({"error": "Failed to fetch projects"}), 500
            
    except Exception as e:
        print("❌ Titles No Similar Concepts Error:", e)
        import traceback
        traceback.print_exc()
        return jsonify({"error": "Failed to find unique titles"}), 500


def summarize_abstract(abstract, max_sentences=3):
    """
    Summarize abstract by keeping only the first 2-3 sentences.
    
    Args:
        abstract (str): Full abstract text
        max_sentences (int): Maximum number of sentences to keep (default: 3)
        
    Returns:
        str: Summarized abstract with first max_sentences sentences
    """
    if not abstract or not abstract.strip():
        return ""
    
    # Split into sentences using regex (handles common sentence endings)
    sentences = re.split(r'[.!?]+\s+', abstract.strip())
    # Filter out empty sentences
    sentences = [s.strip() for s in sentences if s.strip()]
    
    # Keep only first max_sentences
    summarized = sentences[:max_sentences]
    
    # Join with periods and add final period if needed
    result = ". ".join(summarized)
    if result and not result.endswith(('.', '!', '?')):
        result += "."
    
    return result


def generate_theme_name_from_keywords(top_keywords):
    """
    Generate a human-readable research theme name from keywords using Gemma LLM.
    Uses cache to store and retrieve previously generated theme names.
    Falls back to rule-based approach if Gemma is unavailable or fails.
    
    Args:
        top_keywords: List of top keywords from the cluster (e.g., from BERTopic or project keywords)
        
    Returns:
        str: A short theme name (1-3 words) that summarizes the keywords conceptually
    """
    if not top_keywords or len(top_keywords) == 0:
        return None
    
    # Load cache
    cache = load_theme_name_cache()
    
    # Filter out generic words before processing
    generic_words = {
        'system', 'systems', 'application', 'applications', 'web', 'based', 'online', 
        'electronic', 'digital', 'study', 'studies', 'research', 
        'method', 'methods', 'approach', 'approaches', 
        'framework', 'development', 'implementation', 'design',
        'using', 'through', 'during', 'about', 'into', 'against', 'project', 'projects',
        'analyses'
    }
    
    # Get meaningful keywords (top 5-7 for context)
    meaningful_keywords = []
    for kw in top_keywords[:7]:
        kw_lower = kw.lower().strip()
        kw_original = kw.strip()
        if kw_lower not in generic_words and len(kw) >= 3:
            meaningful_keywords.append(kw_original)
    
    if not meaningful_keywords:
        # Fall back to rule-based if no meaningful keywords
        return _generate_theme_name_rule_based(top_keywords)
    
    # Check cache first (using meaningful keywords)
    cached_theme = get_cached_theme_name(meaningful_keywords, cache)
    if cached_theme:
        return cached_theme
    
    # If not in cache, try using Gemma to generate a proper theme name
    try:
        # Create prompt for Gemma
        keywords_str = ", ".join(meaningful_keywords[:5])  # Use top 5 keywords
        
        prompt = f"""Given these research keywords: {keywords_str}

Generate a concise research theme name (1-3 words only) that best represents the common topic or concept these keywords share.

Requirements:
- Output ONLY the theme name (1-3 words)
- Do NOT include explanations, quotes, or additional text
- Make it a proper research theme name (e.g., "Waste Management", "Student Performance", "Agricultural Technology")
- Avoid place names, random word combinations, or generic terms
- The theme name should be a meaningful concept that ties the keywords together

Theme name:"""

        # Call Gemma via Ollama
        response = ollama.generate(
            model=OLLAMA_MODEL,
            prompt=prompt,
            options={
                'temperature': 0.3,  # Lower temperature for more focused, consistent output
                'top_p': 0.8,
                'top_k': 20,
                'num_predict': 50  # Short output for 1-3 words
            }
        )
        
        generated_text = response.get('response', '').strip()
        
        # Clean and extract theme name
        if generated_text:
            # Remove any "Theme name:" or similar prefixes
            generated_text = re.sub(r'^(Theme\s+name|Name|Output|Response):\s*', '', generated_text, flags=re.IGNORECASE)
            generated_text = generated_text.strip()
            
            # Remove quotes if present
            generated_text = re.sub(r'^["\']|["\']$', '', generated_text)
            generated_text = generated_text.strip()
            
            # Extract first 1-3 words only
            words = generated_text.split()
            if len(words) > 3:
                words = words[:3]
            theme_name = " ".join(words)
            
            # Validate the generated theme name
            if theme_name and 3 <= len(theme_name) <= 50:
                # Check if it's not too generic
                theme_lower = theme_name.lower()
                if theme_lower not in ['research theme', 'theme', 'research', 'name', 'system', 'application', 'keywords']:
                    # Capitalize properly (Title Case)
                    theme_name = " ".join(word.capitalize() for word in words)
                    
                    # Save to cache
                    cache_key = create_cache_key(meaningful_keywords)
                    cache[cache_key] = theme_name
                    save_theme_name_cache(cache)
                    
                    print(f"✅ Gemma generated theme name: {theme_name} (cached)")
                    return theme_name
        
        # If Gemma output is invalid, try cache again with different variations, then fall back to rule-based
        print(f"⚠️ Gemma output invalid: {generated_text}")
        # Try cache one more time with original keywords (in case cache has entry for full keyword set)
        cached_theme = get_cached_theme_name(top_keywords, cache)
        if cached_theme:
            return cached_theme
        
        return _generate_theme_name_rule_based(top_keywords)
        
    except Exception as e:
        # If Gemma fails, try cache again, then fall back to rule-based approach
        print(f"⚠️ Gemma theme name generation failed: {e}")
        
        # Try cache with original keywords (in case cache has entry for full keyword set)
        cached_theme = get_cached_theme_name(top_keywords, cache)
        if cached_theme:
            print(f"✅ Retrieved from cache after Gemma failure: {cached_theme}")
            return cached_theme
        
        print("⚠️ No cache found, falling back to rule-based")
        return _generate_theme_name_rule_based(top_keywords)


def _generate_theme_name_rule_based(top_keywords):
    """
    Fallback rule-based approach for generating theme names.
    Creates conceptual theme names without using LLM.
    
    Args:
        top_keywords: List of top keywords from the cluster
        
    Returns:
        str: A short theme name (1-3 words) that summarizes the keywords conceptually
    """
    if not top_keywords or len(top_keywords) == 0:
        return None
    
    # Define generic words to filter out
    generic_words = {
        'system', 'systems', 'application', 'applications', 'web', 'based', 'online', 
        'electronic', 'digital', 'study', 'studies', 'research', 
        'method', 'methods', 'approach', 'approaches', 
        'framework', 'development', 'implementation', 'design',
        'using', 'through', 'during', 'about', 'into', 'against', 'project', 'projects',
        'analyses'
    }
    
    # Filter keywords (remove generic words)
    meaningful_keywords = []
    
    for kw in top_keywords:
        kw_lower = kw.lower().strip()
        kw_original = kw.strip()
        
        # Skip generic words and very short words
        if kw_lower in generic_words or len(kw) < 3:
            continue
        
        # Add all non-generic keywords as meaningful
        meaningful_keywords.append(kw_original)
    
    # Remove duplicates while preserving order
    seen = set()
    meaningful_keywords_unique = []
    for kw in meaningful_keywords:
        kw_lower = kw.lower()
        if kw_lower not in seen:
            seen.add(kw_lower)
            meaningful_keywords_unique.append(kw)
    
    # Build theme name from keywords
    theme_parts = []
    
    # Strategy 1: Two or more keywords (e.g., "Machine Learning", "Student Performance")
    if len(meaningful_keywords_unique) >= 2:
        theme_parts = [kw.capitalize() for kw in meaningful_keywords_unique[:2]]
    # Strategy 2: Single keyword
    elif len(meaningful_keywords_unique) >= 1:
        theme_parts = [meaningful_keywords_unique[0].capitalize()]
    
    # Limit to 3 words max
    if len(theme_parts) > 3:
        theme_parts = theme_parts[:3]
    
    if not theme_parts:
        return None
    
    # Join and format
    theme_name = " ".join(theme_parts)
    
    # Validate: should be reasonable length
    if len(theme_name) < 3 or len(theme_name) > 60:
        return None
    
    # Don't return if it's too generic
    if theme_name.lower() in ['research theme', 'theme', 'research', 'name', 'system', 'application']:
        return None
    
    return theme_name


def extract_theme_label_from_text(text):
    """
    Extract 2-3 meaningful words from text to create a theme label.
    Removes stopwords and generic research terms.
    
    Args:
        text (str): Combined text (title + keywords + summarized abstract)
        
    Returns:
        str: Theme label (e.g., "Agricultural Quality", "Student Motivation")
    """
    if not text:
        return "Research Theme"
    
    # Clean text using existing function
    cleaned = clean_text(text)
    if not cleaned:
        return "Research Theme"
    
    # Split into words and filter
    words = cleaned.split()
    
    # Filter out stopwords and generic terms
    meaningful_words = []
    generic_terms = {
        'system', 'systems', 'study', 'studies', 'analysis', 'analyses',
        'management', 'project', 'projects', 'framework', 'application',
        'applications', 'development', 'implementation', 'evaluation',
        'method', 'methods', 'approach', 'approaches', 'using', 'based',
        'through', 'during', 'about', 'into', 'against'
    }
    
    for word in words:
        if len(word) >= 3 and word not in STOPWORDS and word not in generic_terms:
            meaningful_words.append(word)
            if len(meaningful_words) >= 3:
                break
    
    if not meaningful_words:
        return "Research Theme"
    
    # Capitalize first letter of each word
    theme_label = " ".join(word.capitalize() for word in meaningful_words[:3])
    return theme_label




def parse_boolean_keywords(search_query):

    if not search_query:
        return {"operator": "AND", "keywords": []}
    
    search_query = search_query.strip()
    
    # Check for explicit AND operator (case-insensitive, whole word only)
    if re.search(r'\b(and)\b', search_query, re.IGNORECASE):
        # Split by AND (case-insensitive)
        keywords = re.split(r'\b(and)\b', search_query, flags=re.IGNORECASE)
        keywords = [kw.strip() for kw in keywords if kw.strip() and kw.strip().upper() not in ['AND']]
        if len(keywords) > 1:
            return {"operator": "AND", "keywords": keywords}
    
    # Check for explicit OR operator (case-insensitive, whole word only)
    if re.search(r'\b(or)\b', search_query, re.IGNORECASE):
        # Split by OR (case-insensitive)
        keywords = re.split(r'\b(or)\b', search_query, flags=re.IGNORECASE)
        keywords = [kw.strip() for kw in keywords if kw.strip() and kw.strip().upper() not in ['OR']]
        if len(keywords) > 1:
            return {"operator": "OR", "keywords": keywords}
    
    # Check for comma-separated keywords
    if ',' in search_query:
        keywords = [kw.strip() for kw in search_query.split(',') if kw.strip()]
        if len(keywords) > 1:
            return {"operator": "OR", "keywords": keywords}
    
    # Default: treat as AND (all words must be present)
    # Split by spaces but keep multi-word phrases together
    keywords = [kw.strip() for kw in search_query.split() if kw.strip()]
    return {"operator": "AND", "keywords": keywords}


def build_boolean_search_query(parsed_query, program=None):
    """
    Build SQL query condition for boolean keyword search.
    Searches in both title and keywords columns to retrieve all related titles based on user input.
    Returns titles that match the search keywords in either the title or keywords column.
    """
    operator = parsed_query.get("operator", "AND")
    keywords = parsed_query.get("keywords", [])
    
    if not keywords:
        return ("1=0", [])  # No results if no keywords
    
    conditions = []
    params = []
    
    for keyword in keywords:
        # Handle multi-word keywords (phrases)
        keyword_words = keyword.split()
        
        if len(keyword_words) > 1:
            # Multi-word phrase: search for the entire phrase (case-insensitive) in title and keywords columns
            # This ensures we retrieve all related titles from the database based on user input
            # Use COALESCE to handle NULL values - simpler and more reliable
            keyword_lower = keyword.lower()
            phrase_condition = "(LOWER(COALESCE(title, '')) LIKE %s OR LOWER(COALESCE(keywords, '')) LIKE %s)"
            phrase_param = f"%{keyword_lower}%"
            conditions.append(phrase_condition)
            params.extend([phrase_param, phrase_param])
        else:
            # Single word: search in title and keywords columns (case-insensitive)
            # This ensures we retrieve all related titles from the database based on user input
            # Use COALESCE to handle NULL values - simpler and more reliable
            keyword_lower = keyword.lower()
            word_condition = "(LOWER(COALESCE(title, '')) LIKE %s OR LOWER(COALESCE(keywords, '')) LIKE %s)"
            word_param = f"%{keyword_lower}%"
            conditions.append(word_condition)
            params.extend([word_param, word_param])
    

    if operator.upper() == "AND":
        sql_condition = " AND ".join(conditions)
    else:  # OR
        sql_condition = " OR ".join(conditions)
    
  
    if program:
        sql_condition = f"({sql_condition}) AND program = %s"
        params.append(program)
    
    return (sql_condition, params)


@app.route("/keyword-search", methods=["POST"])
def keyword_search():
    """
    Keyword search endpoint for students and faculty.
    Searches the projects table using the title and keywords columns to retrieve and display
    all related titles based on user input. Results are ranked by relevance (titles matching
    in the title column are prioritized over those matching only in keywords column).
    
    Returns:
        JSON response with matching project titles and related information
    """
    from difflib import SequenceMatcher
    # Removed NLTK dictionary checks - allow any word to be searched
    
    data = request.get_json()
    title = data.get("title", "").strip()
    program = data.get("program", "").strip()
    is_keyword_mode = data.get("is_keyword_mode", False)  # Flag from frontend to indicate keyword search mode

    if not title:
        return jsonify({"error": "Title is required"}), 400

    # Detect if user entered a full title in keyword mode (should suggest using title search instead)
    if is_keyword_mode:
        # Count words (excluding commas and common stop words)
        stop_words = {'a', 'an', 'the', 'for', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'of', 'with', 'by', 'using'}
        words = [w.strip() for w in title.replace(',', ' ').split() if w.strip() and w.strip().lower() not in stop_words]
        total_words = len(title.split())
        meaningful_words = len(words)
        
        # Check for title-like patterns: long phrases, capitalization patterns, or many words
        # More comprehensive detection:
        # 1. If more than 5 total words, it's likely a title
        # 2. If more than 3 meaningful words (excluding stop words) and no commas, it's likely a title
        # 3. If starts with capital and has more than 3 words, it's likely a title
        # 4. If has more than 8 words total, definitely a title
        # 5. If has title-like structure (capitalized words, multiple proper nouns, etc.)
        is_likely_title = (
            total_words > 8 or  # Very long - definitely a title
            (total_words > 5) or  # More than 5 total words
            (meaningful_words > 3 and ',' not in title) or  # More than 3 meaningful words without commas
            (title[0].isupper() and total_words > 3) or  # Starts with capital and has multiple words
            (meaningful_words > 5)  # More than 5 meaningful words regardless of commas
        )
        
        if is_likely_title:
            print(f"🔍 Keyword search detected full title: '{title[:80]}...' (Total words: {total_words}, Meaningful: {meaningful_words})")
            return jsonify({
                "results": [],
                "max_similarity": 0,
                "search_type": "not_keyword",
                "note": "This appears to be a title, not a keyword. Please try filtering and choosing 'Title' if you want to search a Title."
            })

    # Check if query contains boolean operators (AND, OR) or commas
    # Check for comma first (most common), then AND/OR operators
    has_boolean_ops = bool(',' in title or re.search(r'\b(and|or)\b', title, re.IGNORECASE))
    
    # For boolean/comma searches, also check if it's a full title (but allow if it has commas)
    if has_boolean_ops and is_keyword_mode:
        # If it has commas, parse and check individual keywords
        parsed_query = parse_boolean_keywords(title)
        keywords = parsed_query.get("keywords", [])
        # If any keyword has more than 3 words, it might be a title fragment
        for keyword in keywords:
            keyword_words = keyword.split()
            if len(keyword_words) > 3:
                return jsonify({
                    "results": [],
                    "max_similarity": 0,
                    "search_type": "not_keyword",
                    "note": "This appears to be a title, not a keyword. Please try filtering and choosing 'Title' if you want to search a Title."
                })
    
    if has_boolean_ops:
        # Use boolean keyword search
        parsed_query = parse_boolean_keywords(title)
        if not parsed_query.get("keywords"):
            return jsonify({"results": [], "max_similarity": 0, "note": "No valid search terms provided"})
        
        connection = get_connection()
        if not connection:
            return jsonify({"error": "Database connection failed"}), 500
        
        try:
            cursor = connection.cursor(dictionary=True)
            
            # Build boolean search query
            sql_condition, params = build_boolean_search_query(parsed_query, program)
            
            query = f"""
                SELECT id, title, published_date, program, keywords, objectives, abstract, scope, limitations
                FROM projects
                WHERE {sql_condition}
                ORDER BY LEFT(published_date, 4) DESC, published_date DESC
            """
            
            cursor.execute(query, tuple(params))
            rows = cursor.fetchall()
            cursor.close()
            connection.close()
            
            if not rows:
                return jsonify({
                    "results": [],
                    "max_similarity": 0,
                    "search_type": "boolean",
                    "note": "No Results Found."
                })
            
            # Format results
            results = []
            for row in rows:
                results.append({
                    "id": row.get("id"),
                    "title": row["title"],
                    "published_date": row.get("published_date", "N/A"),
                    "program": row.get("program", "N/A"),
                    "keywords": row.get("keywords", "N/A"),
                    "abstract": row.get("abstract", "N/A"),
                    "objectives": row.get("objectives", "N/A"),
                    "scope": row.get("scope", "N/A"),
                    "limitations": row.get("limitations", "N/A"),
                    "similarity": 100.0,
                    "search_words": parsed_query.get("keywords", []),
                    "is_fuzzy_match": False
                })
            
            # Don't limit results - show all matching titles
            # Use same note format as regular search
            note = f"Found {len(results)} title(s) containing your search terms."
            
            # Get total count for boolean search (before closing connection)
            total_titles_in_db = 0
            try:
                temp_cursor = connection.cursor(dictionary=True)
                temp_cursor.execute("""
                    SELECT COUNT(*) as total FROM projects
                    WHERE title IS NOT NULL AND title != ''
                """)
                total_result = temp_cursor.fetchone()
                total_titles_in_db = total_result.get('total', 0) if total_result else 0
                temp_cursor.close()
            except Exception as count_err:
                print(f"⚠️ Error getting total count: {count_err}")
                total_titles_in_db = 0
            
            # Close connection after getting count
            try:
                if connection:
                    connection.close()
            except:
                pass
            
            return jsonify({
                "results": results,
                "max_similarity": 0,  # Set to 0 so gauge doesn't show percentage
                "search_type": "boolean",
                "boolean_operator": parsed_query.get("operator", "AND"),
                "note": note,
                "search_mode": "keyword",
                "total_titles_in_db": total_titles_in_db
            })
            
        except Error as e:
            print("❌ Database Query Error:", e)
            if connection:
                connection.close()
            return jsonify({"error": "Failed to fetch projects"}), 500
        except Exception as e:
            print("❌ Boolean Keyword Search Error:", e)
            import traceback
            traceback.print_exc()
            return jsonify({"error": "Failed to perform boolean keyword search"}), 500

    # Original logic for non-boolean searches (existing functionality)
    # Extract search words (can be 1 or more words)
    # This handles both single words (e.g., "Banana", "Mansanitas") and multi-word phrases (e.g., "first aid", "Mati City")
    search_words = [w.strip().lower() for w in title.split() if w.strip()]
    print(f"🔍 Extracted search words from '{title}': {search_words}")
    if not search_words:
        print("⚠️ No search words extracted from input")
        return jsonify({"results": [], "max_similarity": 0, "note": "No valid search terms provided"})

    # Check if words are real English words
    # Removed dictionary checks - allow any word to be searched
    # No need to check if words are in English dictionary
    
    def get_synonyms(word):
        """Get synonyms for a word - disabled to allow all searches"""
        # Return empty list - don't use synonyms, just search for exact word
        return []
    
    def get_word_variants(word):
        """Get plural/singular and other common variants of a word"""
        variants = set()
        w = word.lower()
        variants.add(w)
        
        # Handle past participles ending in -ied (gamified, applied, etc.)
        if w.endswith('ied') and len(w) > 3:
            base = w[:-3]
            variants.add(base + 'y')  # gamified -> gamify
            variants.add(base + 'ies')  # gamified -> gamifies
            variants.add(base + 'ying')  # gamified -> gamifying
            variants.add(base + 'ication')  # gamified -> gamification
            variants.add(base + 'ications')  # gamified -> gamifications
        # Handle past participles ending in -ed (not -ied)
        elif w.endswith('ed') and len(w) > 3 and not w.endswith('ied'):
            base = w[:-2]
            variants.add(base)  # applied -> apply
            variants.add(base + 'e')  # used -> use (if base ends in consonant)
            variants.add(base + 's')  # applied -> applies
            variants.add(base + 'ing')  # applied -> applying
            # For -ify verbs: gamify -> gamified
            if base.endswith('if'):
                variants.add(base + 'y')  # gamif -> gamify
                variants.add(base + 'ication')  # gamif -> gamification
        # Handle -ify verbs
        elif w.endswith('ify') and len(w) > 3:
            base = w[:-3]
            variants.add(base + 'ied')  # gamify -> gamified
            variants.add(base + 'ies')  # gamify -> gamifies
            variants.add(base + 'ying')  # gamify -> gamifying
            variants.add(base + 'ication')  # gamify -> gamification
            variants.add(base + 'ications')  # gamify -> gamifications
        # Handle -ification nouns
        elif w.endswith('ification') and len(w) > 9:
            base = w[:-9]  # gamification -> gam
            # For -ification, we need to add 'if' before adding suffixes
            base_with_if = base + 'if'  # gam -> gamif
            variants.add(base_with_if + 'y')  # gamif -> gamify
            variants.add(base_with_if + 'ied')  # gamif -> gamified
            variants.add(base_with_if + 'ies')  # gamif -> gamifies
            variants.add(base_with_if + 'ying')  # gamif -> gamifying
            variants.add(w + 's')  # gamification -> gamifications
            # Also add the -ification form itself
            variants.add(w)  # Keep original
        
        # Handle plural -> singular
        if w.endswith('ations'):
            variants.add(w[:-1])  # applications -> application
            variants.add(w[:-6] + 'ate')  # applications -> applicate (for verbs)
        elif w.endswith('ation'):
            variants.add(w + 's')  # application -> applications
        elif w.endswith('ies'):
            variants.add(w[:-3] + 'y')  # studies -> study
        elif w.endswith('y') and len(w) > 2 and w[-2] not in 'aeiou':
            variants.add(w[:-1] + 'ies')  # study -> studies
        elif w.endswith('es') and len(w) > 3:
            variants.add(w[:-2])  # processes -> process
            variants.add(w[:-1])  # boxes -> boxe (then check 's')
        elif w.endswith('s') and not w.endswith('ss') and len(w) > 3:
            variants.add(w[:-1])  # apps -> app
        else:
            variants.add(w + 's')  # app -> apps
            if w.endswith('s') or w.endswith('x') or w.endswith('ch') or w.endswith('sh'):
                variants.add(w + 'es')  # process -> processes
        
        # Handle -ing forms
        if w.endswith('ing') and len(w) > 4:
            base = w[:-3]
            variants.add(base)  # running -> runn
            variants.add(base + 'e')  # making -> make
            variants.add(base + 'ed')  # making -> made
        else:
            variants.add(w + 'ing')  # app -> apping
        
        return list(variants)
    
    # For keyword search, always allow the search - don't reject based on dictionary
    # Just perform the search and return results if found
    # Only reject if it's clearly gibberish (very short or special characters only)
    all_real_words = True  # Default to allowing search
    
    # Only reject if words are too short or contain only special characters
    for word in search_words:
        if len(word) < 2 or not any(c.isalnum() for c in word):
            all_real_words = False
            break
    
    if not all_real_words:
        # Only reject if words are clearly invalid (too short or no alphanumeric chars)
        return jsonify({
            "results": [],
            "max_similarity": 0,
            "search_type": "gibberish",
            "note": "Please enter a valid keyword (at least 2 characters)."
        })

    connection = None
    try:
        connection = get_connection()
        if not connection:
            print("❌ Database connection failed - get_connection() returned None")
            return jsonify({
                "error": "Database connection failed",
                "results": [],
                "max_similarity": 0,
                "note": "Unable to connect to database. Please try again later."
            }), 500
        
        # Test the connection
        try:
            connection.ping(reconnect=True, attempts=3, delay=1)
        except Exception as ping_error:
            print(f"❌ Connection ping failed: {ping_error}")
            if connection:
                try:
                    connection.close()
                except:
                    pass
            connection = get_connection()
            if not connection:
                return jsonify({
                    "error": "Database connection failed",
                    "results": [],
                    "max_similarity": 0,
                    "note": "Unable to connect to database. Please try again later."
                }), 500
        
        cursor = connection.cursor(dictionary=True)
        
        # Get total count of titles in database
        try:
            cursor.execute("""
                SELECT COUNT(*) as total FROM projects
                WHERE title IS NOT NULL AND title != ''
            """)
            total_result = cursor.fetchone()
            total_titles_in_db = total_result.get('total', 0) if total_result else 0
            print(f"📊 Total titles in database: {total_titles_in_db}")
        except Exception as count_error:
            print(f"⚠️ Error getting total count: {count_error}")
            total_titles_in_db = 0
        
        # First, try LIKE match in title and keywords (direct match - case-insensitive)
        # This handles both single words (e.g., "Banana", "Mansanitas", "Beef", "Enterprise")
        # and multi-word phrases (e.g., "first aid", "Mati City") without requiring boolean operators
        # For single words: searches for the word in title OR keywords
        # For multi-word phrases: searches for ALL words (AND logic) in title OR keywords
        # This ensures related titles are retrieved from both title and keywords columns
        conditions = []
        params = []
        relevance_score_parts = []
        
        for word in search_words:
            # ALWAYS include the exact word first (most important)
            # Then get word variants (e.g., "gamified" -> ["gamify", "gamification", etc.])
            exact_word = word.lower().strip()
            
            # Get word variants for additional matches
            word_variants = get_word_variants(word)
            # Remove duplicates and ensure we have the exact word
            word_variants = list(set(word_variants))
            
            # CRITICAL: Always ensure the exact word is included and prioritized
            # Remove exact word from variants list if present, we'll add it first
            word_variants = [v for v in word_variants if v != exact_word]
            # Put exact word first in the list
            all_search_terms = [exact_word] + word_variants
            
            # Build condition for this word and its variants (OR logic within variants)
            # This ensures we find titles with the exact word OR any variant of the word
            word_conditions = []
            word_params = []
            
            for search_term in all_search_terms:
                # Use word boundary pattern for exact word to avoid partial matches
                # For exact word, use a more precise pattern
                if search_term == exact_word:
                    # Exact word: search as substring (LIKE %word%) to find it anywhere
                    exact_param = f"%{search_term}%"
                    word_conditions.append("(LOWER(COALESCE(title, '')) LIKE %s OR LOWER(COALESCE(keywords, '')) LIKE %s)")
                    word_params.extend([exact_param, exact_param])
                else:
                    # Variants: also use substring search
                    variant_param = f"%{search_term}%"
                    word_conditions.append("(LOWER(COALESCE(title, '')) LIKE %s OR LOWER(COALESCE(keywords, '')) LIKE %s)")
                    word_params.extend([variant_param, variant_param])
            
            # Combine all search terms with OR (exact word OR any variant can match)
            word_condition = "(" + " OR ".join(word_conditions) + ")"
            conditions.append(word_condition)
            params.extend(word_params)
            
            # Build relevance score: prioritize matches in title column (2 points) over keywords column (1 point)
            # Also prioritize exact word match over variants
            variant_score_parts = []
            for search_term in all_search_terms:
                search_param = f"%{search_term}%"
                # Higher score for exact word match, lower for variants
                # Exact match gets 3x multiplier, variants get 1x
                score_multiplier = 3 if search_term == exact_word else 1
                variant_score_parts.append(
                    f"(CASE WHEN LOWER(COALESCE(title, '')) LIKE %s THEN {2 * score_multiplier} ELSE 0 END + "
                    f"CASE WHEN LOWER(COALESCE(keywords, '')) LIKE %s THEN {1 * score_multiplier} ELSE 0 END)"
                )
                params.append(search_param)
                params.append(search_param)
            
            # Sum scores from all search terms (titles matching exact word get highest scores)
            relevance_score_parts.append("(" + " + ".join(variant_score_parts) + ")")
        
        # Use AND logic: all search words must be found
        # For single words: just one condition (e.g., "Banana" -> finds titles with "banana" in title or keywords)
        # For two-word phrases: both words must be found (e.g., "first aid" -> finds titles with both "first" AND "aid" in title or keywords)
        # This works for searches like "first aid", "Mati City", "davao oriental", etc.
        like_condition = " AND ".join(conditions)
        
        program_condition = ""
        if program:
            program_condition = " AND program = %s"
            params.append(program)
        
        # Build relevance score expression
        relevance_score = " + ".join(relevance_score_parts) if relevance_score_parts else "0"
        
        # Ensure we only search rows that have a valid title (required field)
        # The COALESCE in like_condition handles NULL, but we should still filter out rows without titles
        # Order by relevance score first (titles matching in title column rank higher), then by date
        query = f"""
            SELECT id, title, published_date, program, keywords, objectives, abstract, scope, limitations,
                   ({relevance_score}) as relevance_score
            FROM projects
            WHERE title IS NOT NULL AND title != '' AND ({like_condition}){program_condition}
            ORDER BY relevance_score DESC, LEFT(published_date, 4) DESC, published_date DESC
            LIMIT 100
        """
        
        # Verify connection is still valid before executing query
        if not connection or not connection.is_connected():
            print("❌ Connection lost before query execution, reconnecting...")
            try:
                if connection:
                    connection.close()
            except:
                pass
            connection = get_connection()
            if not connection:
                return jsonify({
                    "error": "Database connection lost",
                    "results": [],
                    "max_similarity": 0,
                    "note": "Unable to maintain database connection. Please try again."
                }), 500
            cursor = connection.cursor(dictionary=True)
        
        print(f"🔍 Keyword search query: {query}")
        print(f"🔍 Search params: {params}")
        print(f"🔍 Search words (lowercase): {[w.lower() for w in search_words]}")
        print(f"🔍 Like condition: {like_condition}")
        print(f"🔍 Program condition: {program_condition}")
        print(f"🔍 Relevance score: {relevance_score}")
        
        # Test query to verify data exists - search for first word in title only
        if search_words:
            test_word = search_words[0].lower()
            try:
                test_cursor = connection.cursor(dictionary=True)
                test_cursor.execute("SELECT COUNT(*) as cnt, title FROM projects WHERE title IS NOT NULL AND title != '' AND LOWER(title) LIKE %s LIMIT 1", (f"%{test_word}%",))
                test_result = test_cursor.fetchone()
                if test_result:
                    print(f"🔍 TEST: Found {test_result.get('cnt', 0)} titles containing '{test_word}' in title column")
                    if test_result.get('title'):
                        print(f"🔍 TEST: Sample title: {test_result.get('title')[:80]}")
                test_cursor.close()
            except Exception as test_err:
                print(f"🔍 TEST query error: {test_err}")
        
        # Execute query with error handling
        exact_rows = []
        try:
            # Print the actual query for debugging
            print(f"🔍 Executing query:")
            print(f"   SQL: {query}")
            print(f"   Params: {params}")
            
            cursor.execute(query, tuple(params))
            exact_rows = cursor.fetchall()
            print(f"✅ Found {len(exact_rows)} exact matches for keywords: {search_words}")
            if exact_rows:
                print(f"   Sample results: {[r.get('title', '')[:80] for r in exact_rows[:3]]}")
            else:
                print(f"   ⚠️ No exact matches found for: {search_words}")
                # Try a simpler direct query to verify data exists
                if search_words:
                    test_word = search_words[0].lower()
                    print(f"   🔍 Testing direct query for '{test_word}'...")
                    test_query = "SELECT title FROM projects WHERE LOWER(title) LIKE %s LIMIT 5"
                    cursor.execute(test_query, (f"%{test_word}%",))
                    test_rows = cursor.fetchall()
                    if test_rows:
                        print(f"   ✅ Direct query found {len(test_rows)} titles with '{test_word}':")
                        for idx, row in enumerate(test_rows, 1):
                            print(f"      {idx}. {row.get('title', '')[:100]}")
                    else:
                        print(f"   ❌ Direct query also found no results for '{test_word}'")
                # Debug: Let's check if the query would work with a simpler test
                print(f"   🔍 Testing with a simple query to verify connection...")
                try:
                    test_cursor = connection.cursor(dictionary=True)
                    # Test with first search word to see if data exists
                    if search_words:
                        test_word = search_words[0].lower()
                        test_cursor.execute("SELECT COUNT(*) as cnt FROM projects WHERE (title IS NOT NULL AND title != '' AND LOWER(title) LIKE %s) OR (keywords IS NOT NULL AND keywords != '' AND LOWER(keywords) LIKE %s)", (f"%{test_word}%", f"%{test_word}%"))
                        test_result = test_cursor.fetchone()
                        print(f"   🔍 Test query for '{test_word}': {test_result}")
                        # Also try to get a sample title
                        test_cursor.execute("SELECT title, keywords FROM projects WHERE (title IS NOT NULL AND title != '' AND LOWER(title) LIKE %s) OR (keywords IS NOT NULL AND keywords != '' AND LOWER(keywords) LIKE %s) LIMIT 3", (f"%{test_word}%", f"%{test_word}%"))
                        sample_rows = test_cursor.fetchall()
                        if sample_rows:
                            print(f"   🔍 Sample titles found: {[r.get('title', '')[:60] for r in sample_rows]}")
                    test_cursor.close()
                except Exception as test_err:
                    print(f"   ❌ Test query failed: {test_err}")
                    import traceback
                    traceback.print_exc()
        except Exception as query_error:
            print(f"❌ Error executing keyword search query: {query_error}")
            import traceback
            traceback.print_exc()
            # Don't fail completely - try to continue with empty results
            exact_rows = []
        
        # Skip synonym matching - just use exact word matching
        # This ensures all words (including "mansanitas", "banana", etc.) are searched directly
        synonym_rows = []
        matched_synonyms = []
        
        # If still no matches, try fuzzy matching
        fuzzy_rows = []
        if not exact_rows and not synonym_rows:
            # Fetch all projects for fuzzy matching
            fuzzy_query = """
                SELECT id, title, published_date, program, keywords, objectives, abstract, scope, limitations
                FROM projects
            """
            if program:
                fuzzy_query += " WHERE program = %s"
                cursor.execute(fuzzy_query, (program,))
            else:
                cursor.execute(fuzzy_query)
            
            all_rows = cursor.fetchall()
            
            # Fuzzy match helper function - only matches words of similar length
            def fuzzy_match_score(search_word, text):
                if not text:
                    return 0
                text_lower = text.lower()
                # Check each word in the text
                text_words = re.findall(r'\b\w+\b', text_lower)
                best_score = 0
                for text_word in text_words:
                    # Only compare words with similar length (within 2 characters difference)
                    if abs(len(search_word) - len(text_word)) > 2:
                        continue
                    score = SequenceMatcher(None, search_word, text_word).ratio()
                    if score > best_score:
                        best_score = score
                return best_score
            
            # Find fuzzy matches (threshold: 85% similarity - stricter to avoid false positives)
            FUZZY_THRESHOLD = 0.85
            for row in all_rows:
                title_text = row.get("title", "") or ""
                keywords_text = row.get("keywords", "") or ""
                combined_text = f"{title_text} {keywords_text}"
                
                # Check if all search words have a fuzzy match
                all_words_match = True
                total_score = 0
                for search_word in search_words:
                    score = fuzzy_match_score(search_word, combined_text)
                    if score < FUZZY_THRESHOLD:
                        all_words_match = False
                        break
                    total_score += score
                
                if all_words_match:
                    row['_fuzzy_score'] = total_score / len(search_words)
                    fuzzy_rows.append(row)
            
            # Sort by fuzzy score descending
            fuzzy_rows.sort(key=lambda x: x.get('_fuzzy_score', 0), reverse=True)
            fuzzy_rows = fuzzy_rows[:100]  # Limit results
        
        # Determine which results to use and search type
        if exact_rows:
            rows = exact_rows
            search_type = "exact"
            is_fuzzy = False
        elif synonym_rows:
            rows = synonym_rows
            search_type = "synonym"
            is_fuzzy = False
        elif fuzzy_rows:
            rows = fuzzy_rows
            search_type = "fuzzy"
            is_fuzzy = True
        else:
            rows = []
            search_type = "none"
            is_fuzzy = False
        
        if not rows:
            # Try searching in abstract column as fallback (before closing cursor)
            print(f"   🔍 No results in title/keywords, trying abstract column as fallback...")
            try:
                fallback_conditions = []
                fallback_params = []
                for word in search_words:
                    word_lower = word.lower()
                    fallback_conditions.append("LOWER(COALESCE(abstract, '')) LIKE %s")
                    fallback_params.append(f"%{word_lower}%")
                
                fallback_like_condition = " AND ".join(fallback_conditions)
                fallback_program_param = []
                if program:
                    fallback_program_param = [program]
                fallback_query = f"""
                    SELECT id, title, published_date, program, keywords, objectives, abstract, scope, limitations
                    FROM projects
                    WHERE title IS NOT NULL AND title != '' AND ({fallback_like_condition}){program_condition}
                    ORDER BY LEFT(published_date, 4) DESC, published_date DESC
                    LIMIT 100
                """
                cursor.execute(fallback_query, tuple(fallback_params + fallback_program_param))
                fallback_rows = cursor.fetchall()
                if fallback_rows:
                    print(f"   ✅ Found {len(fallback_rows)} results in abstract column")
                    rows = fallback_rows
                    search_type = "exact"
                    is_fuzzy = False
                else:
                    # Real word but no results found in any column
                    print(f"   ❌ No results found in title, keywords, or abstract")
                    # Close cursor and connection before returning
                    try:
                        if cursor:
                            cursor.close()
                    except:
                        pass
                    try:
                        if connection:
                            connection.close()
                    except:
                        pass
                    return jsonify({
                        "results": [],
                        "max_similarity": 0,
                        "search_type": "no_results",
                        "note": "No Results Found."
                    })
            except Exception as fallback_err:
                print(f"   ❌ Fallback search failed: {fallback_err}")
                import traceback
                traceback.print_exc()
                # Close cursor and connection before returning
                try:
                    if cursor:
                        cursor.close()
                except:
                    pass
                try:
                    if connection:
                        connection.close()
                except:
                    pass
                # Real word but no results found
                return jsonify({
                    "results": [],
                    "max_similarity": 0,
                    "search_type": "no_results",
                    "note": "No Results Found."
                })
        
        # Close cursor and connection properly
        try:
            if cursor:
                cursor.close()
        except:
            pass
        try:
            if connection:
                connection.close()
        except:
            pass

        # Format results
        results = []
        for row in rows:
            similarity = row.get('_fuzzy_score', 1.0) * 100 if is_fuzzy else 100.0
            results.append({
                "id": row.get("id"),
                "title": row["title"],
                "published_date": row.get("published_date", "N/A"),
                "program": row.get("program", "N/A"),
                "keywords": row.get("keywords", "N/A"),
                "abstract": row.get("abstract", "N/A"),
                "objectives": row.get("objectives", "N/A"),
                "scope": row.get("scope", "N/A"),
                "limitations": row.get("limitations", "N/A"),
                "similarity": round(similarity, 2),
                "search_words": search_words,
                "is_fuzzy_match": is_fuzzy
            })
        
        # Don't limit results - show all matching titles
        # Build appropriate note based on search type
        if search_type == "synonym":
            note = f"Found {len(results)} title(s) via synonym matching."
        elif search_type == "fuzzy":
            note = f"Found {len(results)} title(s) via similar spelling."
        else:
            note = f"Found {len(results)} title(s) containing your search terms."
        
        return jsonify({
            "results": results,
            "max_similarity": results[0]["similarity"] if results else 0,
            "search_type": search_type,
            "matched_synonyms": matched_synonyms if search_type == "synonym" else [],
            "note": note,
            "search_mode": "keyword",
            "total_titles_in_db": total_titles_in_db
        })

    except Error as e:
        print(f"❌ Keyword Search Database Error: {e}")
        import traceback
        traceback.print_exc()
        # Ensure connection is closed on error
        try:
            if connection:
                connection.close()
        except:
            pass
        return jsonify({
            "error": "Database error during keyword search",
            "results": [],
            "max_similarity": 0,
            "note": "An error occurred while searching. Please try again."
        }), 500
    except Exception as e:
        print(f"❌ Keyword Search Exception: {e}")
        import traceback
        traceback.print_exc()
        # Ensure connection is closed on error
        try:
            if connection:
                connection.close()
        except:
            pass
        return jsonify({
            "error": "Failed to perform keyword search",
            "results": [],
            "max_similarity": 0,
            "note": "An error occurred while searching. Please try again."
        }), 500

@app.route("/research-themes-table", methods=["GET"])
def research_themes_table():
    """
    Get research themes for table display with trends, sparklines, keywords, and notes.
    Dynamically discovers themes from projects using BGE-small-en-v1.5 + BERTopic clustering.
    """
    try:
        program = request.args.get("program", "").strip()
        print(f"📊 Research themes table request - Program: '{program}'")
        
        connection = get_connection()
        if not connection:
            print("❌ Database connection failed")
            return jsonify({
                "success": False,
                "error": "Database connection failed",
                "themes": []
            }), 500
        
        cursor = connection.cursor(dictionary=True)
        
        # Fetch projects with required fields only - filter by program if specified
        # Use exact match to ensure only projects from the selected program are included
        query = """
            SELECT id, title, keywords, abstract, objectives, rationale, scope, limitations, program, published_date 
            FROM projects 
            WHERE title IS NOT NULL AND title != ''
            AND TRIM(title) != ''
        """
        params = []
        
        if program:
            # Filter by exact program match - ensures only themes from this program are shown
            query += " AND program = %s"
            params.append(program)
            print(f"📊 Filtering projects by program: '{program}' (exact match)")
        else:
            print(f"📊 Fetching all projects (no program filter)")
        
        query += " ORDER BY published_date ASC"
        
        cursor.execute(query, tuple(params))
        projects = cursor.fetchall()
        
        cursor.close()
        connection.close()
        
        if program:
            print(f"📊 Found {len(projects)} projects for program '{program}' - themes will be generated only from these projects")
        else:
            print(f"📊 Found {len(projects)} projects in database (all programs)")
        
        if not projects:
            print("⚠️ No projects found in database")
            return jsonify({
                "success": True,
                "themes": []
            })
        
        # Process projects: combine text and extract years
        processed_projects = []
        all_years_set = set()
        current_year = datetime.now().year
        
        for project in projects:
            title = project.get('title', '') or ''
            keywords = project.get('keywords', '') or ''
            abstract = project.get('abstract', '') or ''
            objectives = project.get('objectives', '') or ''
            rationale = project.get('rationale', '') or ''
            scope = project.get('scope', '') or ''
            limitations = project.get('limitations', '') or ''
            
            # Combine all text fields: title + keywords + abstract + objectives + rationale + scope + limitations
            combined_text = f"{title} {keywords} {abstract} {objectives} {rationale} {scope} {limitations}".strip()
            
            # Extract year (use current year as default if not available)
            year = None
            current_year = datetime.now().year
            try:
                pub_date = project.get('published_date')
                if pub_date:
                    if isinstance(pub_date, str):
                        year_match = re.search(r'\b(19|20)\d{2}\b', str(pub_date))
                        if year_match:
                            year = int(year_match.group())
                    elif hasattr(pub_date, 'year'):
                        year = pub_date.year
                else:
                        year_match = re.search(r'\b(19|20)\d{2}\b', str(pub_date))
                        if year_match:
                            year = int(year_match.group())
                
                # Use current year if no published_date or invalid year
                if not year or not (1900 <= year <= 2100):
                    year = current_year
            except Exception as e:
                year = current_year
            
            if year and 1900 <= year <= 2100:
                processed_projects.append({
                    "id": project.get('id'),
                    "text": combined_text,
                    "title": title,
                    "keywords": keywords,
                    "year": year
                })
                all_years_set.add(year)
        
        if not processed_projects:
            return jsonify({
                "success": True,
                "themes": []
            })
        
        all_years = sorted(all_years_set)
        
        # Use BGE-small-en-v1.5 embedding model for research theme table
        # First, try to use the global model if available (already loaded)
        print("📊 Loading embedding model for research themes...")
        bge_model = None
        
        # Declare global variables at the top
        global popular_topics_embedding_model, model
        import os  # Import once at the top
        
        # Try using the global popular_topics_embedding_model if available
        if popular_topics_embedding_model is not None:
            print("✅ Using pre-loaded popular topics embedding model")
            bge_model = popular_topics_embedding_model
        else:
            # Try using the global semantic search model if available
            if model is not None and hasattr(model, 'encode'):
                print("✅ Using pre-loaded semantic search model as fallback")
                bge_model = model
            else:
                # Need to load a new model
                try:
                    # Try loading BGE model
                    print("📊 Loading BGE-small-en-v1.5 embedding model...")
                    bge_model = SentenceTransformer('BAAI/bge-small-en-v1.5', device="cpu")
                    print("✅ BGE-small-en-v1.5 loaded successfully")
                except Exception as e:
                    print(f"⚠️ Error loading BGE-small-en-v1.5: {e}")
                    print("📊 Falling back to all-MiniLM-L12-v2...")
                    try:
                        # Try loading without explicit device first (let SentenceTransformer handle it)
                        # This avoids the meta tensor issue
                        # os is already imported at the top of the function
                        # Set environment variable to avoid meta device issues
                        if 'HF_HUB_DISABLE_EXPERIMENTAL_WARNING' not in os.environ:
                            os.environ['HF_HUB_DISABLE_EXPERIMENTAL_WARNING'] = '1'
                        bge_model = SentenceTransformer('all-MiniLM-L12-v2')
                        print("✅ all-MiniLM-L12-v2 loaded successfully as fallback")
                    except Exception as fallback_error1:
                        print(f"⚠️ Error loading fallback model (method 1): {fallback_error1}")
                        try:
                            # Try with trust_remote_code and device_map
                            bge_model = SentenceTransformer('all-MiniLM-L12-v2', trust_remote_code=True)
                            print("✅ all-MiniLM-L12-v2 loaded successfully as fallback (with trust_remote_code)")
                        except Exception as fallback_error2:
                            print(f"⚠️ Error loading fallback model (method 2): {fallback_error2}")
                            # Last resort: try to use the global model even if it's the semantic search one
                            if model is not None and hasattr(model, 'encode'):
                                print("✅ Using global semantic search model as last resort")
                                bge_model = model
                            else:
                                print(f"❌ Failed to load any embedding model")
                                # Return error but with proper structure
                                return jsonify({
                                    "success": False,
                                    "error": "Failed to load embedding model. The system is initializing. Please try again in a few moments.",
                                    "themes": []
                                }), 500
        
        if bge_model is None:
            return jsonify({
                "success": False,
                "error": "Failed to initialize embedding model. The system is initializing. Please try again in a few moments.",
                "themes": []
            }), 500
        
        # Verify the model is actually usable (not in meta state)
        try:
            # Test the model with a simple encoding to ensure it's properly loaded
            test_embedding = bge_model.encode(["test"], convert_to_numpy=True)
            if test_embedding is None or len(test_embedding) == 0:
                raise Exception("Model encoding test failed")
            print("✅ Model verified and ready to use")
        except Exception as model_test_error:
            print(f"⚠️ Model verification failed: {model_test_error}")
            # Try to use the global semantic search model as last resort
            # (model is already declared as global at the top of the function)
            if model is not None and hasattr(model, 'encode'):
                try:
                    test_embedding = model.encode(["test"], convert_to_numpy=True)
                    if test_embedding is not None and len(test_embedding) > 0:
                        print("✅ Using global semantic search model after verification")
                        bge_model = model
                    else:
                        raise Exception("Global model also failed verification")
                except Exception as global_test_error:
                    print(f"❌ Global model also failed: {global_test_error}")
                    return jsonify({
                        "success": False,
                        "error": "Embedding model is not properly initialized. Please try again in a few moments.",
                        "themes": []
                    }), 500
            else:
                return jsonify({
                    "success": False,
                    "error": "Embedding model is not properly initialized. Please try again in a few moments.",
                    "themes": []
                }), 500
        
        # Cluster projects using BERTopic with BGE-small-en-v1.5
        all_texts = [p["text"] for p in processed_projects]
        print(f"📊 Clustering {len(all_texts)} projects using BERTopic...")
        
        # Adjust min_topic_size based on number of projects to ensure we get results
        num_projects = len(all_texts)
        if num_projects < 5:
            min_topic_size = 1  # Allow single-project themes if very few projects
        elif num_projects < 10:
            min_topic_size = 1  # Allow single-project themes for small datasets
        else:
            min_topic_size = 2  # Standard minimum for larger datasets
        
        topic_model = BERTopic(
            embedding_model=bge_model,
            top_n_words=5,
            min_topic_size=min_topic_size,
            calculate_probabilities=False,
            verbose=False
        )
        
        try:
            topics, probs = topic_model.fit_transform(all_texts)
            
            print(f"📊 BERTopic clustering completed. Found {len(set(topics))} unique topics (including outliers)")
        except Exception as e:
            print(f"⚠️ BERTopic clustering failed: {e}")
            # If clustering fails, create a general theme from all projects
            topics = [-1] * len(all_texts)  # Mark all as outliers to trigger fallback
        
        # Group projects by topic/cluster
        topic_projects = defaultdict(list)
        for i, topic_id in enumerate(topics):
            topic_projects[topic_id].append(processed_projects[i])
        
        print(f"📊 Grouped into {len(topic_projects)} topic clusters")
        
        # Process each topic to create theme data
        themes_data = []
        
        # Count valid themes (excluding outliers)
        valid_themes = [tid for tid in topic_projects.keys() if tid != -1]
        print(f"📊 Valid themes (excluding outliers): {len(valid_themes)}")
        
        # Define stopwords and generic words (used for both clusters and outliers)
        stopwords_set = set(['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could', 'may', 'might', 'can', 'this', 'that', 'these', 'those', 'a', 'an'])
        generic_words = set(['system', 'application', 'study', 'research', 'analysis', 'method', 'approach', 'technique', 'model', 'framework', 'design', 'implementation', 'development', 'management', 'based'])
        
        # Collect outliers separately to group them into one "Other Research" theme
        outlier_projects = []
        if -1 in topic_projects:
            outlier_projects = topic_projects[-1]
        
        # Process valid clusters first
        for topic_id, cluster_projs in topic_projects.items():
            # Skip outliers here - we'll handle them separately at the end
            if topic_id == -1:
                continue
            
            # Get all years for this cluster
            cluster_years = sorted(set(p["year"] for p in cluster_projs))
            
            # Count publications per year
            year_counts = defaultdict(int)
            for p in cluster_projs:
                year_counts[p["year"]] += 1
            
            # Generate yearly data for sparkline (fill missing years with 0)
            min_year = min(cluster_years) if cluster_years else current_year - 5
            max_year = max(cluster_years) if cluster_years else current_year
            sparkline_data = []
            sparkline_years = []
            
            for year in range(min_year, max_year + 1):
                sparkline_years.append(str(year))
                sparkline_data.append(year_counts.get(year, 0))
            
            # Calculate trend based on last 2-3 years
            # Get last 3 years data
            last_3_years = sorted([y for y in cluster_years if y >= current_year - 2], reverse=True)
            
            if len(last_3_years) >= 2:
                # Compare last year vs previous 2 years average
                last_year_count = year_counts.get(last_3_years[0], 0)
                prev_2_years = [y for y in last_3_years[1:3] if y < last_3_years[0]]
                prev_2_years_avg = sum(year_counts.get(y, 0) for y in prev_2_years) / len(prev_2_years) if prev_2_years else 0
                
                if last_year_count > prev_2_years_avg * 1.2 and prev_2_years_avg > 0:
                    trend = "Emerging"
                elif last_year_count < prev_2_years_avg * 0.8 and prev_2_years_avg > 0:
                    trend = "Declining"
                else:
                    trend = "Stable"
            elif len(last_3_years) == 1:
                # Only one year of data - check if it's recent
                if last_3_years[0] >= current_year - 1:
                    trend = "Emerging"
                else:
                    trend = "Stable"
            else:
                # No recent data - check if it's an old theme
                if cluster_years and max(cluster_years) < current_year - 3:
                    trend = "Declining"
                else:
                    trend = "Stable"
            
            # Extract top keywords from BERTopic topic representation - most representative words from cluster
            top_keywords = []
            
            try:
                topic_words = topic_model.get_topic(topic_id)
                if topic_words and len(topic_words) > 0:
                    # Get top keywords from BERTopic, filter out stopwords, generic terms, and place names
                    for word, score in topic_words[:15]:
                        word_lower = word.lower().strip()
                        if (word_lower not in stopwords_set and 
                            word_lower not in generic_words and 
                            len(word) >= 4 and 
                            not re.search(r'\d', word) and
                            word_lower not in ['mati', 'davao', 'cebu', 'manila', 'philippines']):  # Filter place names
                            top_keywords.append(word)
                            if len(top_keywords) >= 7:
                                break
            except:
                pass
            
            # Fallback: extract from project keywords if BERTopic didn't provide enough keywords
            if not top_keywords or len(top_keywords) < 3:
                all_keywords_text = " ".join(p.get("keywords", "") for p in cluster_projs if p.get("keywords"))
                keywords_list = []
                for kw_text in all_keywords_text.split(","):
                    kw = kw_text.strip()
                    kw_lower = kw.lower()
                    # Filter out place names, stopwords, and generic terms
                    if (kw and len(kw) > 3 and 
                        kw_lower not in stopwords_set and 
                        kw_lower not in generic_words and
                        kw_lower not in ['mati', 'davao', 'cebu', 'manila', 'philippines']):
                        keywords_list.append(kw)
                
                # Count keyword frequency
                keyword_freq = Counter(keywords_list)
                fallback_keywords = [kw for kw, _ in keyword_freq.most_common(5)]
                # Combine and remove duplicates
                seen = set()
                unique_keywords = []
                for kw in (top_keywords + fallback_keywords):
                    kw_lower = kw.lower()
                    if kw_lower not in seen:
                        seen.add(kw_lower)
                        unique_keywords.append(kw)
                top_keywords = unique_keywords[:7]
            
            # Generate theme name using fast rule-based approach (no LLM needed)
            try:
                theme_name = None
                
                # Use fast rule-based theme name generator
                if top_keywords and len(top_keywords) >= 1:
                    theme_name = generate_theme_name_from_keywords(top_keywords)
                    if theme_name:
                        print(f"✅ Generated theme name: {theme_name} for topic {topic_id}")
                    else:
                        print(f"⚠️ Could not generate theme name from keywords for topic {topic_id}")
                
                # Fallback if generation failed
                if not theme_name:
                    # Create a simple name from the most meaningful keyword
                    meaningful_keywords = []
                    generic_words = ['system', 'application', 'web', 'based', 'online', 'electronic', 'digital', 'management', 'study', 'research']
                    
                    for kw in top_keywords[:3] if top_keywords else []:
                        kw_lower = kw.lower()
                        if kw_lower not in generic_words and len(kw) >= 4:
                            meaningful_keywords.append(kw)
                            if len(meaningful_keywords) >= 2:
                                break
                    
                    if meaningful_keywords:
                        if len(meaningful_keywords) >= 2:
                            theme_name = f"{meaningful_keywords[0].capitalize()} {meaningful_keywords[1].capitalize()}"
                        else:
                            theme_name = meaningful_keywords[0].capitalize()
                    else:
                        # Last resort: use first keyword or generic name
                        theme_name = top_keywords[0].capitalize() if top_keywords else f"Research Theme {topic_id}"
                    
            except Exception as e:
                print(f"⚠️ Error generating theme name: {e}")
                import traceback
                traceback.print_exc()
                theme_name = f"Research Theme {topic_id}"
            
            # Generate comprehensive notes with first/last publication year, total count, and research consistency comment
            notes_parts = []
            
            # First appearance date
            first_year = min(cluster_years) if cluster_years else None
            last_year = max(cluster_years) if cluster_years else None
            
            if first_year:
                notes_parts.append(f"First appeared: {first_year}")
            
            # Last publication date
            if last_year:
                notes_parts.append(f"Last publication: {last_year}")
            
            # Total project count
            total_count = len(cluster_projs)
            if total_count > 0:
                notes_parts.append(f"{total_count} {('project' if total_count == 1 else 'projects')}")
            
            # Brief comment on research consistency
            if trend == "Emerging":
                if first_year and first_year >= current_year - 2:
                    notes_parts.append("New theme gaining momentum")
                else:
                    notes_parts.append("Gaining traction in recent years")
            elif trend == "Declining":
                notes_parts.append("Decreasing activity in recent years")
            else:
                if len(cluster_years) > 3:
                    notes_parts.append("Consistent research area over time")
                elif len(cluster_years) >= 2:
                    notes_parts.append("Ongoing research focus")
            
            # Join notes with bullet separator
            notes = " • ".join(notes_parts)
            
            # Generate text-based sparkline (▁▂▃▄▅▆▇)
            sparkline_text = ""
            if sparkline_data:
                max_val = max(sparkline_data) if sparkline_data else 1
                sparkline_chars = ['▁', '▂', '▃', '▄', '▅', '▆', '▇']
                for val in sparkline_data:
                    if max_val > 0:
                        char_idx = min(int((val / max_val) * 6), 6)
                        sparkline_text += sparkline_chars[char_idx]
                    else:
                        sparkline_text += '▁'
            
            themes_data.append({
                "theme": theme_name,
                "trend": trend,
                "sparkline": {
                    "years": sparkline_years,
                    "values": sparkline_data,
                    "text": sparkline_text  # Text-based sparkline for display
                },
                "top_keywords": top_keywords[:7],
                "notes": notes if notes else None,
                "total_count": total_count
            })
        
        # Add outliers as a single "Other Research" theme if they exist
        if outlier_projects and len(outlier_projects) > 0:
            outlier_years = sorted(set(p["year"] for p in outlier_projects))
            outlier_year_counts = defaultdict(int)
            for p in outlier_projects:
                outlier_year_counts[p["year"]] += 1
            
            min_outlier_year = min(outlier_years) if outlier_years else current_year - 5
            max_outlier_year = max(outlier_years) if outlier_years else current_year
            outlier_sparkline_years = [str(y) for y in range(min_outlier_year, max_outlier_year + 1)]
            outlier_sparkline_data = [outlier_year_counts.get(y, 0) for y in range(min_outlier_year, max_outlier_year + 1)]
            
            # Generate sparkline text
            outlier_sparkline_text = ""
            if outlier_sparkline_data:
                max_val = max(outlier_sparkline_data) if outlier_sparkline_data else 1
                sparkline_chars = ['▁', '▂', '▃', '▄', '▅', '▆', '▇']
                for val in outlier_sparkline_data:
                    if max_val > 0:
                        char_idx = min(int((val / max_val) * 6), 6)
                        outlier_sparkline_text += sparkline_chars[char_idx]
                    else:
                        outlier_sparkline_text += '▁'
            
            # Extract keywords from outlier projects
            outlier_keywords_text = " ".join(p.get("keywords", "") for p in outlier_projects if p.get("keywords"))
            outlier_keywords_list = []
            for kw_text in outlier_keywords_text.split(","):
                kw = kw_text.strip()
                kw_lower = kw.lower()
                if (kw and len(kw) > 3 and 
                    kw_lower not in stopwords_set and 
                    kw_lower not in generic_words and
                    kw_lower not in ['mati', 'davao', 'cebu', 'manila', 'philippines']):
                    outlier_keywords_list.append(kw)
            
            outlier_keyword_freq = Counter(outlier_keywords_list)
            outlier_top_keywords = [kw for kw, _ in outlier_keyword_freq.most_common(7)]
            
            # Determine trend for outliers
            outlier_last_3_years = sorted([y for y in outlier_years if y >= current_year - 2], reverse=True)
            if len(outlier_last_3_years) >= 1 and outlier_last_3_years[0] >= current_year - 1:
                outlier_trend = "Emerging"
            else:
                outlier_trend = "Stable"
            
            # Create notes
            outlier_notes_parts = []
            if outlier_years:
                outlier_notes_parts.append(f"First appeared: {min_outlier_year}")
                outlier_notes_parts.append(f"Last publication: {max_outlier_year}")
            outlier_notes_parts.append(f"{len(outlier_projects)} unique {'project' if len(outlier_projects) == 1 else 'projects'}")
            outlier_notes_parts.append("Diverse research topics")
            outlier_notes = " • ".join(outlier_notes_parts)
            
            themes_data.append({
                "theme": "Other Research",
                "trend": outlier_trend,
                "sparkline": {
                    "years": outlier_sparkline_years,
                    "values": outlier_sparkline_data,
                    "text": outlier_sparkline_text
                },
                "top_keywords": outlier_top_keywords,
                "notes": outlier_notes,
                "total_count": len(outlier_projects)
            })
            print(f"📊 Added 'Other Research' theme with {len(outlier_projects)} outlier projects")
        
        # Sort by total count (descending)
        themes_data.sort(key=lambda x: x["total_count"], reverse=True)
        
        print(f"📊 Generated {len(themes_data)} themes from {len(processed_projects)} projects")
        
        # Ensure we return at least one theme if we have projects
        if not themes_data and processed_projects:
            print("⚠️ No themes generated from clustering, creating general theme...")
            # If no themes were generated, create a general theme from all projects
            print("⚠️ No themes generated, creating general theme from all projects...")
            all_years_list = sorted([p["year"] for p in processed_projects])
            year_counts_general = Counter([p["year"] for p in processed_projects])
            min_year_general = min(all_years_list) if all_years_list else current_year - 5
            max_year_general = max(all_years_list) if all_years_list else current_year
            
            sparkline_years_general = [str(y) for y in range(min_year_general, max_year_general + 1)]
            sparkline_data_general = [year_counts_general.get(y, 0) for y in range(min_year_general, max_year_general + 1)]
            
            sparkline_text_general = ""
            if sparkline_data_general:
                max_val = max(sparkline_data_general) if sparkline_data_general else 1
                sparkline_chars = ['▁', '▂', '▃', '▄', '▅', '▆', '▇']
                for val in sparkline_data_general:
                    if max_val > 0:
                        char_idx = min(int((val / max_val) * 6), 6)
                        sparkline_text_general += sparkline_chars[char_idx]
                else:
                        sparkline_text_general += '▁'
            
            themes_data.append({
                "theme": "General Research",
                "trend": "Stable",
                "sparkline": {
                    "years": sparkline_years_general,
                    "values": sparkline_data_general,
                    "text": sparkline_text_general
                },
                "top_keywords": [],
                "notes": f"First appeared: {min_year_general} • Last publication: {max_year_general}",
                "total_count": len(processed_projects)
            })
        
        print(f"📊 Returning {len(themes_data)} themes to frontend")
        
        return jsonify({
            "success": True,
            "themes": themes_data
        })
    
    except Error as e:
        print(f"❌ Research Themes Table Database Error: {e}")
        import traceback
        traceback.print_exc()
        # Return proper structure even on error so frontend can handle it
        return jsonify({
            "success": False,
            "error": f"Database error: {str(e)}",
            "themes": []
        }), 500
    except Exception as e:
        print(f"❌ Research Themes Table Error: {e}")
        import traceback
        traceback.print_exc()
        # Return proper structure even on error so frontend can handle it
        return jsonify({
            "success": False,
            "error": str(e),
            "themes": []
        }), 500


# Load embedding model at app startup for popular research topics
def load_popular_topics_embedding_model():
    """Load BGE-small-en-v1.5 embedding model at app startup."""
    global popular_topics_embedding_model, model
    if popular_topics_embedding_model is not None:
        return  # Already loaded
    try:
        print("📊 Loading BGE-small-en-v1.5 embedding model for popular research topics...")
        # Set environment variable to avoid meta device issues
        import os
        os.environ['HF_HUB_DISABLE_EXPERIMENTAL_WARNING'] = '1'
        popular_topics_embedding_model = SentenceTransformer("BAAI/bge-small-en-v1.5", device="cpu")
        print("✅ BGE-small-en-v1.5 loaded successfully for popular research topics")
    except Exception as e:
        print(f"⚠️ Error loading BGE-small-en-v1.5: {e}")
        print("📊 Falling back to all-MiniLM-L12-v2...")
        try:
            # Try loading without explicit device first (let SentenceTransformer handle it)
            # This avoids the meta tensor issue
            # os is already imported above
            os.environ['HF_HUB_DISABLE_EXPERIMENTAL_WARNING'] = '1'
            popular_topics_embedding_model = SentenceTransformer("all-MiniLM-L12-v2")
            print("✅ all-MiniLM-L12-v2 loaded as fallback")
        except Exception as fallback_error1:
            print(f"⚠️ Error loading fallback model (method 1): {fallback_error1}")
            try:
                # Try with trust_remote_code to avoid meta device issues
                popular_topics_embedding_model = SentenceTransformer("all-MiniLM-L12-v2", trust_remote_code=True)
                print("✅ all-MiniLM-L12-v2 loaded as fallback (with trust_remote_code)")
            except Exception as fallback_error2:
                print(f"⚠️ Error loading fallback model (method 2): {fallback_error2}")
                # Try to use the global semantic search model if available
                # (model is already declared as global at the top)
                if model is not None and hasattr(model, 'encode'):
                    print("✅ Using global semantic search model as fallback for popular topics")
                    popular_topics_embedding_model = model
                else:
                    print(f"❌ Failed to load fallback model: {fallback_error2}")
                    # Set to None but don't crash - the endpoint will handle it gracefully
                    popular_topics_embedding_model = None

# Load model when module is imported (works with all WSGI servers)
load_popular_topics_embedding_model()


# =========================================================================
# SEARCH ACCURACY AND RELIABILITY EVALUATION FUNCTIONS
# =========================================================================

def evaluate_search_accuracy(test_queries, ground_truth):
    """
    Evaluate search accuracy using precision and recall.
    
    Args:
        test_queries: List of test queries
        ground_truth: Dict mapping query to list of relevant project IDs
    
    Returns:
        dict with precision, recall, F1 scores
    """
    all_precisions = []
    all_recalls = []
    
    for query, relevant_ids in ground_truth.items():
        # Get search results
        results = search_faiss(query, top_k=20)
        retrieved_ids = [r['id'] for r in results]
        
        # Calculate precision and recall
        relevant_retrieved = len(set(retrieved_ids) & set(relevant_ids))
        
        if len(retrieved_ids) > 0:
            precision = relevant_retrieved / len(retrieved_ids)
        else:
            precision = 0.0
            
        if len(relevant_ids) > 0:
            recall = relevant_retrieved / len(relevant_ids)
        else:
            recall = 0.0
        
        all_precisions.append(precision)
        all_recalls.append(recall)
    
    avg_precision = sum(all_precisions) / len(all_precisions) if all_precisions else 0.0
    avg_recall = sum(all_recalls) / len(all_recalls) if all_recalls else 0.0
    f1 = 2 * (avg_precision * avg_recall) / (avg_precision + avg_recall) if (avg_precision + avg_recall) > 0 else 0
    
    return {
        "average_precision": float(avg_precision),  # Ensure Python float
        "average_recall": float(avg_recall),  # Ensure Python float
        "f1_score": float(f1),  # Ensure Python float
        "num_queries": int(len(test_queries))  # Ensure Python int
    }


def calculate_mrr(test_queries, ground_truth):
    """
    Calculate Mean Reciprocal Rank (MRR).
    Higher MRR = better (closer to 1.0)
    """
    reciprocal_ranks = []
    
    for query, relevant_ids in ground_truth.items():
        results = search_faiss(query, top_k=20)
        
        # Find rank of first relevant result
        for rank, result in enumerate(results, 1):
            if result['id'] in relevant_ids:
                reciprocal_ranks.append(1.0 / rank)
                break
        else:
            # No relevant result found
            reciprocal_ranks.append(0.0)
    
    mrr = sum(reciprocal_ranks) / len(reciprocal_ranks) if reciprocal_ranks else 0.0
    return float(mrr)  # Ensure Python float


def analyze_similarity_distribution(num_samples=100):
    """
    Analyze similarity score distribution to understand result quality.
    """
    import random
    import numpy as np
    
    # Get random sample of projects
    connection = get_connection()
    if not connection:
        return {"error": "Database connection failed"}
    
    cursor = connection.cursor(dictionary=True)
    cursor.execute("SELECT title FROM projects WHERE title IS NOT NULL AND title != '' LIMIT %s", (num_samples,))
    sample_titles = [row['title'] for row in cursor.fetchall()]
    cursor.close()
    connection.close()
    
    similarity_scores = []
    
    for title in sample_titles[:50]:  # Test with 50 queries
        results = search_faiss(title, top_k=10)
        if results:
            # Get top result similarity
            similarity_scores.append(results[0]['similarity'])
    
    if not similarity_scores:
        return {"error": "No similarity scores collected"}
    
    return {
        "mean_similarity": float(np.mean(similarity_scores)),
        "median_similarity": float(np.median(similarity_scores)),
        "std_similarity": float(np.std(similarity_scores)),
        "min_similarity": float(np.min(similarity_scores)),
        "max_similarity": float(np.max(similarity_scores)),
        "scores_above_76": int(sum(1 for s in similarity_scores if s >= 76)),
        "scores_above_51": int(sum(1 for s in similarity_scores if s >= 51)),
        "total_samples": int(len(similarity_scores))  # Ensure Python int
    }


def test_consistency(query, num_runs=5):
    """
    Test if search results are consistent across multiple runs.
    Returns coefficient of variation (lower = more reliable)
    """
    all_scores = []
    
    for _ in range(num_runs):
        results = search_faiss(query, top_k=10)
        if results:
            all_scores.append(results[0]['similarity'])
    
    if len(all_scores) < 2:
        return {"error": "Not enough data for consistency test"}
    
    import numpy as np
    mean_score = np.mean(all_scores)
    std_score = np.std(all_scores)
    cv = (std_score / mean_score) * 100 if mean_score > 0 else 0
    
    return {
        "mean_score": float(mean_score),
        "std_score": float(std_score),
        "coefficient_of_variation": float(cv),  # Lower is better (< 5% is good)
        "is_reliable": bool(cv < 5.0),  # Convert to Python bool for JSON serialization
        "num_runs": int(num_runs)  # Ensure Python int
    }


def compare_models(test_queries):
    """
    Compare accuracy of different embedding models.
    """
    models_to_test = [
        ("all-MiniLM-L12-v2", SentenceTransformer("all-MiniLM-L12-v2")),
        ("BGE-small-en-v1.5", SentenceTransformer("BAAI/bge-small-en-v1.5")),
    ]
    
    results = {}
    
    for model_name, test_model in models_to_test:
        # Store original model
        global model
        original_model = model
        
        # Set test model
        model = test_model
        
        # Test each query
        model_scores = []
        for query in test_queries:
            search_results = search_faiss(query, top_k=10)
            if search_results:
                model_scores.append(search_results[0]['similarity'])
        
        if model_scores:
            results[model_name] = {
                "avg_top_similarity": float(sum(model_scores) / len(model_scores)),
                "min_similarity": float(min(model_scores)),
                "max_similarity": float(max(model_scores)),
                "num_queries_tested": len(model_scores)
            }
        else:
            results[model_name] = {"error": "No results found"}
        
        # Restore original model
        model = original_model
    
    return results


def validate_thresholds(test_queries, ground_truth):
    """
    Test different similarity thresholds to find optimal value.
    """
    global MIN_SIMILARITY_THRESHOLD
    
    thresholds = [25, 30, 35, 40, 45, 50]
    results = {}
    original_threshold = 35  # Default threshold
    
    for threshold in thresholds:
        # Temporarily change threshold (note: this affects global behavior)
        # For safety, we'll calculate what results would be with each threshold
        precisions = []
        recalls = []
        
        for query, relevant_ids in ground_truth.items():
            search_results = search_faiss(query, top_k=20)
            
            # Filter by threshold manually (don't change global)
            filtered_results = [r for r in search_results if r.get('similarity', 0) >= threshold]
            retrieved_ids = [r['id'] for r in filtered_results]
            
            relevant_retrieved = len(set(retrieved_ids) & set(relevant_ids))
            
            precision = relevant_retrieved / len(retrieved_ids) if retrieved_ids else 0
            recall = relevant_retrieved / len(relevant_ids) if relevant_ids else 0
            
            precisions.append(precision)
            recalls.append(recall)
        
        results[threshold] = {
            "avg_precision": float(sum(precisions) / len(precisions)) if precisions else 0.0,
            "avg_recall": float(sum(recalls) / len(recalls)) if recalls else 0.0,
            "num_queries": len(test_queries)
        }
    
    return results


def generate_test_data_from_database(source="projects", num_queries=10, similarity_threshold=35, auto_ground_truth=True):
    """
    Generate test queries from your capstone_db database and automatically create ground truth.
    
    Args:
        source: "projects" (use project titles) or "search_logs" (use search terms)
        num_queries: Number of queries to generate
        similarity_threshold: Minimum similarity % to include in ground truth (default: 35%)
        auto_ground_truth: If True, automatically generate ground truth from search results
    
    Returns:
        dict with test_queries and automatically generated ground_truth from actual database
    """
    connection = get_connection()
    if not connection:
        return {"error": "Database connection failed"}
    
    cursor = connection.cursor(dictionary=True)
    ground_truth = {}
    test_queries = []
    query_details = []
    
    try:
        if source == "projects":
            # Get project titles from projects table in capstone_db
            cursor.execute("""
                SELECT id, title, keywords, abstract 
                FROM projects 
                WHERE title IS NOT NULL AND title != '' 
                ORDER BY RAND() 
                LIMIT %s
            """, (num_queries,))
            rows = cursor.fetchall()
            
            for row in rows:
                query = row['title']
                test_queries.append(query)
                query_details.append({
                    "query": query,
                    "source_id": row['id'],
                    "source": "projects"
                })
                
                if auto_ground_truth:
                    # Run actual search to find similar projects
                    search_results = search_faiss(query, top_k=20)
                    
                    # Filter results above similarity threshold
                    relevant_ids = []
                    for result in search_results:
                        if result.get('similarity', 0) >= similarity_threshold:
                            # Exclude the query's own ID (don't count self-match)
                            if result.get('id') != row['id']:
                                relevant_ids.append(result.get('id'))
                    
                    # If no results above threshold, include the query's own ID as exact match
                    if not relevant_ids:
                        relevant_ids = [row['id']]
                    
                    ground_truth[query] = relevant_ids[:10]  # Limit to top 10
                else:
                    # Manual mode - just include the query's own ID
                    ground_truth[query] = [row['id']]
        
        elif source == "search_logs":
            # Get search terms from search_logs table in capstone_db
            cursor.execute("""
                SELECT DISTINCT search_term, COUNT(*) as frequency
                FROM search_logs 
                WHERE search_term IS NOT NULL AND search_term != '' 
                GROUP BY search_term 
                ORDER BY frequency DESC 
                LIMIT %s
            """, (num_queries,))
            rows = cursor.fetchall()
            
            for row in rows:
                query = row['search_term']
                test_queries.append(query)
                query_details.append({
                    "query": query,
                    "frequency": row['frequency'],
                    "source": "search_logs"
                })
                
                if auto_ground_truth:
                    # Run actual search to find matching projects
                    search_results = search_faiss(query, top_k=20)
                    
                    # Filter results above similarity threshold
                    relevant_ids = []
                    for result in search_results:
                        if result.get('similarity', 0) >= similarity_threshold:
                            relevant_ids.append(result.get('id'))
                    
                    ground_truth[query] = relevant_ids[:10]  # Limit to top 10
                else:
                    # Manual mode - empty ground truth
                    ground_truth[query] = []
        
        cursor.close()
        connection.close()
        
        return {
            "success": True,
            "database": "capstone_db",
            "source_table": source,
            "test_queries": test_queries,
            "ground_truth": ground_truth,
            "query_details": query_details,
            "similarity_threshold_used": similarity_threshold,
            "auto_generated": bool(auto_ground_truth),  # Ensure Python bool for JSON serialization
            "total_queries": len(test_queries),
            "note": "Ground truth is automatically generated from actual search results. Review and adjust if needed."
        }
    
    except Exception as e:
        cursor.close()
        connection.close()
        return {
            "error": f"Error generating test data: {str(e)}",
            "database": "capstone_db"
        }


@app.route("/generate-test-data", methods=["GET"])
def generate_test_data():
    """
    Generate test queries from capstone_db database with automatic ground truth.
    
    Query params:
    - source: "projects" (use project titles) or "search_logs" (use search terms) - default: "projects"
    - num_queries: Number of queries to generate - default: 10
    - similarity_threshold: Minimum similarity % for ground truth - default: 35
    - auto_ground_truth: "true" to auto-generate ground truth, "false" for manual - default: "true"
    """
    try:
        source = request.args.get("source", "projects")  # "projects" or "search_logs"
        num_queries = int(request.args.get("num_queries", 10))
        similarity_threshold = int(request.args.get("similarity_threshold", 35))
        auto_ground_truth = request.args.get("auto_ground_truth", "true").lower() == "true"
        
        if source not in ["projects", "search_logs"]:
            return jsonify({
                "success": False,
                "error": "source must be 'projects' or 'search_logs'"
            }), 400
        
        test_data = generate_test_data_from_database(
            source=source, 
            num_queries=num_queries,
            similarity_threshold=similarity_threshold,
            auto_ground_truth=auto_ground_truth
        )
        
        if "error" in test_data:
            return jsonify(test_data), 500
        
        return jsonify({
            "success": True,
            "message": f"Generated test data from capstone_db.{source} table",
            "test_data": test_data,
            "usage": {
                "step1": "Review the generated test_queries and ground_truth",
                "step2": "Optionally adjust ground_truth if needed (remove/add project IDs)",
                "step3": "Use this data in /evaluate-search-full endpoint",
                "example_request": {
                    "url": "POST /evaluate-search-full",
                    "body": {
                        "test_queries": test_data["test_queries"],
                        "ground_truth": test_data["ground_truth"]
                    }
                }
            }
        })
    except Exception as e:
        print(f"❌ Error in generate_test_data: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


@app.route("/evaluate-search", methods=["GET"])
def evaluate_search():
    """
    Evaluate search accuracy and reliability.
    Automatically uses test data from capstone_db database.
    
    Query params:
    - source: "projects" or "search_logs" - default: "projects"
    - num_queries: Number of test queries - default: 10
    - similarity_threshold: Minimum similarity for ground truth - default: 35
    - use_db: "true" to use database, "false" for example data - default: "true"
    """
    try:
        # Default to using database data
        use_db_data = request.args.get("use_db", "true").lower() == "true"
        source = request.args.get("source", "projects")
        num_queries = int(request.args.get("num_queries", 10))
        similarity_threshold = int(request.args.get("similarity_threshold", 35))
        
        if use_db_data:
            # Generate test data from capstone_db database
            test_data = generate_test_data_from_database(
                source=source, 
                num_queries=num_queries,
                similarity_threshold=similarity_threshold,
                auto_ground_truth=True
            )
            
            if "error" in test_data:
                return jsonify(test_data), 500
            
            test_queries = test_data.get("test_queries", [])
            ground_truth = test_data.get("ground_truth", {})
            
            # Run full evaluation with ground truth
            if test_queries and ground_truth:
                accuracy_metrics = evaluate_search_accuracy(test_queries, ground_truth)
                mrr = calculate_mrr(test_queries, ground_truth)
            else:
                accuracy_metrics = None
                mrr = None
        else:
            # Use example test dataset
            test_queries = [
                "machine learning",
                "web development",
                "database system"
            ]
            test_data = None
            accuracy_metrics = None
            mrr = None
        
        # Run similarity distribution analysis (uses actual database)
        similarity_dist = analyze_similarity_distribution(num_samples=50)
        
        # Test consistency with first query
        consistency = None
        if test_queries:
            consistency = test_consistency(test_queries[0], num_runs=5)
        
        response = {
            "success": True,
            "database": "capstone_db" if use_db_data else "example_data",
            "test_queries_used": test_queries,
            "similarity_distribution": similarity_dist,
            "consistency": consistency,
            "recommendations": {
                "threshold_optimal": "35% (current)",
                "model_performance": "all-MiniLM-L12-v2 is standard for semantic search",
                "reliability": "Good" if consistency and consistency.get('is_reliable') else "Needs improvement"
            }
        }
        
        # Add accuracy metrics if available
        if accuracy_metrics:
            response["accuracy_metrics"] = accuracy_metrics
            response["mean_reciprocal_rank"] = mrr
            response["interpretation"] = {
                "precision": "Good" if accuracy_metrics['average_precision'] > 0.7 else "Needs improvement",
                "recall": "Good" if accuracy_metrics['average_recall'] > 0.6 else "Needs improvement",
                "f1_score": "Good" if accuracy_metrics['f1_score'] > 0.65 else "Needs improvement",
                "mrr": "Good" if mrr and mrr > 0.7 else "Needs improvement"
            }
            
            # Add threshold validation if ground truth is available
            if ground_truth:
                threshold_validation = validate_thresholds(test_queries, ground_truth)
                response["threshold_validation"] = threshold_validation
                
                # Find optimal threshold (best F1 score)
                best_threshold = None
                best_f1 = 0
                for threshold, metrics in threshold_validation.items():
                    precision = metrics['avg_precision']
                    recall = metrics['avg_recall']
                    f1 = 2 * (precision * recall) / (precision + recall) if (precision + recall) > 0 else 0
                    if f1 > best_f1:
                        best_f1 = f1
                        best_threshold = threshold
                
                current_threshold = similarity_threshold
                current_metrics = threshold_validation.get(current_threshold, {})
                current_precision = current_metrics.get('avg_precision', 0)
                current_recall = current_metrics.get('avg_recall', 0)
                current_f1 = 2 * (current_precision * current_recall) / (current_precision + current_recall) if (current_precision + current_recall) > 0 else 0
                
                response["threshold_analysis"] = {
                    "current_threshold": current_threshold,
                    "current_f1_score": float(current_f1),
                    "best_threshold": best_threshold,
                    "best_f1_score": float(best_f1),
                    "recommendation": "Keep current threshold" if best_threshold == current_threshold else f"Consider changing to {best_threshold}% for better F1 score",
                    "threshold_impact": {
                        "lower_threshold": {
                            "threshold": min(threshold_validation.keys()),
                            "precision": threshold_validation[min(threshold_validation.keys())]['avg_precision'],
                            "recall": threshold_validation[min(threshold_validation.keys())]['avg_recall']
                        },
                        "current_threshold": {
                            "threshold": current_threshold,
                            "precision": current_precision,
                            "recall": current_recall
                        },
                        "higher_threshold": {
                            "threshold": max(threshold_validation.keys()),
                            "precision": threshold_validation[max(threshold_validation.keys())]['avg_precision'],
                            "recall": threshold_validation[max(threshold_validation.keys())]['avg_recall']
                        }
                    }
                }
        
        if test_data:
            response["test_data_info"] = {
                "source_table": test_data.get("source_table"),
                "total_queries": int(test_data.get("total_queries", 0)) if test_data.get("total_queries") is not None else 0,
                "similarity_threshold_used": int(test_data.get("similarity_threshold_used", 35)) if test_data.get("similarity_threshold_used") is not None else 35,
                "auto_generated": bool(test_data.get("auto_generated", False))  # Ensure Python bool
            }
        
        # Ensure all values in response are JSON serializable
        def make_json_serializable(obj):
            """Recursively convert numpy types to Python native types"""
            if isinstance(obj, dict):
                return {k: make_json_serializable(v) for k, v in obj.items()}
            elif isinstance(obj, list):
                return [make_json_serializable(item) for item in obj]
            elif isinstance(obj, (np.integer, np.int64, np.int32)):
                return int(obj)
            elif isinstance(obj, (np.floating, np.float64, np.float32)):
                return float(obj)
            elif isinstance(obj, np.bool_):
                return bool(obj)
            elif isinstance(obj, np.ndarray):
                return obj.tolist()
            else:
                return obj
        
        # Clean the response before returning
        cleaned_response = make_json_serializable(response)
        return jsonify(cleaned_response)
    except Exception as e:
        print(f"❌ Error in evaluate_search: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


@app.route("/evaluate-search-full", methods=["POST"])
def evaluate_search_full():
    """
    Full evaluation with custom test dataset.
    
    Request body:
    {
        "test_queries": ["query1", "query2", ...],
        "ground_truth": {
            "query1": [project_id1, project_id2, ...],
            "query2": [project_id3, project_id4, ...]
        }
    }
    """
    try:
        data = request.get_json()
        test_queries = data.get("test_queries", [])
        ground_truth = data.get("ground_truth", {})
        
        if not test_queries or not ground_truth:
            return jsonify({
                "success": False,
                "error": "test_queries and ground_truth are required"
            }), 400
        
        # Run all evaluations
        accuracy_metrics = evaluate_search_accuracy(test_queries, ground_truth)
        mrr = calculate_mrr(test_queries, ground_truth)
        similarity_dist = analyze_similarity_distribution(num_samples=50)
        threshold_validation = validate_thresholds(test_queries, ground_truth)
        
        return jsonify({
            "success": True,
            "accuracy_metrics": accuracy_metrics,
            "mean_reciprocal_rank": mrr,
            "similarity_distribution": similarity_dist,
            "threshold_validation": threshold_validation,
            "interpretation": {
                "precision": "Good" if accuracy_metrics['average_precision'] > 0.7 else "Needs improvement",
                "recall": "Good" if accuracy_metrics['average_recall'] > 0.6 else "Needs improvement",
                "f1_score": "Good" if accuracy_metrics['f1_score'] > 0.65 else "Needs improvement",
                "mrr": "Good" if mrr > 0.7 else "Needs improvement"
            }
        })
    except Exception as e:
        print(f"❌ Error in evaluate_search_full: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


@app.route("/test-consistency", methods=["GET"])
def test_consistency_endpoint():
    """
    Test search result consistency for a given query.
    
    Query params:
    - query: The search query to test
    - num_runs: Number of runs (default: 5)
    """
    try:
        query = request.args.get("query", "")
        num_runs = int(request.args.get("num_runs", 5))
        
        if not query:
            return jsonify({
                "success": False,
                "error": "query parameter is required"
            }), 400
        
        consistency = test_consistency(query, num_runs=num_runs)
        
        return jsonify({
            "success": True,
            "query": query,
            "consistency": consistency
        })
    except Exception as e:
        print(f"❌ Error in test_consistency_endpoint: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


@app.route("/compare-models", methods=["POST"])
def compare_models_endpoint():
    """
    Compare different embedding models.
    
    Request body:
    {
        "test_queries": ["query1", "query2", ...]
    }
    """
    try:
        data = request.get_json()
        test_queries = data.get("test_queries", [])
        
        if not test_queries:
            return jsonify({
                "success": False,
                "error": "test_queries are required"
            }), 400
        
        comparison_results = compare_models(test_queries)
        
        return jsonify({
            "success": True,
            "model_comparison": comparison_results
        })
    except Exception as e:
        print(f"❌ Error in compare_models_endpoint: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500


# Global error handler to ensure all errors return JSON
@app.errorhandler(500)
def internal_error(error):
    """Handle 500 errors and return JSON instead of HTML"""
    print(f"❌ Internal Server Error: {error}")
    import traceback
    traceback.print_exc()
    # Check if request wants JSON
    if request.is_json or request.path.startswith('/api') or 'application/json' in request.headers.get('Accept', ''):
        return jsonify({
            "success": False,
            "error": "Internal server error",
            "details": str(error)
        }), 500
    # Otherwise return default Flask error
    return error

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000)
