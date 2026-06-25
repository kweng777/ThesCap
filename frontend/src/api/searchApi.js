// frontend/src/api/searchApi.js
import API from "./api";

/**
 * Log a search term to the database
 * @param {string} searchTerm - The search term to log
 * @returns {Promise<Object>} - Response from the API
 */
export const logSearch = (searchTerm) => {
  return API.post("/search-logs", { search_term: searchTerm });
};

/**
 * Get popular search keywords (exact search terms)
 * @param {number} limit - Maximum number of results (default: 10)
 * @returns {Promise<Object>} - Response with keywords array
 */
export const getPopularKeywords = (limit = 10) => {
  return API.get(`/search-logs/keywords?limit=${limit}`);
};

/**
 * Get popular research topics (categorized search terms)
 * @param {number} limit - Maximum number of results (default: 10)
 * @returns {Promise<Object>} - Response with topics array
 */
export const getPopularResearchTopics = (limit = 10) => {
  // Call Flask backend directly (port 8000) since this is a Flask endpoint
  return fetch(`http://localhost:8000/popular-research-topics?limit=${limit}`)
    .then(res => res.json())
    .then(data => ({ data }))
    .catch(err => {
      console.error("Error fetching popular research topics:", err);
      return { data: { success: false, topics: [] } };
    });
};

/**
 * Get common research topics grouped by program
 * @param {string} program - Optional program filter (e.g., 'BSIT', 'BSBA')
 * @param {string} year - Optional year filter (e.g., '2024')
 * @param {number} limit - Maximum number of topics to return (default: 10)
 * @returns {Promise<Object>} - Response with topics, counts, and programs arrays
 */
export const getCommonTopicsByProgram = (program = '', year = '', limit = 10) => {
  const params = new URLSearchParams();
  if (program) params.append('program', program);
  if (year) params.append('year', year);
  params.append('limit', limit.toString());
  
  return API.get(`/search-logs/common-topics?${params.toString()}`);
};

/**
 * Get research themes table data with trends, sparklines, keywords, and notes
 * @param {string} program - Optional program filter (e.g., 'BSIT', 'BSCS')
 * @returns {Promise<Object>} - Response with themes array
 */
export const getResearchThemesTable = (program = '') => {
  // Call Flask backend directly (port 8000) since this is a Flask endpoint
  const params = new URLSearchParams();
  if (program) params.append('program', program);
  
  return fetch(`http://localhost:8000/research-themes-table?${params.toString()}`)
    .then(res => {
      if (!res.ok) {
        // If response is not ok (404, 500, etc.), throw an error
        throw new Error(`HTTP error! status: ${res.status}`);
      }
      return res.json();
    })
    .then(data => ({ data }))
    .catch(err => {
      console.error("Error fetching research themes table:", err);
      // Return a proper error response structure
      return { 
        data: { 
          success: false, 
          error: err.message || "Failed to fetch research themes",
          themes: [] 
        } 
      };
    });
};
