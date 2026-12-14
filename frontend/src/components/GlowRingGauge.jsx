import { useId } from 'react'
import { motion } from 'framer-motion'
import { cn } from '../lib/utils'
import { useTheme } from '../lib/useTheme'

export function GlowRingGauge({
  value = 0,
  label = 'SLA',
  sublabel = '',
  size = 148,
  color = 'emerald',
  className = '',
}) {
  const gradId = useId()
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const colorConfigs = {
    emerald: { start: '#10B981', end: '#059669', glow: '#10B981' },
    cyan: isDark
      ? { start: '#38BDF8', end: '#6366F1', glow: '#38BDF8' }
      : { start: '#0EA5E9', end: '#4F46E5', glow: '#0EA5E9' },
    indigo: { start: '#818CF8', end: '#6366F1', glow: '#6366F1' },
    crimson: { start: '#F43F5E', end: '#E11D48', glow: '#F43F5E' },
    amber: { start: '#fbbf24', end: '#f59e0b', glow: '#f59e0b' },
  }

  const config = colorConfigs[color] || colorConfigs.emerald
  const clamped = Math.max(0, Math.min(100, Number(value) || 0))
  const svgRadius = 40
  const circumference = 2 * Math.PI * svgRadius
  const offset = circumference - (clamped / 100) * circumference

  return (
    <motion.div
      whileHover={{ scale: 1.02 }}
      transition={{ type: 'spring', stiffness: 360, damping: 20 }}
      className={cn('flex flex-col items-center justify-center', className)}
    >
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <div
          className="absolute inset-3 rounded-full blur-2xl opacity-30 pointer-events-none"
          style={{ background: `radial-gradient(circle, ${config.glow}, transparent 70%)` }}
        />
        <svg width={size} height={size} viewBox="0 0 100 100" className="relative z-10 -rotate-90">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={config.start} />
              <stop offset="100%" stopColor={config.end} />
            </linearGradient>
          </defs>
          <circle
            cx={50}
            cy={50}
            r={svgRadius}
            stroke="rgb(var(--border) / 0.35)"
            strokeWidth="10"
            fill="none"
          />
          <circle
            cx={50}
            cy={50}
            r={svgRadius}
            stroke={`url(#${gradId})`}
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center z-20 pointer-events-none">
          <span className="text-2xl font-bold tracking-tight text-[rgb(var(--foreground))]">
            {clamped.toFixed(1)}%
          </span>
          {sublabel && (
            <span className="text-[10px] font-medium text-[rgb(var(--muted-foreground))]">
              {sublabel}
            </span>
          )}
        </div>
      </div>
      <div className="mt-2 text-center">
        <div className="text-xs font-semibold text-[rgb(var(--muted-foreground))] uppercase tracking-wider">
          {label}
        </div>
      </div>
    </motion.div>
  )
}
