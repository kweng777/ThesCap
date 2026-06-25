// frontend/src/api/programApi.js
import API from "./api";

/**
 * Get all programs from the database
 * @returns {Promise<Object>} - Response with programs array
 */
export const getAllPrograms = () => {
  return API.get("/programs");
};

/**
 * Add a new program
 * @param {string} programName - The program name
 * @param {string} programDescription - The program description (optional)
 * @param {number[]} researchTypeIds - Research type IDs assigned to the program
 * @returns {Promise<Object>} - Response from the API
 */
export const addProgram = (programName, programDescription, researchTypeIds = []) => {
  return API.post("/programs", { 
    program_name: programName,
    program_description: programDescription,
    research_type_ids: researchTypeIds 
  });
};

/**
 * Update a program
 * @param {string} oldProgramName - The current program name
 * @param {string} programName - The new program name
 * @param {string} programDescription - The new program description (optional)
 * @param {number[]} researchTypeIds - Research type IDs assigned to the program
 * @returns {Promise<Object>} - Response from the API
 */
export const updateProgram = (oldProgramName, programName, programDescription, researchTypeIds) => {
  const payload = {
    program_name: programName,
    program_description: programDescription
  };

  if (Array.isArray(researchTypeIds)) {
    payload.research_type_ids = researchTypeIds;
  }

  return API.put(`/programs/${encodeURIComponent(oldProgramName)}`, payload);
};

/**
 * Delete a program
 * @param {string} programName - The program name to delete
 * @returns {Promise<Object>} - Response from the API
 */
export const deleteProgram = (programName) => {
  return API.delete(`/programs/${encodeURIComponent(programName)}`);
};
