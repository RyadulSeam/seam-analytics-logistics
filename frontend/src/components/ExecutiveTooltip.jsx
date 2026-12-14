import { Tooltip } from 'recharts'
import { useTheme } from '../lib/useTheme'

function formatValue(value, suffix = '') {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) return `${value ?? '—'}${suffix}`
  return `${numericValue.toLocaleString('en-US', { maximumFractionDigits: 2 })}${suffix}`
}

function getDefaultInsight(point, value, data, dataKey) {
  if (point.delay_pct !== undefined || point.delay_rate !== undefined) {
    const delayPercent = point.delay_pct ?? Number(point.delay_rate) * 100
    if (delayPercent >= 22) return 'High delay outlier — review this hub’s operating constraints.'
    if (delayPercent >= 20.5) return 'Delay is above the network watch threshold.'
    return 'Delay is below the network watch threshold.'
  }

  if (point.model && dataKey.includes('roc_auc')) {
    return value >= 0.5
      ? 'Above the 0.50 random-ranking reference.'
      : 'Below the 0.50 random-ranking reference.'
  }

  if (point.model && dataKey.includes('rmse')) {
    const lowest = Math.min(...data.map((item) => Number(item[dataKey])).filter(Number.isFinite))
    return value === lowest ? 'Lowest cross-validation error in this comparison.' : 'Compare with the lowest-error model.'
  }

  if (point.count !== undefined) return 'Historical delay count for this reason.'
  if (point.name === 'Maintenance') return 'Vehicles currently marked for maintenance.'
  if (point.name === 'Active') return 'Vehicles currently available for dispatch.'

  const highest = Math.max(...data.map((item) => Number(item[dataKey])).filter(Number.isFinite))
  return value === highest ? 'Highest value among the displayed items.' : 'Value shown for this data point.'
}

function TooltipPanel({
  active,
  payload,
  label,
  chartData,
  categoryKey,
  dataKey,
  metricLabel,
  valueSuffix,
  showShare,
  describe,
}) {
  if (!active || !payload?.length) return null

  const point = payload[0].payload || {}
  const category = point[categoryKey] ?? point.name ?? label ?? payload[0].name ?? 'Data point'

  return (
    <div className="min-w-44 rounded-xl border border-slate-200/90 bg-white/95 px-3.5 py-3 text-slate-900 shadow-xl shadow-black/20 backdrop-blur-md dark:border-sky-400/25 dark:bg-[#10192E]/90 dark:text-slate-100 dark:shadow-2xl">
      <p className="mb-2 border-b border-current/10 pb-2 text-sm font-bold">{category}</p>
      {payload.map((entry, index) => {
        const value = Number(entry.value)
        const total = showShare
          ? chartData.reduce((sum, item) => sum + (Number(item[dataKey]) || 0), 0)
          : 0
        const share = total > 0 ? `${((value / total) * 100).toFixed(1)}% of ${total.toLocaleString('en-US')}` : null
        const takeaway = describe
          ? describe({ point, value, category, data: chartData, label })
          : getDefaultInsight(point, value, chartData, dataKey)

        return (
          <div key={`${entry.dataKey}-${index}`} className={index ? 'mt-2 border-t border-current/10 pt-2' : ''}>
            <div className="flex items-start justify-between gap-4 text-xs">
              <span className="font-medium opacity-80">{metricLabel || entry.name || entry.dataKey}</span>
              <span className="text-right font-mono font-bold">{formatValue(entry.value, valueSuffix)}</span>
            </div>
            {share && <p className="mt-1 text-[11px] font-semibold text-teal-700 dark:text-sky-200">{share}</p>}
            {!share && point.orders !== undefined && (
              <p className="mt-1 text-[11px] font-semibold opacity-80">{Number(point.orders).toLocaleString('en-US')} orders</p>
            )}
            <p className="mt-1.5 text-[11px] leading-snug opacity-80">{takeaway}</p>
          </div>
        )
      })}
    </div>
  )
}

export function ExecutiveTooltip({
  chartData = [],
  categoryKey,
  dataKey = 'value',
  metricLabel,
  valueSuffix = '',
  showShare = false,
  describe,
}) {
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  return (
    <Tooltip
      cursor={{ fill: isDark ? 'rgba(56,189,248,0.07)' : 'rgba(2,132,199,0.06)' }}
      content={
        <TooltipPanel
          chartData={chartData}
          categoryKey={categoryKey}
          dataKey={dataKey}
          metricLabel={metricLabel}
          valueSuffix={valueSuffix}
          showShare={showShare}
          describe={describe}
        />
      }
    />
  )
}
