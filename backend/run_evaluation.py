"""
Simple script to run search accuracy and reliability evaluation
Run this while your Flask server is running (python app.py)
"""

import requests
import json
import time

BASE_URL = "http://localhost:8000"

def print_header(title):
    print("\n" + "="*70)
    print(f"  {title}")
    print("="*70)

def run_quick_evaluation():
    """Run quick evaluation using database data"""
    print_header("QUICK EVALUATION (Using capstone_db.projects)")
    
    try:
        response = requests.get(
            f"{BASE_URL}/evaluate-search",
            params={
                "source": "projects",
                "num_queries": 10,
                "similarity_threshold": 35
            },
            timeout=120  # 2 minutes timeout
        )
        
        if response.status_code == 200:
            data = response.json()
            print(json.dumps(data, indent=2))
            
            if "accuracy_metrics" in data:
                print("\n" + "-"*70)
                print("ACCURACY SUMMARY:")
                print("-"*70)
                metrics = data["accuracy_metrics"]
                print(f"  Precision: {metrics['average_precision']:.2%}")
                print(f"  Recall:    {metrics['average_recall']:.2%}")
                print(f"  F1 Score:  {metrics['f1_score']:.2%}")
                if "mean_reciprocal_rank" in data:
                    print(f"  MRR:       {data['mean_reciprocal_rank']:.3f}")
        else:
            print(f"Error: {response.status_code}")
            print(response.text)
    except requests.exceptions.ConnectionError:
        print("❌ ERROR: Cannot connect to Flask server!")
        print("   Make sure you've started the server with: python app.py")
    except Exception as e:
        print(f"❌ Error: {e}")

def run_consistency_test():
    """Test consistency for a specific query"""
    print_header("CONSISTENCY TEST")
    
    query = input("Enter a search query to test (or press Enter for default 'machine learning'): ").strip()
    if not query:
        query = "machine learning"
    
    try:
        response = requests.get(
            f"{BASE_URL}/test-consistency",
            params={"query": query, "num_runs": 5},
            timeout=60
        )
        
        if response.status_code == 200:
            data = response.json()
            print(json.dumps(data, indent=2))
            
            if "consistency" in data:
                cons = data["consistency"]
                print("\n" + "-"*70)
                print("CONSISTENCY SUMMARY:")
                print("-"*70)
                print(f"  Mean Score: {cons.get('mean_score', 0):.2f}%")
                print(f"  Std Dev:    {cons.get('std_score', 0):.2f}%")
                print(f"  CV:         {cons.get('coefficient_of_variation', 0):.2f}%")
                print(f"  Reliable:   {'✅ Yes' if cons.get('is_reliable') else '❌ No'}")
        else:
            print(f"Error: {response.status_code}")
            print(response.text)
    except requests.exceptions.ConnectionError:
        print("❌ ERROR: Cannot connect to Flask server!")
        print("   Make sure you've started the server with: python app.py")
    except Exception as e:
        print(f"❌ Error: {e}")

def generate_test_data():
    """Generate test data from database"""
    print_header("GENERATE TEST DATA")
    
    source = input("Source (projects/search_logs) [default: projects]: ").strip() or "projects"
    num_queries = input("Number of queries [default: 10]: ").strip() or "10"
    
    try:
        response = requests.get(
            f"{BASE_URL}/generate-test-data",
            params={
                "source": source,
                "num_queries": int(num_queries),
                "similarity_threshold": 35
            },
            timeout=120
        )
        
        if response.status_code == 200:
            data = response.json()
            print(json.dumps(data, indent=2))
            
            if "test_data" in data:
                test_data = data["test_data"]
                print("\n" + "-"*70)
                print("TEST DATA SUMMARY:")
                print("-"*70)
                print(f"  Total Queries: {test_data.get('total_queries', 0)}")
                print(f"  Source Table:  {test_data.get('source_table', 'N/A')}")
                print(f"  Database:      {test_data.get('database', 'N/A')}")
        else:
            print(f"Error: {response.status_code}")
            print(response.text)
    except requests.exceptions.ConnectionError:
        print("❌ ERROR: Cannot connect to Flask server!")
        print("   Make sure you've started the server with: python app.py")
    except Exception as e:
        print(f"❌ Error: {e}")

def main():
    print("\n" + "="*70)
    print("  SEARCH ACCURACY & RELIABILITY EVALUATION")
    print("="*70)
    print("\n⚠️  IMPORTANT: Make sure Flask server is running!")
    print("   Start it with: python app.py")
    print("\nWaiting 3 seconds for you to check...")
    time.sleep(3)
    
    while True:
        print("\n" + "="*70)
        print("  SELECT AN OPTION:")
        print("="*70)
        print("1. Quick Evaluation (uses capstone_db.projects)")
        print("2. Consistency Test (test a specific query)")
        print("3. Generate Test Data (from database)")
        print("4. Exit")
        
        choice = input("\nEnter choice (1-4): ").strip()
        
        if choice == "1":
            run_quick_evaluation()
        elif choice == "2":
            run_consistency_test()
        elif choice == "3":
            generate_test_data()
        elif choice == "4":
            print("\n👋 Goodbye!")
            break
        else:
            print("❌ Invalid choice. Please enter 1-4.")
        
        input("\nPress Enter to continue...")

if __name__ == "__main__":
    main()

