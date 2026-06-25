#!/bin/bash

# Test evaluation endpoints

echo "=== Testing Quick Evaluation ==="
curl http://localhost:8000/evaluate-search

echo -e "\n\n=== Testing Consistency ==="
curl "http://localhost:8000/test-consistency?query=machine%20learning&num_runs=5"

echo -e "\n\n=== Testing Full Evaluation ==="
curl -X POST http://localhost:8000/evaluate-search-full \
  -H "Content-Type: application/json" \
  -d '{
    "test_queries": ["machine learning", "web development"],
    "ground_truth": {
      "machine learning": [1, 5, 12],
      "web development": [3, 7, 15]
    }
  }'

echo -e "\n\n=== Testing Model Comparison ==="
curl -X POST http://localhost:8000/compare-models \
  -H "Content-Type: application/json" \
  -d '{
    "test_queries": ["machine learning", "web development", "database system"]
  }'

