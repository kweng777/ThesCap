# Research Analytics Features Documentation

This document explains how the three main research analytics features work in the backend: **Popular Research Topics**, **Research Themes Over Time**, and **Popular Search Keywords**.

---

## 1. Popular Research Topics (`/popular-research-topics`)

### Overview
The Popular Research Topics feature identifies trending research topics by analyzing user search queries from the `search_logs` table. It uses **BERTopic** (a topic modeling library) to automatically cluster semantically similar search queries into topics, without relying on predefined themes.

### How It Works

#### Step 1: Data Collection
- Queries the `search_logs` table to retrieve all unique search terms and their frequencies
- Groups by `search_term` and counts occurrences
- Orders results by frequency (most searched first)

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

#### Step 2: Data Cleaning & Filtering
- **Gibberish Detection**: Filters out non-human-readable terms (e.g., "jdfj", "jgjredjgn") using the `is_human_readable()` function
- **Text Cleaning**: Normalizes search terms using `clean_search_term()`:
  - Converts to lowercase
  - Removes special characters
  - Removes stopwords
  - Filters words shorter than 3 characters
- **Frequency Expansion**: Expands search terms by their frequency (capped at 10x) to give more weight to frequently searched queries during clustering

#### Step 3: BERTopic Clustering
- Initializes BERTopic with:
  - **Embedding Model**: `all-MiniLM-L12-v2` (SentenceTransformer)
  - **Top N Words**: 5 words per topic
  - **Min Topic Size**: 2 queries minimum per topic
- Fits the model on expanded search terms to create semantic clusters
- Each cluster represents a research topic based purely on search behavior

#### Step 4: Topic Label Generation
- For each cluster, extracts top 3 keywords from BERTopic's topic representation
- Filters out generic words: `research`, `study`, `analysis`, `system`, `application`, `development`, `management`
- Creates a brief label (2-3 words) from meaningful keywords
- Example: If top words are `["ecommerce", "online", "shopping"]`, label becomes `"Ecommerce Online"`

#### Step 5: Frequency Calculation
- Maps each unique search term to its assigned topic cluster
- Calculates total frequency per topic by summing frequencies of all queries in that cluster
- Example: If topic "E-commerce" contains queries ["online shopping", "ecommerce", "online store"] with frequencies [10, 8, 5], total_count = 23

#### Step 6: Ranking & Output
- Sorts topics by `total_count` (descending)
- Removes duplicate topics (case-insensitive)
- Returns top N topics (default: 10)

### API Endpoint

**Request:**
```
GET /popular-research-topics?limit=10
```

**Response:**
```json
{
  "success": true,
  "topics": [
    {"topic": "E-commerce", "total_count": 45},
    {"topic": "AI Applications", "total_count": 32},
    {"topic": "Mobile Development", "total_count": 28}
  ]
}
```

### Key Features
- ✅ **No Predefined Themes**: Topics emerge purely from search behavior
- ✅ **Semantic Clustering**: Uses BERTopic to group similar queries intelligently
- ✅ **Frequency-Based Ranking**: Most searched topics appear first
- ✅ **Automatic Labeling**: Generates human-readable labels from cluster keywords
- ✅ **Gibberish Filtering**: Excludes nonsensical search terms

---

## 2. Research Themes Over Time (`/research-themes-over-time`)

### Overview
This feature analyzes how research themes have evolved across different years by examining project titles, keywords, and abstracts. It combines predefined theme matching with HDBSCAN clustering for unknown themes, and classifies each theme's trend (new, emerging, stable, declining).

### How It Works

#### Step 1: Data Collection & Year Extraction
- Fetches all projects with `title`, `keywords`, `abstract`, and `published_date`
- Extracts year from `published_date` (handles various date formats)
- Groups projects by year

#### Step 2: Theme Classification
For each project, the system attempts two classification methods:

**A. Predefined Theme Matching:**
- Uses `match_theme_by_keywords()` to check against `EXPANDED_THEME_RULES`
- Combines `title + keywords + abstract_summary` (first 2 sentences)
- If matched, assigns to predefined theme (e.g., "Food Processing Technology", "Cybersecurity Awareness")

