# NLP Methods and Techniques Used in Research Analytics

This document explains the Natural Language Processing (NLP) methods and techniques used in three key features of the research analytics system:

1. **Popular Research Topics**
2. **Popular Search Keywords**
3. **Research Themes Table**

---

## 1. Popular Research Topics (`/popular-research-topics`)

### Overview
This endpoint identifies the most popular research topics by analyzing user search queries from the **search_logs table** using simple frequency-based counting. It shows what users are actually searching for, providing insights into trending research interests.

### Data Source
- **Table**: `search_logs`
- **Field**: `search_term` (what users actually searched)
- **Purpose**: Identify trending research topics based on user search behavior

### NLP Pipeline

#### Step 1: Data Retrieval
- Fetches all unique search terms from `search_logs` table
- Groups by `search_term` and counts frequency (how many times each term was searched)
- Filters out NULL, empty, and whitespace-only values
- Orders by frequency (most searched first)

**SQL Query:**
```sql
SELECT search_term, COUNT(*) as frequency
FROM search_logs
WHERE search_term IS NOT NULL 
  AND search_term != ''
  AND TRIM(search_term) != ''
GROUP BY search_term
HAVING frequency > 0
ORDER BY frequency DESC
```

#### Step 2: Human Readability Filtering
- **Gibberish Detection**: Uses `is_human_readable()` function to filter out nonsensical terms
  - Checks for vowel presence
  - Validates consonant patterns
  - Filters non-alphabetic patterns
- **Length Filtering**: 
  - Minimum 3 characters per search term
  - Single words must be ≥ 3 characters
- **Pattern Filtering**:
  - Removes terms with too many single characters (>50% of words)
  - Removes terms with excessive digits (>50% of characters)
  - Removes repeated nonsense patterns (e.g., "aaa", "abc abc")

#### Step 3: Text Formatting
- **Capitalization**: Capitalizes first letter of each word for better presentation
- **Preservation**: Keeps original search terms (no semantic grouping)
- **Example**: "machine learning" → "Machine Learning"

#### Step 4: Frequency Counting
- **Method**: Direct SQL `COUNT(*)` aggregation
- **Result**: Each search term gets a frequency count (how many times it was searched)
- **No Clustering**: Each unique search term is treated as a separate topic

#### Step 5: Ranking and Sorting
- **Method**: SQL `ORDER BY frequency DESC`
- **Order**: Descending (most searched first)
- **Limit**: Top 10 most popular search terms

#### Step 6: Result Formatting
- **Output Structure**:
  ```json
  {
    "topic": "Machine Learning",
    "count": 42
  }
  ```
- **Sorting**: By count (descending) - most popular topics first

### Key NLP Techniques Used
1. **Text Normalization** (Capitalization for display)
2. **Human Readability Detection** (Rule-based filtering)
3. **Frequency Analysis** (Simple SQL counting)
4. **Ranking** (Frequency-based sorting)

### Advantages
- ✅ Simple and fast (no ML models needed)
- ✅ Real-time trending topics
- ✅ Reflects actual user search behavior
- ✅ No computational overhead
- ✅ Easy to understand and maintain
- ✅ Shows exactly what users are searching for

### Limitations
- ❌ No semantic grouping (treats "AI" and "artificial intelligence" as different topics)
- ❌ No topic clustering (each search term is a separate topic)
- ❌ No context awareness
- ❌ May show variations of the same concept as separate topics

### Why Not BERTopic?
BERTopic is designed for longer documents (paragraphs, full texts), not short search queries (typically 1-3 words). Using BERTopic on search logs would:
- Require significant computational overhead
- Produce many small, noisy clusters
- Not provide meaningful semantic grouping for short queries
- Be slower than simple frequency counting

**Simple frequency counting is the ideal approach for search logs.**

---

## 2. Popular Search Keywords (`/popular-keywords`)

### Overview
This endpoint extracts and counts popular keywords from user search queries in the **search_logs table** using simple frequency-based analysis.

### Data Source
- **Table**: `search_logs`
- **Field**: `search_term` (what users actually searched)
- **Purpose**: Identify trending search terms

### NLP Pipeline

#### Step 1: Data Retrieval
- Fetches all search terms from `search_logs` table
- Filters out NULL and empty values

