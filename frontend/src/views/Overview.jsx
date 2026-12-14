import { useState, useEffect } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  CartesianGrid,
} from 'recharts'
import {
  Truck,
  AlertCircle,
  PackageCheck,
  Clock,
  Star,
  MapPin,
} from 'lucide-react'
import { motion } from 'framer-motion'
import { ENDPOINTS, api } from '../lib/api'
import { formatNumber, formatPercent, formatHours, delayBadgeClass } from '../lib/utils'
import { GlowCard } from '../components/GlowCard'
import { GlowRingGauge } from '../components/GlowRingGauge'
import { ShimmerLiquidBar } from '../components/ShimmerLiquidBar'
import { BlurredModal } from '../components/BlurredModal'
import { ChartCard3D } from '../components/ChartCard3D'
import { ExecutiveTooltip } from '../components/ExecutiveTooltip'
import { Bar3DHorizontal, Bar3DVertical, ChartGlowDefs, Pie3DRing } from '../components/Charts3D'
import { useTheme } from '../lib/useTheme'

export default function Overview() {
  const { theme } = useTheme()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [selectedHub, setSelectedHub] = useState(null)

  useEffect(() => {
    let active = true
    api
      .get(ENDPOINTS.analytics)
      .then((res) => {
        if (active) setData(res.data)
      })
      .catch((err) => {
        if (active) {
          setError(
            `Unable to reach Seam Analytics backend (/api/v1/analytics/summary): ${err?.message || 'Unknown network error'}`,
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-accent-cyan border-t-transparent animate-spin" />
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            Loading historical telemetry…
          </p>
        </div>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="glass-card border-crimson-500/30 text-crimson-400 text-sm font-medium">
        {error || 'No analytics data returned.'}
      </div>
    )
  }

  const hubs = data.hub_breakdown || []
  const reasons = data.delay_reason_breakdown || []
  const monthly = (data.monthly_trend || []).map((m) => ({
    ...m,
    delay_pct: Number((m.delay_rate * 100).toFixed(2)),
  }))
  const alertVehicles = (data.fleet_vehicles || []).filter((v) => v.alert === 1)
  const chartColors = theme === 'dark'
    ? { primary: '#38BDF8', secondary: '#818CF8', end: '#6366F1' }
    : { primary: '#0284C7', secondary: '#0EA5E9', end: '#4F46E5' }
  const hubChartData = hubs.map((hub) => ({
    hub: hub.hub.replace(' Hub', ''),
    delay_pct: Number((hub.delay_rate * 100).toFixed(2)),
    orders: hub.orders,
  }))
  const highestDelayHub = hubChartData.reduce(
    (highest, current) => (!highest || current.delay_pct > highest.delay_pct ? current : highest),
    null,
  )
  const fleetReadinessData = [
    { name: 'Active', value: data.active_vehicles || 0 },
    { name: 'Maintenance', value: data.maintenance_vehicles || 0 },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Executive Overview</h1>
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            {data.data_scope || 'Historical multi-hub logistics benchmark'}
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-accent-cyan/10 border border-accent-cyan/25 text-xs font-semibold text-accent-cyan">
          <PackageCheck className="w-4 h-4" />
          <span>Verified Baseline • {data.total_orders?.toLocaleString()} Orders</span>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <GlowCard
          glow="cyan"
          hoverInsight="Order volume anchors the full historical operating baseline."
          deepDiveTitle="Total Orders — Executive Deep-Dive"
          deepDiveMarkdown={`## Network order volume
> KPI: **${formatNumber(data.total_orders, { compact: false })} total orders** are represented in this verified baseline.

### Operating context
- Cancelled orders: **${formatNumber(data.cancelled_orders, { compact: false })}**
- The total is the denominator for network-level service and delay measures.

### Operational recommendation
Use this baseline to normalize hub-level rates before comparing absolute workload.`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))]">
            <span>Total Orders</span>
            <PackageCheck className="w-4 h-4 text-accent-cyan" />
          </div>
          <div className="text-2xl font-bold mt-2 text-accent-cyan">
            {data.total_orders?.toLocaleString()}
          </div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            {data.cancelled_orders} cancelled
          </div>
        </GlowCard>

        <GlowCard
          glow="emerald"
          hoverInsight="On-time share is the primary service-level outcome."
          deepDiveTitle="On-Time SLA — Executive Deep-Dive"
          deepDiveMarkdown={`## Service reliability
> KPI: **${formatPercent((data.on_time_rate || 0) * 100, 2)}** of orders met the on-time service measure.

### Delay exposure
- Delayed order share: **${formatPercent((data.delayed_rate || 0) * 100, 2)}**
- Compare hub delay rates to identify concentrated service gaps.

### Operational recommendation
Prioritize repeatable process changes at hubs with the highest order-weighted delay contribution.`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))]">
            <span>On-Time SLA</span>
            <Clock className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-emerald-500">
            {formatPercent((data.on_time_rate || 0) * 100, 2)}
          </div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            Delayed: {formatPercent((data.delayed_rate || 0) * 100, 2)}
          </div>
        </GlowCard>

        <GlowCard
          glow="indigo"
          hoverInsight="Transit time is best interpreted beside the median and SLA."
          deepDiveTitle="Average Transit — Executive Deep-Dive"
          deepDiveMarkdown={`## Delivery speed
> KPI: **${formatHours(data.avg_delivery_hours, 2)} average transit**, with a median of **${formatHours(data.median_delivery_hours, 2)}**.

### Interpretation
- A gap between mean and median can signal a long-tail of unusually slow deliveries.
- Transit time is a network aggregate; review hub-level variation before assigning causes.

### Operational recommendation
Investigate the highest-delay hubs and their dwell patterns before changing dispatch targets.`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))]">
            <span>Avg Transit</span>
            <Clock className="w-4 h-4 text-accent-indigo" />
          </div>
          <div className="text-2xl font-bold mt-2 text-accent-indigo">
            {formatHours(data.avg_delivery_hours, 2)}
          </div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            Median: {formatHours(data.median_delivery_hours, 2)}
          </div>
        </GlowCard>

        <GlowCard
          glow="amber"
          hoverInsight="Customer satisfaction provides a customer-facing check on operations."
          deepDiveTitle="Average CSAT — Executive Deep-Dive"
          deepDiveMarkdown={`## Customer experience
> KPI: **${data.avg_csat ? `${data.avg_csat} / 5.0` : 'Not available'}** average customer satisfaction.

### Related signal
- Average hub processing time: **${formatHours(data.avg_hub_processing_hours, 2)}**
- CSAT should be read alongside delivery reliability and processing time.

### Operational recommendation
Pair customer feedback trends with late-delivery cohorts to isolate experience drivers.`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))]">
            <span>Avg CSAT</span>
            <Star className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-amber-500">
            {data.avg_csat ? `${data.avg_csat} / 5.0` : '—'}
          </div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            Hub dwell: {formatHours(data.avg_hub_processing_hours, 2)}
          </div>
        </GlowCard>

        <GlowCard
          glow="crimson"
          hoverInsight="Active maintenance alerts represent near-term fleet availability risk."
          deepDiveTitle="Fleet Alerts — Executive Deep-Dive"
          deepDiveMarkdown={`## Fleet risk
> KPI: **${data.alert_vehicles ?? 0} alerts** across **${data.total_vehicles || 45} vehicles**.

### Availability context
- Active vehicles: **${data.active_vehicles ?? 0}**
- Vehicles in maintenance: **${data.maintenance_vehicles ?? 0}**

### Operational recommendation
Review each flagged asset's maintenance status and dispatch exposure before assigning additional loads.`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))]">
            <span>Fleet Alerts</span>
            <Truck className="w-4 h-4 text-crimson-500" />
          </div>
          <div className="text-2xl font-bold mt-2 text-crimson-500">
            {data.alert_vehicles} / {data.total_vehicles || 45}
          </div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            {data.active_vehicles} active • {data.maintenance_vehicles} maint.
          </div>
        </GlowCard>
      </div>

      {/* SLA Ring + Hub Delay Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <GlowCard
          glow="emerald"
          className="flex flex-col items-center justify-center"
          hoverInsight={`Network service level is ${formatPercent((data.on_time_rate || 0) * 100, 2)} on-time.`}
          deepDiveTitle="Network SLA — Executive Deep-Dive"
          deepDiveMarkdown={`## Network on-time performance
> KPI: **${formatPercent((data.on_time_rate || 0) * 100, 2)} on-time** across the historical network baseline.

### Hub-level context
${hubs.slice(0, 3).map((hub) => `- **${hub.hub}:** ${formatPercent((1 - hub.delay_rate) * 100, 2)} on-time`).join('\n')}

### Operational recommendation
Track service level alongside the hub delay-rate distribution to focus attention on outlier locations.`}
        >
          <GlowRingGauge
            value={(data.on_time_rate || 0) * 100}
            label="Network On-Time SLA"
            sublabel="2023–2024"
            color="emerald"
          />
          <div className="w-full mt-5 pt-4 border-t border-[rgb(var(--border)/0.4)] space-y-2.5">
            {hubs.slice(0, 3).map((h) => (
              <ShimmerLiquidBar
                key={h.hub}
                label={h.hub}
                value={h.delay_rate * 100}
                valueLabel={`${(h.delay_rate * 100).toFixed(2)}% delay`}
                color={h.delay_rate >= 0.215 ? 'crimson' : 'amber'}
              />
            ))}
          </div>
        </GlowCard>

        <ChartCard3D
          className="lg:col-span-2"
          title="Delay Rate by Hub (%)"
          insight={`${hubs.length} hubs shown; highest delay rate is ${formatPercent(Math.max(0, ...hubs.map((hub) => hub.delay_rate)) * 100, 2)}.`}
          deepDiveMarkdown={`## Hub delay comparison
> KPI: **${hubs.length ? formatPercent(Math.max(...hubs.map((hub) => hub.delay_rate)) * 100, 2) : '—'} highest observed hub delay rate**.

### What to review
${hubs.map((hub) => `- **${hub.hub}:** ${formatPercent(hub.delay_rate * 100, 2)} delay across ${formatNumber(hub.orders, { compact: false })} orders`).join('\n')}

### Operational recommendation
Prioritize hubs with both elevated delay rates and material order volume to maximize network impact.`}
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={hubChartData}
                margin={{ top: 10, right: 16, bottom: 20, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
                <XAxis dataKey="hub" tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} />
                <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} domain={[0, 26]} />
                <ExecutiveTooltip
                  chartData={hubChartData}
                  categoryKey="hub"
                  dataKey="delay_pct"
                  metricLabel="Delay rate"
                  valueSuffix="%"
                  describe={({ point, value }) => `${value}% delay across ${Number(point.orders || 0).toLocaleString('en-US')} orders. ${value >= 22 ? 'High-risk outlier.' : value >= 20.5 ? 'Above the watch threshold.' : 'Below the watch threshold.'}`}
                />
                <Bar dataKey="delay_pct" name="Delay %" shape={<Bar3DVertical theme={theme} />}>
                  {hubChartData.map((entry) => (
                    <Cell
                      key={entry.hub}
                      fill={entry.hub === highestDelayHub?.hub && entry.delay_pct >= 22 ? '#F43F5E' : chartColors.primary}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
            {hubs.map((h) => (
              <button
                key={h.hub}
                onClick={() => setSelectedHub(h)}
                title={`Open ${h.hub} telemetry deep-dive`}
                className="group relative overflow-hidden text-left px-3 py-2 rounded-xl bg-[rgb(var(--secondary)/0.5)] hover:bg-accent-cyan/10 border border-[rgb(var(--border)/0.5)] hover:border-accent-cyan/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold truncate">{h.hub.replace(' Hub', '')}</span>
                  <span className={delayBadgeClass(h.delay_rate)}>
                    {(h.delay_rate * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="text-[11px] text-[rgb(var(--muted-foreground))] mt-0.5">
                  {formatNumber(h.orders, { compact: false })} orders
                </div>
                <span className="pointer-events-none absolute inset-x-1 bottom-1 translate-y-full rounded-lg bg-slate-950 px-2 py-1 text-[10px] font-semibold text-white opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100">
                  {formatPercent(h.delay_rate * 100, 2)} delay • Deep-Dive ↗
                </span>
              </button>
            ))}
          </div>
        </ChartCard3D>
      </div>

      {/* Monthly Trend + Delay Reasons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCard3D
          title="Monthly Delay Rate Trend (24 Months)"
          insight={monthly.length ? `Latest month: ${monthly[monthly.length - 1].delay_pct}% delay.` : 'No monthly trend data available.'}
          deepDiveMarkdown={`## Monthly delay trend
> KPI: **${monthly.length ? `${monthly[monthly.length - 1].delay_pct}% delay in ${monthly[monthly.length - 1].month}` : 'No monthly trend data available'}**.

### Interpretation
- The chart follows the historical monthly delay rate from 2023-01 through 2024-12.
- Review sustained movement across several months rather than reacting to a single-period fluctuation.

### Operational recommendation
Compare trend inflections with operational changes and hub-level performance before adjusting targets.`}
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthly} margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                <defs>
                  <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={chartColors.primary} stopOpacity={0.38} />
                    <stop offset="55%" stopColor={chartColors.secondary} stopOpacity={0.2} />
                    <stop offset="100%" stopColor={chartColors.end} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <ChartGlowDefs id="overview-trend-glow" />
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }} />
                <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} domain={[15, 26]} />
                <ExecutiveTooltip
                  chartData={monthly}
                  categoryKey="month"
                  dataKey="delay_pct"
                  metricLabel="Delay rate"
                  valueSuffix="%"
                  describe={({ category, value }) => `${category} recorded a ${value}% delay rate; ${value >= 22 ? 'above the high-risk threshold.' : value >= 20.5 ? 'above the watch threshold.' : 'below the watch threshold.'}`}
                />
                <Area
                  type="monotone"
                  dataKey="delay_pct"
                  name="Delay %"
                  stroke={chartColors.primary}
                  strokeWidth={2}
                  fill="url(#trendGrad)"
                  filter="url(#overview-trend-glow)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard3D>

        <ChartCard3D
          title="Delay Reason Distribution (5,908 Delays)"
          insight={reasons.length ? `Most frequent reason: ${[...reasons].sort((a, b) => b.count - a.count)[0].reason}.` : 'No delay reason records available.'}
          deepDiveMarkdown={`## Delay reason profile
> KPI: **${reasons.length ? [...reasons].sort((a, b) => b.count - a.count)[0].reason : 'No dominant reason'}** is the most frequent recorded reason.

### Historical counts
${[...reasons].sort((a, b) => b.count - a.count).map((reason) => `- **${reason.reason}:** ${formatNumber(reason.count, { compact: false })} delays`).join('\n')}

### Operational recommendation
Validate controllability and address the highest-volume reason first, then monitor whether its share declines.`}
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={reasons}
                layout="vertical"
                margin={{ top: 4, right: 20, bottom: 4, left: 40 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.3)" />
                <XAxis type="number" tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} />
                <YAxis
                  type="category"
                  dataKey="reason"
                  width={130}
                  tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }}
                />
                <ExecutiveTooltip
                  chartData={reasons}
                  categoryKey="reason"
                  dataKey="count"
                  metricLabel="Delayed orders"
                  showShare
                  describe={({ category, value }) => `${value.toLocaleString('en-US')} delayed orders attributed to ${category}.`}
                />
                <Bar dataKey="count" name="Delayed Orders" shape={<Bar3DHorizontal theme={theme} />} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard3D>
      </div>

      {/* Fleet Maintenance & Alert Assets */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <ChartCard3D
          title="Fleet Readiness (45 Assets)"
          insight={`${data.active_vehicles ?? 0} active and ${data.maintenance_vehicles ?? 0} in maintenance.`}
          deepDiveMarkdown={`## Fleet availability
> KPI: **${data.active_vehicles ?? 0} active vehicles** and **${data.maintenance_vehicles ?? 0} in maintenance**.

### Operational recommendation
Confirm maintenance estimates and protect dispatch capacity by reserving replacement assets for critical routes.`}
        >
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={fleetReadinessData}
                  dataKey="value"
                  innerRadius={55}
                  outerRadius={78}
                  paddingAngle={4}
                  shape={<Pie3DRing />}
                >
                  <Cell fill="#10B981" />
                  <Cell fill="#F43F5E" />
                </Pie>
                <ExecutiveTooltip
                  chartData={fleetReadinessData}
                  categoryKey="name"
                  dataKey="value"
                  metricLabel="Vehicles"
                  showShare
                  describe={({ point, value }) => `${value.toLocaleString('en-US')} vehicles are ${point.name === 'Active' ? 'available for dispatch.' : 'currently in maintenance.'}`}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex gap-6 text-xs font-semibold">
            <span className="text-[#10B981]">● Active: {data.active_vehicles}</span>
            <span className="text-[#F43F5E]">● Maintenance: {data.maintenance_vehicles}</span>
          </div>
        </ChartCard3D>

        <GlowCard
          glow="crimson"
          className="lg:col-span-2"
          hoverInsight={`${alertVehicles.length} vehicles have an active maintenance alert.`}
          deepDiveTitle="Maintenance Alerts — Fleet Briefing"
          deepDiveMarkdown={`## Fleet maintenance exposure
> KPI: **${alertVehicles.length} vehicles** have an active maintenance alert.

### Asset roster
${alertVehicles.map((vehicle) => `- **${vehicle.vehicle_code} (${vehicle.vehicle_model}):** ${vehicle.vehicle_status}, ${vehicle.breakdown} recorded breakdowns, ${formatPercent(vehicle.delay_rate * 100, 2)} historical delay`).join('\n') || '- No active maintenance alerts in the current dataset.'}

### Operational recommendation
Validate maintenance status, breakdown history, and near-term dispatch commitments for each flagged vehicle.`}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-crimson-500" />
              <h2 className="font-semibold">Vehicles With Active Maintenance Alert</h2>
            </div>
            <span className="text-xs text-[rgb(var(--muted-foreground))]">
              {alertVehicles.length} flagged in Vehicles.csv
            </span>
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[rgb(var(--border)/0.5)] text-xs uppercase text-[rgb(var(--muted-foreground))]">
                  <th className="pb-2">Code</th>
                  <th className="pb-2">Model</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">Breakdowns</th>
                  <th className="pb-2 text-right">Hist. Delay %</th>
                </tr>
              </thead>
              <tbody>
                {alertVehicles.map((v) => (
                  <tr
                    key={v.vehicle_code}
                    className="border-b border-[rgb(var(--border)/0.3)] hover:bg-[rgb(var(--secondary)/0.4)]"
                  >
                    <td className="py-2 font-mono font-semibold">{v.vehicle_code}</td>
                    <td className="py-2">{v.vehicle_model}</td>
                    <td className="py-2">
                      <span className="badge-high">{v.vehicle_status}</span>
                    </td>
                    <td className="py-2 text-right font-mono">{v.breakdown}</td>
                    <td className="py-2 text-right font-mono">
                      {(v.delay_rate * 100).toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlowCard>
      </div>

      {/* Hub Deep-Dive Modal */}
      <BlurredModal
        isOpen={Boolean(selectedHub)}
        onClose={() => setSelectedHub(null)}
        title={selectedHub ? `${selectedHub.hub} — Deep-Dive Telemetry` : ''}
        markdown={selectedHub ? `## ${selectedHub.hub} performance
> KPI: **${formatPercent(selectedHub.delay_rate * 100, 2)} delay** across **${formatNumber(selectedHub.orders, { compact: false })} orders**.

### Operating metrics
- Delayed orders: **${formatNumber(selectedHub.delayed_orders, { compact: false })}**
- Average delivery: **${formatHours(selectedHub.avg_delivery_hours, 2)}**
- Average hub processing: **${formatHours(selectedHub.avg_hub_processing_hours, 2)}**
- Customer satisfaction: **${selectedHub.avg_csat} / 5.0**
- Configured capacity: **${selectedHub.hub_capacity}**

### Operational recommendation
Compare delay rate and processing time with hub capacity to select an operational follow-up.` : ''}
      >
        {selectedHub && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm text-[rgb(var(--muted-foreground))]">
              <MapPin className="w-4 h-4 text-accent-cyan" />
              <span>Hub ID #{selectedHub.hub_id} • Configured Capacity: {selectedHub.hub_capacity}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Total Orders</div>
                <div className="text-lg font-bold">{selectedHub.orders.toLocaleString()}</div>
              </div>
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Delayed Orders</div>
                <div className="text-lg font-bold text-crimson-500">
                  {selectedHub.delayed_orders.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Delay Rate</div>
                <div className="text-lg font-bold">
                  {(selectedHub.delay_rate * 100).toFixed(2)}%
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Avg Delivery</div>
                <div className="text-lg font-bold">{selectedHub.avg_delivery_hours} hrs</div>
              </div>
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Avg Hub Processing</div>
                <div className="text-lg font-bold">{selectedHub.avg_hub_processing_hours} hrs</div>
              </div>
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Avg CSAT</div>
                <div className="text-lg font-bold">{selectedHub.avg_csat} / 5.0</div>
              </div>
            </div>
          </div>
        )}
      </BlurredModal>
    </motion.div>
  )
}