**B. Unknown Project Clustering:**
- Projects that don't match predefined themes are stored for clustering
- Uses **HDBSCAN** (Hierarchical Density-Based Clustering) to group similar projects
- Parameters:
  - `min_cluster_size=3`: Minimum 3 projects per cluster
  - `metric='euclidean'`: Uses Euclidean distance on embeddings
- Unknown projects are assigned to clusters or "General Research" if no cluster found

#### Step 3: Frequency Calculation
- For each theme, counts projects per year
- Stores example titles (up to 3 per year, 5 total)
- Creates frequency dictionary: `{theme: {year: count}}`

#### Step 4: Trend Classification
Each theme is classified into one of four categories:

**Classification Logic:**
```python
recent_years = [current_year - 2, current_year - 1, current_year]
older_years = [years before current_year - 2]

recent_freq = sum(frequencies for recent_years)
older_freq = sum(frequencies for older_years)
first_year = first year theme appeared
```

**Categories:**
- **"new"**: Theme first appeared in current_year - 1 or current_year
- **"emerging"**: `recent_freq > older_freq * 1.5` (50%+ increase)
- **"declining"**: `older_freq > recent_freq * 1.5` (50%+ decrease)
- **"stable"**: Frequency changes are within 50% threshold

#### Step 5: Response Building
- Builds response with:
  - `theme`: Theme name
  - `frequencies_by_year`: `{year: count}` dictionary
  - `example_titles`: Sample project titles
  - `total_count`: Total projects across all years
  - `label`: Trend classification (new/emerging/stable/declining)

### API Endpoint

**Request:**
```
GET /research-themes-over-time
```

**Response:**
```json
{
  "success": true,
  "themes": [
    {
      "theme": "AI and Machine Learning",
      "frequencies_by_year": {
        "2020": "5",
        "2021": "8",
        "2022": "12",
        "2023": "18",
        "2024": "25"
      },
      "example_titles": ["Title 1", "Title 2", "Title 3"],
      "total_count": 68,
      "label": "emerging"
    }
  ],
  "years": ["2020", "2021", "2022", "2023", "2024"],
  "summary": {
    "total_themes": 15,
    "total_projects": 450,
    "year_range": "2020-2024"
  }
}
```

### Key Features
- ✅ **Hybrid Classification**: Combines predefined themes with automatic clustering
- ✅ **Temporal Analysis**: Tracks theme popularity across years
- ✅ **Trend Detection**: Automatically classifies themes as new/emerging/stable/declining
- ✅ **Example Titles**: Provides sample projects for each theme
- ✅ **HDBSCAN Clustering**: Discovers new themes from unmapped projects

---

## 3. Popular Search Keywords (`/popular-keywords`)

### Overview
The Popular Keywords feature extracts the most frequently searched keywords from user search logs. It focuses on short, meaningful keywords (1-2 words) and uses K-Means clustering to group semantically similar keywords together.

### How It Works

#### Step 1: Data Collection
- Queries `search_logs` for search terms with:
  - 1-2 words only (filters multi-word queries)
  - Minimum 2 characters
  - Maximum 1 space (ensures 1-2 words)
- Groups by `search_term` and counts frequencies

```sql
SELECT search_term, COUNT(*) as frequency
FROM search_logs
WHERE search_term IS NOT NULL 
  AND search_term != ''
  AND TRIM(search_term) != ''
  AND LENGTH(search_term) >= 2
  AND LENGTH(search_term) - LENGTH(REPLACE(search_term, ' ', '')) <= 1
GROUP BY search_term
HAVING frequency > 0
ORDER BY frequency DESC
```

#### Step 2: Gibberish Filtering
- Uses `is_human_readable()` to filter out nonsensical terms
- Only keeps keywords that:
  - Contain at least one vowel
  - Don't have excessive consecutive consonants
  - Are mostly alphabetic characters
  - Match common word patterns

#### Step 3: Semantic Embedding
- Creates embeddings for all filtered keywords using `all-MiniLM-L12-v2`
- Converts keywords to 384-dimensional vectors
- Each keyword is represented as a semantic vector

#### Step 4: K-Means Clustering
- Determines number of clusters: `min(max(2, limit), number_of_keywords)`
- Applies K-Means clustering on embeddings
- Groups semantically similar keywords together
- Example: ["machine", "learning", "ai", "artificial"] might cluster together

