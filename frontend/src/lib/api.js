import axios from 'axios'

const API_BASE =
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
