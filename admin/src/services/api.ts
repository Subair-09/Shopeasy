import axios from 'axios';

// Live production API endpoint on Vercel
const LIVE_API_BASE = 'https://backend-subair-09s-projects.vercel.app/api/v1/admin';

export const API_BASE = (import.meta as any).env?.VITE_API_URL || LIVE_API_BASE;

export const apiClient = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 12000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('adminToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Never trigger global redirect for the login endpoint itself
    const isLoginEndpoint = error.config?.url?.includes('/auth/login');
    if (error.response?.status === 401 && !isLoginEndpoint) {
      const hadToken = Boolean(localStorage.getItem('adminToken'));
      if (hadToken) {
        localStorage.removeItem('adminToken');
        localStorage.removeItem('adminUser');
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);
