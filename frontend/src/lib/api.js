import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 15000, // 15 seconds timeout
  headers: {
    'Content-Type': 'application/json',
  },
})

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

      try {
        const refreshToken = localStorage.getItem('refreshToken')
        if (!refreshToken) {
          throw new Error('No refresh token')
        }

        const response = await axios.post(
          '/api/auth/refresh',
          { refreshToken }
        )

        const { accessToken, refreshToken: newRefreshToken } = response.data
        localStorage.setItem('accessToken', accessToken)
        localStorage.setItem('refreshToken', newRefreshToken)

        // Retry original request with new token
        originalRequest.headers.Authorization = `Bearer ${accessToken}`
        return api(originalRequest)
      } catch (refreshError) {
        // Refresh failed - clear tokens and redirect to login
        localStorage.removeItem('accessToken')
        localStorage.removeItem('refreshToken')
        window.location.href = '/login'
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