#### Step 2: Text Normalization
- **Lowercasing**: Converts all text to lowercase
- **Punctuation Removal**: Removes special characters using regex `[^\w\s]`
- **Whitespace Normalization**: Removes extra spaces

#### Step 3: Tokenization
- **Method**: Simple whitespace splitting
- **Result**: Individual words extracted from search queries

#### Step 4: Stopword Removal
- **Stopword List**: Predefined set of common English stopwords
- **Categories Removed**:
  - Articles: "the", "a", "an"
  - Prepositions: "of", "on", "in", "to", "for", "with", "by"
  - Conjunctions: "and", "or", "but", "nor"
  - Auxiliary verbs: "is", "are", "be", "was", "were", "have", "has"
  - Pronouns: "this", "that", "these", "those", "it", "they"
  - Question words: "what", "which", "who", "where", "when", "why", "how"

#### Step 5: Filtering
- **Minimum Length**: Words must be ≥ 2 characters
- **Exclude Numbers**: Pure numeric strings are filtered out
- **Stopword Filtering**: Removes common stopwords

#### Step 6: Frequency Counting
- **Method**: Python `Counter` class
- **Process**: Counts occurrences of each unique keyword across all search logs
- **Output**: Dictionary of `{keyword: frequency}`

#### Step 7: Ranking and Sorting
- **Method**: `Counter.most_common()` - automatically sorted by frequency
- **Order**: Descending (most frequent first)
- **Limit**: Top N keywords (default: 10)

### Key NLP Techniques Used
1. **Tokenization** (Whitespace-based)
2. **Text Normalization** (Lowercasing, punctuation removal)
3. **Stopword Removal** (Rule-based filtering)
4. **Frequency Analysis** (Simple counting)
5. **Ranking** (Frequency-based sorting)

### Advantages
- ✅ Simple and fast (no ML models needed)
- ✅ Real-time trending keywords
- ✅ Reflects actual user search behavior
- ✅ No computational overhead
- ✅ Easy to understand and maintain

### Limitations
- ❌ No semantic understanding (treats "AI" and "artificial intelligence" as different)
- ❌ No phrase detection (multi-word phrases split into individual words)
- ❌ No context awareness

---

## 3. Research Themes Table (`/research-themes-table`)

### Overview
This endpoint discovers research themes from projects, analyzes trends over time, and provides comprehensive theme analytics including sparklines, keywords, and trend indicators.

### Data Source
- **Table**: `projects`
- **Fields Combined**: `title + keywords + abstract + objectives + rationale + scope + limitations`
- **Additional Fields**: `published_date` (for trend analysis)

### NLP Pipeline

#### Step 1: Data Preparation
- Fetches projects with optional program filter
- Combines text fields: `title + keywords + abstract + objectives + rationale + scope + limitations`
- Extracts publication year from `published_date`

#### Step 2: Embedding Generation
- **Model**: `BAAI/bge-small-en-v1.5` (BGE-Small)
- **Purpose**: Create semantic embeddings for clustering
- **Output**: 384-dimensional vectors for each project

#### Step 3: Clustering with BERTopic
- **Algorithm**: BERTopic
- **Embedding Model**: BGE-Small
- **Configuration**:
  - `top_n_words=5`: Top 5 keywords per theme
  - `min_topic_size=3`: Minimum 3 projects per theme
  - Uses HDBSCAN internally for clustering

**Clustering Process:**
1. Projects are embedded using BGE-Small
2. HDBSCAN groups similar projects into clusters
3. Each cluster represents a research theme
4. Outliers (cluster_id = -1) are skipped

#### Step 4: Theme Labeling
- **Method 1**: Extract from BERTopic topic representation
  - Gets top keywords from `topic_model.get_topic(topic_id)`
  - Combines top 2-3 meaningful words
- **Method 2**: Fallback to `extract_theme_label_from_text()`
  - Uses sample project titles from the cluster
  - Extracts meaningful words using TF-IDF-like approach

#### Step 5: Trend Analysis
- **Time Periods**:
  - **Recent**: Last 2-3 years (current_year - 2 to current_year)
  - **Older**: 3-5 years ago (current_year - 5 to current_year - 2)
