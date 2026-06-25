# Underexplored Topics Identification System

## Overview

This system dynamically identifies and displays underexplored research topics from research gaps stored in the `projects` table. It uses Natural Language Processing (NLP) and machine learning clustering techniques to process research gap paragraphs and identify topics that have been studied less frequently.

## Architecture

### Technologies Used

1. **SentenceTransformer (all-MiniLM-L12-v2)**: 
   - Generates semantic embeddings from text
   - Converts research gap paragraphs into high-dimensional vectors
   - Enables semantic similarity comparison

2. **TF-IDF Vectorization**:
   - Extracts key phrases from research gap paragraphs
   - Identifies important concepts using Term Frequency-Inverse Document Frequency

3. **K-Means Clustering**:
   - Groups similar research gaps together based on semantic embeddings
   - Identifies recurring topics through clustering

4. **Pattern Matching**:
   - Extracts human-readable representative phrases
   - Refines topics to 3-15 words for display

### Process Flow

```
1. FILTER → Read and filter research gaps by program and year
2. EXTRACT → Use NLP to extract main concepts from each research gap
3. EMBED → Generate semantic embeddings using sentence-transformers
4. CLUSTER → Group similar topics using K-Means clustering
5. IDENTIFY → Clusters with fewer research gaps = underexplored topics
6. EXTRACT → Generate human-readable representative phrases
7. DISPLAY → Return top underexplored topics with frequency and examples
```

## API Endpoint

### Endpoint
```
POST /research-gaps-topics
```

### Request Format
```json
{
    "program": "BSIT",     // Required: Program name to filter by
    "year": "2024",        // Optional: Year to filter by
    "top_n": 7             // Optional: Number of topics to return (default: 7)
}
```

### Response Format
```json
{
    "topics": [
        "Feasibility of establishing IoT-based smart irrigation system",
        "Development of blockchain-based academic record management",
        ...
    ],
    "counts": [1, 2, ...],  // Frequency (number of research gaps per topic)
    "examples": [            // Optional: Example research gap text
        "There is a lack of studies focusing on...",
        ...
    ]
}
```

## Key Functions

### 1. `research_gaps_topics()`
Main endpoint handler that orchestrates the entire process:
- Filters research gaps by program and year
- Extracts topics using NLP
- Clusters similar topics
- Identifies underexplored topics (low frequency clusters)
- Returns formatted results

### 2. `extract_topic_sentence(research_gap_text)`
NLP function that extracts core topics from research gap paragraphs:

**Process:**
1. **Sentence Segmentation**: Splits paragraph into individual sentences
2. **Key Phrase Extraction**: Uses TF-IDF to identify important phrases
3. **Topic Identification**: Scores sentences based on:
   - Key phrase matches
   - Underexplored indicators (lack, few, limited, etc.)
   - Optimal sentence length (8-15 words)
4. **Phrase Refinement**: Extracts 3-15 word phrases using pattern matching

**Patterns Recognized:**
- "feasibility of X"
- "establishment of X"
- "few studies focus on X"
- "lack of X"
- Action verbs with topics: "establishing X", "developing X"

## Handling Dynamic Datasets

The system is designed to handle growing datasets efficiently:

1. **Filtered Processing**: Only processes research gaps filtered by program/year
   - New research gaps can be added without reprocessing all previous data
   - Database-level filtering reduces processing load

2. **Adaptive Clustering**: 
   - Number of clusters adapts to available data
   - Works with datasets of any size

3. **Incremental Processing**:
   - Each request only processes the filtered subset
   - No need to rebuild indexes or reprocess entire database

## Example Usage

### Python Example
```python
import requests

# Request underexplored topics for BSIT program in 2024
response = requests.post(
    "http://localhost:8000/research-gaps-topics",
    json={
        "program": "BSIT",
        "year": "2024",
        "top_n": 7
    }
)

data = response.json()
print("Underexplored Topics:")
for i, (topic, count) in enumerate(zip(data["topics"], data["counts"]), 1):
    print(f"{i}. {topic} (Frequency: {count})")
    if data.get("examples") and data["examples"][i-1]:
        print(f"   Example: {data['examples'][i-1][:100]}...")
```

### JavaScript/Frontend Example
```javascript
const response = await fetch("http://localhost:8000/research-gaps-topics", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
        program: "BSIT",
        year: "2024",
        top_n: 7
    })
});

const data = await response.json();
console.log("Topics:", data.topics);
console.log("Counts:", data.counts);
console.log("Examples:", data.examples);
```

## Database Schema

### Table: `projects`
- `id`: Primary key
- `research_gaps`: TEXT column containing research gap paragraphs
- `program`: VARCHAR column for program name (e.g., "BSIT")
- `published_date`: DATE column for filtering by year

## Performance Considerations

1. **Embedding Generation**: 
   - Uses sentence-transformers model (all-MiniLM-L12-v2)
   - Efficient for batch processing
   - Model is loaded once and reused

2. **Clustering**:
   - K-Means clustering is efficient for moderate dataset sizes
   - Clustering adapts to filtered data size

3. **Database Queries**:
   - Filtering happens at database level
   - Only relevant research gaps are fetched

## Error Handling

The endpoint handles various error cases:
- Missing required parameters (program)
- Database connection failures
- Invalid year format
- Empty result sets
- Processing errors

All errors return appropriate HTTP status codes and error messages.

## Future Enhancements

Potential improvements:
1. **KeyBERT Integration**: Use KeyBERT for better phrase extraction
2. **Caching**: Cache embeddings for frequently accessed programs
3. **Batch Processing**: Process multiple programs in parallel
4. **Topic Evolution Tracking**: Track how topics evolve over time
5. **Interactive Visualization**: Enhanced visualization of topic clusters

## Comments and Documentation

The codebase includes extensive inline comments explaining:
- Each step of the processing pipeline
- NLP techniques used
- Clustering methodology
- Pattern matching strategies
- Error handling approaches

All functions have detailed docstrings explaining their purpose, parameters, and return values.


