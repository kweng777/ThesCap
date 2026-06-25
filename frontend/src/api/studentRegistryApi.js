// frontend/src/api/studentRegistryApi.js
import API from "./api";

/**
 * Get all registered student IDs
 * @returns {Promise<Object>} - Response with registries array
 */
export const getAllStudentRegistries = () => {
  return API.get("/student-registry");
};

/**
 * Register a new student ID
 * @param {string} studentId - The student ID (format: 0000-0000)
 * @param {string} program - The program name
 * @returns {Promise<Object>} - Response from the API
 */
export const registerStudentId = (studentId, program) => {
  return API.post("/student-registry", { 
    studentId,
    program 
  });
};

/**
 * Update an existing student ID registry
 * @param {number} id - The registry ID
 * @param {string} studentId - The student ID (format: 0000-0000)
 * @param {string} program - The program name
 * @returns {Promise<Object>} - Response from the API
 */
export const updateStudentRegistry = (id, studentId, program) => {
  return API.put(`/student-registry/${id}`, { 
    studentId,
    program 
  });
};

/**
 * Delete a student ID registry
 * @param {number} id - The registry ID
 * @returns {Promise<Object>} - Response from the API
 */
export const deleteStudentRegistry = (id) => {
  return API.delete(`/student-registry/${id}`);
};