#### Step 5: Representative Keyword Selection
For each cluster, selects the best representative keyword:

**Selection Strategy:**
1. **Find Centroid**: Calculates cluster center from embeddings
2. **Calculate Distances**: Measures distance of each keyword to centroid
3. **Choose Representative**:
   - If keyword closest to centroid has ≥80% of max frequency → use it
   - Otherwise → use most frequent keyword in cluster

This ensures the representative is both semantically central and frequently searched.

#### Step 6: Frequency Aggregation
- Sums frequencies of all keywords in each cluster
- Example: If cluster contains ["machine" (10), "learning" (8), "ai" (5)], total frequency = 23

#### Step 7: Ranking & Output
- Sorts clusters by total frequency (descending)
- Returns top N keywords (default: 10)
- Formats keywords in Title Case for display

### API Endpoint

**Request:**
```
GET /popular-keywords?limit=10
```

**Response:**
```json
{
  "success": true,
  "keywords": [
    {"search_term": "Machine Learning", "frequency": 45},
    {"search_term": "E-commerce", "frequency": 32},
    {"search_term": "Cybersecurity", "frequency": 28}
  ]
}
```

### Key Features
- ✅ **Short Keywords Only**: Focuses on 1-2 word searches for clarity
- ✅ **Semantic Clustering**: Groups similar keywords (e.g., "ai" and "artificial intelligence")
- ✅ **Representative Selection**: Chooses best keyword per cluster (semantic + frequency)
- ✅ **Gibberish Filtering**: Excludes nonsensical search terms
- ✅ **Frequency Aggregation**: Combines frequencies of similar keywords

---

## Technical Details

### Dependencies

**Popular Research Topics:**
- `bertopic`: Topic modeling library
- `sentence-transformers`: For embeddings (`all-MiniLM-L12-v2`)

**Research Themes Over Time:**
- `hdbscan`: Density-based clustering for unknown themes
- `sentence-transformers`: For embeddings

**Popular Keywords:**
- `sklearn.cluster.KMeans`: K-Means clustering
- `sentence-transformers`: For embeddings

### Database Tables Used

1. **`search_logs`**: Stores user search queries
   - `search_term`: The actual search query
   - Other metadata (timestamp, user_id, etc.)

2. **`projects`**: Stores research projects/theses
   - `title`: Project title
   - `keywords`: Comma-separated keywords
   - `abstract`: Project abstract
   - `published_date`: Publication date
   - `program`: Academic program

### Helper Functions

- **`is_human_readable(text)`**: Checks if text is human-readable (not gibberish)
- **`clean_search_term(term)`**: Cleans and normalizes search terms
- **`match_theme_by_keywords(text, program)`**: Matches text to predefined themes
- **`calculate_trend(yearly_counts)`**: Calculates trend classification (Emerging/Stable/Declining)

---

## Performance Considerations

1. **BERTopic Clustering**: Can be computationally expensive for large datasets. The system expands terms by frequency (capped at 10x) to balance accuracy and performance.

2. **Embedding Generation**: All three features use sentence-transformers embeddings. Consider caching embeddings for frequently accessed data.

3. **Database Queries**: All endpoints query the database directly. Consider adding indexes on:
   - `search_logs.search_term`
   - `projects.published_date`
   - `projects.program`

4. **Memory Usage**: HDBSCAN and K-Means clustering load all data into memory. For very large datasets, consider batch processing.

---

## Future Enhancements

1. **Caching**: Cache popular topics/keywords for faster response times
2. **Real-time Updates**: WebSocket support for live updates
3. **Custom Time Ranges**: Allow filtering by date ranges
4. **Program-Specific Analysis**: Filter results by academic program
5. **Export Functionality**: Export analytics data to CSV/JSON

---

## Summary

| Feature | Data Source | Clustering Method | Output |
|---------|-------------|-------------------|--------|
| **Popular Research Topics** | `search_logs` | BERTopic | Top 10 topics with counts |
| **Research Themes Over Time** | `projects` | Predefined + HDBSCAN | Themes with yearly frequencies & trends |
| **Popular Keywords** | `search_logs` | K-Means | Top 10 keywords with frequencies |

All three features use semantic embeddings to understand meaning and group similar content, making them more intelligent than simple keyword matching.

