import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  AlertTriangle,
  BarChart3,
  Building2,
  MessageCircle,
  Activity,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { cn } from '../lib/utils'

const VIEWS = [
  { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
  { id: 'risk', label: 'Risk & Red Alerts', icon: AlertTriangle },
  { id: 'benchmark', label: 'ML Benchmark Lab', icon: BarChart3 },
  { id: 'fleet', label: 'Fleet & Hubs', icon: Building2 },
  { id: 'copilot', label: 'Seam AI Copilot', icon: MessageCircle },
]

export default function Sidebar({ activeView, onViewChange, connectionStatus, onReconnect }) {
  const [collapsed, setCollapsed] = useState(false)

  return (
    <aside
      className={cn(
        'hidden md:flex flex-col fixed left-0 top-16 bottom-0 z-30 transition-all duration-300',
        collapsed ? 'w-20' : 'w-64',
        'bg-[rgb(var(--card)/0.9)] backdrop-blur-xl border-r border-[rgb(var(--border)/0.6)]',
      )}
    >
      <div className="flex items-center justify-between h-12 px-4 border-b border-[rgb(var(--border)/0.4)]">
        {!collapsed && (
          <div className="flex items-center gap-2 text-xs font-semibold text-[rgb(var(--muted-foreground))] uppercase tracking-wider">
            <Activity className="w-3.5 h-3.5 text-accent-cyan" />
            <span>Command Views</span>
          </div>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="p-1.5 rounded-lg text-[rgb(var(--muted-foreground))] hover:text-accent-cyan hover:bg-[rgb(var(--secondary)/0.6)] transition-colors ml-auto"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
        {VIEWS.map((view) => {
          const Icon = view.icon
          const isActive = activeView === view.id
          return (
            <button
              key={view.id}
              onClick={() => onViewChange(view.id)}
              title={collapsed ? view.label : undefined}
              className={cn(
                'sidebar-link relative w-full overflow-hidden',
                collapsed && 'justify-center px-2',
                isActive && 'active',
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="seam-active-view-pill"
                  className="absolute inset-0 rounded-xl bg-accent-cyan/10"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <Icon className={cn('relative z-10 w-5 h-5 shrink-0', isActive ? 'text-accent-cyan' : '')} />
              {!collapsed && <span className="relative z-10 font-medium text-sm">{view.label}</span>}
            </button>
          )
        })}
      </nav>

      <div className="p-3 border-t border-[rgb(var(--border)/0.4)] space-y-2">
        <div
          className={cn(
            'flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[rgb(var(--secondary)/0.6)] border border-[rgb(var(--border)/0.5)]',
            collapsed && 'justify-center px-2',
          )}
        >
          <div
            className={cn(
              'w-2.5 h-2.5 rounded-full shrink-0',
              connectionStatus === 'connected'
                ? 'bg-emerald-500 animate-pulse'
                : connectionStatus === 'checking'
                  ? 'bg-amber-400 animate-pulse'
                  : 'bg-crimson-500',
            )}
          />
          {!collapsed && (
            <span className="text-xs font-medium truncate">
              {connectionStatus === 'connected'
                ? 'API Connected'
                : connectionStatus === 'checking'
                  ? 'Connecting…'
                  : 'API Offline'}
            </span>
          )}
        </div>
        {!collapsed && (
          <button
            onClick={onReconnect}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold text-accent-cyan hover:bg-accent-cyan/10 transition-colors"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', connectionStatus === 'checking' && 'animate-spin')} />
            <span>Check Backend</span>
          </button>
        )}
        {!collapsed && (
          <div className="flex items-center gap-2 rounded-xl border border-cyan-500/25 bg-cyan-500/5 px-3 py-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 via-indigo-500 to-emerald-500 shadow-md shadow-cyan-500/20">
              <span className="text-sm font-black text-white">S</span>
            </span>
            <span className="text-[9px] font-black uppercase leading-relaxed tracking-[0.12em] text-[rgb(var(--foreground))]">
              Seam Analytics • Executive Command
            </span>
          </div>
        )}
      </div>
    </aside>
  )
}
