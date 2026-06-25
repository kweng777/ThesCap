
import axios from "axios";

const API = axios.create({
  baseURL: "http://192.168.254.107:5000/api", // backend base URL
});

// Optional: attach token automatically if logged in
API.interceptors.request.use((req) => {
  const token = localStorage.getItem("token");
  if (token) {
    req.headers.Authorization = `Bearer ${token}`;
  }
  return req;
});

// Handle token expiration - redirect to login if token is invalid/expired
API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      const { status, data } = error.response;
      
      // Handle token expiration or invalid token
      if (status === 401 || status === 403) {
        const errorMessage = data?.error || "";
        
        if (errorMessage.includes("token") || errorMessage.includes("expired") || errorMessage.includes("Invalid")) {
          // Clear token and redirect to login
          localStorage.removeItem("token");
          localStorage.removeItem("userId");
          localStorage.removeItem("role");
          
          // Only redirect if we're not already on the login page
          if (window.location.pathname !== "/" && !window.location.pathname.includes("/login")) {
            window.location.href = "/";
          }
        }
      }
    }
    
    return Promise.reject(error);
  }
);

export default API;
