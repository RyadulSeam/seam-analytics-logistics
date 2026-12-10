import { motion } from 'framer-motion'
import {
  Moon,
  Sun,
  LayoutDashboard,
  AlertTriangle,
  BarChart3,
  Building2,
  MessageCircle,
  Wifi,
  WifiOff,
  RefreshCw,
} from 'lucide-react'
import { useTheme } from '../lib/useTheme'
import { cn } from '../lib/utils'

const MOBILE_VIEWS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'risk', label: 'Risk', icon: AlertTriangle },
  { id: 'benchmark', label: 'Models', icon: BarChart3 },
  { id: 'fleet', label: 'Fleet', icon: Building2 },
  { id: 'copilot', label: 'Seam AI', icon: MessageCircle },
]

export function PremiumHeader({ connectionStatus, onReconnect, className = '' }) {
  const { theme, toggleTheme } = useTheme()

  return (
    <header
      className={cn(
        'sticky top-0 z-50 min-h-16 py-2.5 border-b border-[rgb(var(--border)/0.5)] bg-[rgb(var(--card)/0.85)] backdrop-blur-xl flex items-center justify-between px-4 md:px-6 text-[rgb(var(--foreground))]',
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 via-indigo-500 to-emerald-500 flex items-center justify-center shadow-lg shadow-cyan-500/20">
          <svg width="22" height="22" viewBox="0 0 128 128" fill="none" aria-hidden="true">
            <path
              d="M64 20 C84 20, 96 30, 96 46 C96 56, 86 64, 74 64 L54 64 C42 64, 32 72, 32 82 C32 98, 44 108, 64 108 C84 108, 96 98, 96 84"
              stroke="white"
              strokeWidth="10"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </div>
        <div>
          <span className="font-bold text-lg tracking-tight">
            Seam <span className="text-accent-cyan">Analytics</span>
          </span>
          <span className="hidden sm:inline-block ml-2.5 text-[10px] font-semibold uppercase tracking-widest px-2 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan border border-accent-cyan/20">
            Logistics Ops
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          onClick={onReconnect}
          title="Check FastAPI backend connection (Render free tier may take ~30s on cold start)"
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
            connectionStatus === 'connected'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
              : connectionStatus === 'checking'
                ? 'bg-amber-500/10 border-amber-500/25 text-amber-500'
                : 'bg-crimson-500/10 border-crimson-500/25 text-crimson-500',
          )}
        >
          {connectionStatus === 'connected' ? (
            <Wifi className="w-3.5 h-3.5" />
          ) : connectionStatus === 'checking' ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <WifiOff className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">
            {connectionStatus === 'connected'
              ? 'API Ready'
              : connectionStatus === 'checking'
                ? 'Waking API…'
                : 'API Offline'}
          </span>
        </button>

        <button
          onClick={toggleTheme}
          className="w-9 h-9 rounded-full bg-[rgb(var(--secondary))] border border-[rgb(var(--border)/0.6)] flex items-center justify-center hover:border-accent-cyan transition-colors"
          aria-label="Toggle dark or light theme"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-600" />
          )}
        </button>
      </div>
    </header>
  )
}

export function PremiumBottomNav({ activeView, onViewChange }) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-50 flex items-center justify-around gap-1 px-2 py-1.5 rounded-2xl glass-panel w-[94vw] max-w-md"
    >
      {MOBILE_VIEWS.map((view) => {
        const Icon = view.icon
        const isActive = activeView === view.id
        return (
          <motion.button
            key={view.id}
            whileTap={{ scale: 0.92 }}
            onClick={() => onViewChange(view.id)}
            className={cn(
              'flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl transition-colors',
              isActive
                ? 'bg-accent-cyan/15 text-accent-cyan'
                : 'text-[rgb(var(--muted-foreground))] hover:text-accent-cyan',
            )}
          >
            <Icon className="w-4 h-4" />
            <span className="text-[10px] font-semibold tracking-tight">{view.label}</span>
          </motion.button>
        )
      })}
    </nav>
  )
}
