import { lazy, Suspense, useState, useEffect, useCallback } from 'react'
import Sidebar from './components/Sidebar'
import { PremiumHeader, PremiumBottomNav } from './components/PremiumNav'
import { api, ENDPOINTS } from './lib/api'
import { useTheme } from './lib/useTheme'

const Overview = lazy(() => import('./views/Overview'))
const RiskSimulator = lazy(() => import('./views/RiskSimulator'))
const ModelBenchmark = lazy(() => import('./views/ModelBenchmark'))
const FleetHealth = lazy(() => import('./views/FleetHealth'))
const AICopilot = lazy(() => import('./views/AICopilot'))

const VIEW_COMPONENTS = {
  overview: Overview,
  risk: RiskSimulator,
  benchmark: ModelBenchmark,
  fleet: FleetHealth,
  copilot: AICopilot,
}

export default function App() {
  const [activeView, setActiveView] = useState('overview')
  const [connectionStatus, setConnectionStatus] = useState('checking')
  const { theme } = useTheme()

  const checkHealth = useCallback(async () => {
    setConnectionStatus('checking')
    try {
      const res = await api.get(ENDPOINTS.health)
      setConnectionStatus(res.status === 200 ? 'connected' : 'disconnected')
    } catch {
      setConnectionStatus('disconnected')
    }
  }, [])

  useEffect(() => {
    const initialTimer = setTimeout(() => {
      checkHealth()
    }, 0)
    const iv = setInterval(checkHealth, 45000)
    return () => {
      clearTimeout(initialTimer)
      clearInterval(iv)
    }
  }, [checkHealth])

  const ViewComponent = VIEW_COMPONENTS[activeView] || Overview

  return (
    <div
      className="min-h-screen flex flex-col antialiased"
      data-theme={theme}
      aria-label="Seam Analytics executive command suite"
    >
      <PremiumHeader
        connectionStatus={connectionStatus}
        onReconnect={checkHealth}
        className="pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-2.5"
      />
      <div className="flex flex-1">
        <Sidebar
          activeView={activeView}
          onViewChange={setActiveView}
          connectionStatus={connectionStatus}
          onReconnect={checkHealth}
        />
        <main className="flex-1 md:pl-64 pt-6 pb-24 md:pb-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
          <Suspense
            fallback={
              <div className="flex h-64 items-center justify-center">
                <div className="h-10 w-10 animate-spin rounded-full border-4 border-accent-cyan border-t-transparent" />
              </div>
            }
          >
            <ViewComponent />
          </Suspense>
        </main>
      </div>
      <PremiumBottomNav activeView={activeView} onViewChange={setActiveView} />
    </div>
  )
}
