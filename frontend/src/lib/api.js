import axios from 'axios'

const api = axios.create({
  // Use env-provided API URL; fall back to relative /api for dev proxy
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 15000, // 15 seconds timeout
  headers: {
    'Content-Type': 'application/json',
  },
})

// Global refresh handling to avoid duplicate refresh calls and flickering redirects
let isRefreshing = false
let refreshWaiters = []
let hasRedirected = false

const notifyWaiters = (newAccessToken) => {
  refreshWaiters.forEach((resume) => resume(newAccessToken))
  refreshWaiters = []
}

// Request interceptor - add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Response interceptor - handle token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    // If 401 and we haven't tried to refresh yet
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true

      const refreshToken = localStorage.getItem('refreshToken')
      if (!refreshToken) {
        // No refresh token; logout once and redirect
        if (!hasRedirected) {
          hasRedirected = true
          localStorage.removeItem('accessToken')
          localStorage.removeItem('refreshToken')
          window.location.replace('/login')
        }
        return Promise.reject(error)
      }

      // If a refresh is already in progress, queue this request until it completes
      if (isRefreshing) {
        return new Promise((resolve) => {
          refreshWaiters.push((newAccessToken) => {
            originalRequest.headers.Authorization = `Bearer ${newAccessToken}`
            resolve(api(originalRequest))
          })
        })
      }

      // Start refresh
      isRefreshing = true
      try {
        const response = await api.post('/auth/refresh', { refreshToken })
        const { accessToken, refreshToken: newRefreshToken } = response.data
        localStorage.setItem('accessToken', accessToken)
        localStorage.setItem('refreshToken', newRefreshToken)
        isRefreshing = false
        notifyWaiters(accessToken)

        // Retry original request with new token
        originalRequest.headers.Authorization = `Bearer ${accessToken}`
        return api(originalRequest)
      } catch (refreshError) {
        isRefreshing = false
        notifyWaiters(null)
        // Refresh failed - clear tokens and redirect once
        localStorage.removeItem('accessToken')
        localStorage.removeItem('refreshToken')
        if (!hasRedirected) {
          hasRedirected = true
          window.location.replace('/login')
        }
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  }
)

export default api

// ===== Shared Goals API =====
export const sharedGoalsAPI = {
  // Create a new shared goal
  create: (data) => api.post('/shared-goals', data),
  
  // Get all shared goals
  getAll: (params = {}) => api.get('/shared-goals', { params }),
  
  // Get single shared goal
  getById: (id) => api.get(`/shared-goals/${id}`),
  
  // Accept or reject a shared goal invitation
  respond: (id, response) => api.patch(`/shared-goals/${id}/respond`, { response }),
  
  // Schedule a shared goal
  schedule: (id, data) => api.post(`/shared-goals/${id}/schedule`, data),
  
  // Get schedules for a goal
  getSchedules: (id, params = {}) => api.get(`/shared-goals/${id}/schedules`, { params }),
  
  // Mark schedule as complete
  completeSchedule: (scheduleId, data) => api.patch(`/shared-goals/schedule/${scheduleId}/complete`, data),
  
  // Get goal history
  getHistory: (id) => api.get(`/shared-goals/${id}/history`),
  
  // Delete/Cancel a goal
  delete: (id) => api.delete(`/shared-goals/${id}`)
}

