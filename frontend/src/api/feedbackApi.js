// frontend/src/api/feedbackApi.js
import API from "./api";

/**
 * Submit feedback
 * @param {Object} feedbackData - { category, title, message }
 * @returns {Promise<Object>} - Response from the API
 */
export const submitFeedback = (feedbackData) => {
  return API.post("/feedback", feedbackData);
};

/**
 * Get all feedback (admin only)
 * @param {string} status - Optional status filter
 * @returns {Promise<Object>} - Response with feedback array
 */
export const getAllFeedback = (status = null) => {
  const params = status ? `?status=${status}` : "";
  return API.get(`/feedback${params}`);
};

/**
 * Get user's own feedback
 * @returns {Promise<Object>} - Response with feedback array
 */
export const getMyFeedback = () => {
  return API.get("/feedback/my-feedback");
};

/**
 * Mark feedback as read (admin)
 * @param {number} feedbackId - The feedback ID
 * @returns {Promise<Object>} - Response from the API
 */
export const markFeedbackAsRead = (feedbackId) => {
  return API.put(`/feedback/${feedbackId}/read`);
};

/**
 * Reply to feedback (admin)
 * @param {number} feedbackId - The feedback ID
 * @param {string} reply - The reply message
 * @returns {Promise<Object>} - Response from the API
 */
export const replyToFeedback = (feedbackId, reply) => {
  return API.put(`/feedback/${feedbackId}/reply`, { reply });
};

/**
 * Get unread feedback count (admin)
 * @returns {Promise<Object>} - Response with count
 */
export const getUnreadFeedbackCount = () => {
  return API.get("/feedback/count/unread");
};

/**
 * Get unread replies count (user)
 * @returns {Promise<Object>} - Response with count
 */
export const getUnreadRepliesCount = () => {
  return API.get("/feedback/count/replies");
};

/**
 * Mark feedback reply as seen by user
 * @param {number} feedbackId - The feedback ID
 * @returns {Promise<Object>} - Response from the API
 */
export const markFeedbackReplyAsSeen = (feedbackId) => {
  return API.put(`/feedback/${feedbackId}/seen`);
};


