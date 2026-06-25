// frontend/src/api/authAPI.js
import API from "./api";

export const unifiedSignup = (data) => API.post("/auth/signup", data);
export const unifiedLogin = (data) => API.post("/auth/login", data);
export const forgotPassword = (data) => API.post("/auth/forgot-password", data);
export const resetPassword = (data) => API.post("/auth/reset-password", data);


export const getAllUsers = () => API.get("/auth");
export const getUserProfile = (userId) => API.get(`/users/${userId}/profile`);
export const deleteUser = (userId) => API.delete(`/auth/${userId}`);
export const updateUser = (userId, data) => API.put(`/auth/${userId}`, data);
export const changePassword = (userId, data) => API.put(`/auth/${userId}/password`, data);
