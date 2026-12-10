import axios from 'axios'

export const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.PROD
    ? 'https://seam-analytics-api.onrender.com'
    : 'http://localhost:7860')

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 45000, // Accommodate Render free-tier cold start (~30-45s)
  headers: {
    'Content-Type': 'application/json',
  },
})

api.interceptors.response.use(
  (response) => response,
  (err) => {
    const base = err?.config?.baseURL || API_BASE
    const status = err?.response?.status ? ` (HTTP ${err.response.status})` : ''
    const detail = err?.message || 'Request failed'
    err.message = `[${base}]${status} ${detail}`
    return Promise.reject(err)
  },
)

export const ENDPOINTS = {
  health: '/health',
  metadata: '/api/v1/metadata',
  analytics: '/api/v1/analytics/summary',
  benchmark: '/api/v1/models/benchmark',
  predict: '/api/v1/predict',
  chat: '/api/v1/ai/chat',
  alertTest: '/api/v1/alerts/test',
}

export default api
