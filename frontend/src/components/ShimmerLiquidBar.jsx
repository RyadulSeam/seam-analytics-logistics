import { motion } from 'framer-motion'
import { cn } from '../lib/utils'

export function ShimmerLiquidBar({
  value = 0,
  label,
  valueLabel,
  color = 'cyan',
  showLabel = true,
  className = '',
}) {
  const colorConfigs = {
    cyan: 'from-cyan-400 to-cyan-600',
    indigo: 'from-violet-400 to-indigo-600',
    emerald: 'from-emerald-400 to-emerald-600',
    crimson: 'from-red-400 to-red-600',
    amber: 'from-amber-400 to-amber-600',
  }

  const grad = colorConfigs[color] || colorConfigs.cyan
  const clamped = Math.min(Math.max(Number(value) || 0, 0), 100)

  return (
    <div className={cn('w-full', className)}>
      {showLabel && (
        <div className="flex min-w-0 items-center justify-between gap-3 mb-1.5 text-xs font-medium text-[rgb(var(--muted-foreground))]">
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span className="shrink-0 font-mono font-semibold text-[rgb(var(--foreground))]">
            {valueLabel || `${clamped.toFixed(1)}%`}
          </span>
        </div>
      )}
      <div className="relative h-2.5 w-full rounded-full overflow-hidden border border-[rgb(var(--border)/0.5)] bg-[rgb(var(--secondary)/0.7)]">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${clamped}%` }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className={cn('h-full relative rounded-full bg-gradient-to-r', grad)}
        >
          <motion.div
            animate={{ x: ['-120%', '160%'] }}
            transition={{ repeat: Infinity, duration: 2.4, ease: 'linear' }}
            className="absolute inset-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent"
          />
        </motion.div>
      </div>
    </div>
  )
}
