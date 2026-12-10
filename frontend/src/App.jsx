import { useState, useEffect, useCallback } from 'react'
import Sidebar from './components/Sidebar'
import { PremiumHeader, PremiumBottomNav } from './components/PremiumNav'
import Overview from './views/Overview'
import RiskSimulator from './views/RiskSimulator'
import ModelBenchmark from './views/ModelBenchmark'
import FleetHealth from './views/FleetHealth'
import AICopilot from './views/AICopilot'
import { api, ENDPOINTS } from './lib/api'
import { useTheme } from './lib/useTheme'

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
      const res = await api.get(ENDPOINTS.health, { timeout: 15000 })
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
    <div className="min-h-screen flex flex-col antialiased" data-theme={theme}>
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
          <ViewComponent />
        </main>
      </div>
      <PremiumBottomNav activeView={activeView} onViewChange={setActiveView} />
    </div>
  )
}
