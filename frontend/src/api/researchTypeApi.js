// frontend/src/api/researchTypeApi.js
import API from "./api";

/**
 * Get all research types from the database
 * @returns {Promise<Object>} - Response with researchTypes array
 */
export const getAllResearchTypes = () => {
  return API.get("/research-types");
};

/**
 * Add a new research type
 * @param {string} typeName - The research type name
 * @param {number} encoderId - The encoder ID (optional, will be fetched from token if not provided)
 * @returns {Promise<Object>} - Response from the API
 */
export const addResearchType = (typeName, encoderId = null) => {
  return API.post("/research-types", { 
    type_name: typeName,
    encoder_id: encoderId
  });
};

/**
 * Update a research type
 * @param {string} oldTypeName - The current research type name
 * @param {string} typeName - The new research type name
 * @returns {Promise<Object>} - Response from the API
 */
export const updateResearchType = (oldTypeName, typeName) => {
  return API.put(`/research-types/${encodeURIComponent(oldTypeName)}`, {
    type_name: typeName
  });
};

/**
 * Delete a research type
 * @param {string} typeName - The research type name to delete
 * @returns {Promise<Object>} - Response from the API
 */
export const deleteResearchType = (typeName) => {
  return API.delete(`/research-types/${encodeURIComponent(typeName)}`);
};


