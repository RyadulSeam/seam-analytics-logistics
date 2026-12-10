import { TrendingUp, TrendingDown } from 'lucide-react'
import { cn } from '../lib/utils'

export default function MetricCard({
  title,
  value,
  change,
  changeType = 'neutral',
  icon,
  subtitle,
}) {
  const Icon = icon || TrendingUp
  const changeClass =
    changeType === 'positive'
      ? 'text-emerald-400'
      : changeType === 'negative'
        ? 'text-crimson-400'
        : 'text-[rgb(var(--muted-foreground))]'

  const ChangeIcon = changeType === 'negative' ? TrendingDown : TrendingUp

  return (
    <div className="glass-card">
      <div className="flex justify-between items-start mb-3">
        <div className="w-8 h-8 rounded-lg bg-[rgb(var(--secondary))] flex items-center justify-center text-accent-cyan">
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <p className="text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))]">
        {title}
      </p>
      <div className="flex items-baseline gap-1.5 mt-1">
        <span className="text-2xl font-bold tracking-tight text-[rgb(var(--foreground))]">
          {value}
        </span>
        {subtitle && (
          <span className="text-xs text-[rgb(var(--muted-foreground))]">{subtitle}</span>
        )}
      </div>
      {change !== undefined && (
        <div className={cn('text-xs font-semibold mt-1.5 flex items-center gap-1', changeClass)}>
          <ChangeIcon className="w-3 h-3" />
          <span>{change}</span>
        </div>
      )}
    </div>
  )
}