- **Trend Calculation**:
  - **Emerging**: `recent_count > older_count * 1.5` OR new theme in last 2 years
  - **Declining**: `older_count > recent_count * 1.5`
  - **Stable**: Otherwise
- **Method**: Simple frequency comparison over time periods

#### Step 6: Sparkline Generation
- **Data**: Yearly publication counts per theme
- **Method**: Count projects per year for each theme
- **Output**: Array of values for each year (missing years = 0)
- **Visualization**: Text-based sparklines using Unicode blocks (▁▂▃▄▅▆▇█)

#### Step 7: Keyword Extraction
- **Source**: Project keywords from cluster members
- **Method**: 
  - Splits comma-separated keywords
  - Counts frequency using `Counter`
  - Selects top 5 most frequent keywords
- **Output**: List of top keywords per theme

#### Step 8: Notes Generation
- **Rule-based Logic**:
  - **Emerging**: "New theme since {year}" or "Gaining traction since {year}"
  - **Declining**: "Decreasing activity in recent years"
  - **Stable**: "Consistent research area" (if > 3 years of data)

### Key NLP Techniques Used
1. **Semantic Embeddings** (BGE-Small)
2. **Topic Modeling** (BERTopic)
3. **Density-Based Clustering** (HDBSCAN)
4. **Keyword Extraction** (Frequency-based from project keywords)
5. **Temporal Analysis** (Trend detection over time)
6. **Text Labeling** (Theme name generation)

### Advantages
- ✅ Dynamic theme discovery
- ✅ Trend analysis over time
- ✅ Comprehensive theme information (keywords, trends, sparklines)
- ✅ No predefined themes required
- ✅ Scales with data growth

---

## Comparison Summary

| Feature | Data Source | NLP Method | Complexity | Real-time |
|---------|-------------|------------|------------|-----------|
| **Popular Research Topics** | Search logs | Frequency counting | Low (rule-based) | Yes (fast) |
| **Popular Search Keywords** | Search logs | Frequency counting | Low (rule-based) | Yes (fast) |
| **Research Themes Table** | Projects table | BERTopic + BGE-Small | High (ML-based) | No (requires processing) |

---

## Technical Stack

### Embedding Models
- **BGE-Small** (`BAAI/bge-small-en-v1.5`)
  - Type: Dense semantic embeddings
  - Dimensions: 384
  - Purpose: Semantic understanding and clustering
  - **Used in**: Research Themes Table only

### Topic Modeling
- **BERTopic**
  - Framework: Python library for topic modeling
  - Clustering: HDBSCAN (density-based)
  - Representation: c-TF-IDF
  - Purpose: Discover topics from text collections
  - **Used in**: Research Themes Table only (not used for Popular Research Topics)

### Text Processing
- **Python Standard Library**:
  - `re` (regex) for text cleaning
  - `Counter` for frequency counting
  - String methods for normalization

### No Heavy NLP Libraries Used
- ❌ No spaCy
- ❌ No NLTK (except for word validation in keyword-search)
- ❌ No transformers for topic modeling (BERTopic handles it)
- ✅ Lightweight, efficient processing

---

## Performance Considerations

1. **Popular Research Topics**: 
   - Very fast (simple SQL counting)
   - Can be updated in real-time
   - Minimal computational overhead
   - No ML models required

2. **Popular Search Keywords**:
   - Very fast (simple counting)
   - Can be updated in real-time
   - Minimal computational overhead

3. **Research Themes Table**:
   - Requires embedding generation (moderate computation)
   - BERTopic clustering (moderate computation)
   - Trend analysis adds minimal overhead
   - Best for periodic updates

---

## Future Improvements

1. **Caching**: Cache embeddings and clustering results
2. **Incremental Updates**: Update clusters incrementally as new projects are added
3. **Phrase Detection**: Better handling of multi-word phrases in keyword extraction
4. **Semantic Keyword Grouping**: Group semantically similar keywords (e.g., "AI" and "artificial intelligence")
5. **Advanced Trend Analysis**: Use time series analysis for better trend prediction

---

## References

- **BGE-Small**: [BAAI/bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5)
- **BERTopic**: [BERTopic Documentation](https://maartengr.github.io/BERTopic/)
- **HDBSCAN**: Density-based clustering algorithm used internally by BERTopic

