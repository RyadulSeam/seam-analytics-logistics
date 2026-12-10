export function formatNumber(num, opts = {}) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '—'
  const val = Number(num)
  const { decimals = 0, compact = true } = opts
  if (compact && Math.abs(val) >= 1000) {
    return new Intl.NumberFormat('en-US', {
      notation: 'compact',
      compactDisplay: 'short',
      maximumFractionDigits: decimals || 1,
    }).format(val)
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val)
}

export function formatPercent(num, decimals = 1) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '—'
  return `${Number(num).toFixed(decimals)}%`
}

export function formatHours(num, decimals = 1) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '—'
  return `${Number(num).toFixed(decimals)} hrs`
}

export function riskColor(level) {
  switch ((level || '').toUpperCase()) {
    case 'LOW':
      return 'text-emerald-500 bg-emerald-500/10 border border-emerald-500/25'
    case 'MEDIUM':
      return 'text-amber-500 bg-amber-500/10 border border-amber-500/25'
    case 'HIGH':
      return 'text-crimson-500 bg-crimson-500/10 border border-crimson-500/25'
    default:
      return 'text-slate-400 bg-slate-700/20 border border-slate-700/50'
  }
}

export function delayBadgeClass(rate) {
  if (rate >= 0.22) return 'badge-high'
  if (rate >= 0.205) return 'badge-medium'
  return 'badge-low'
}

export function cn(...classes) {
  return classes.filter(Boolean).join(' ')
}
