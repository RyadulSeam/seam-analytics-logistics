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
  Tooltip,
  CartesianGrid,
} from 'recharts'
import {
  ShieldAlert,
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

const HUB_COLORS = ['#dc2626', '#f59e0b', '#8b5cf6', '#06b6d4', '#3b82f6', '#10b981']

export default function Overview() {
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
        <GlowCard glow="cyan">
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

        <GlowCard glow="emerald">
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

        <GlowCard glow="indigo">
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

        <GlowCard glow="amber">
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

        <GlowCard glow="crimson">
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
        <GlowCard glow="emerald" className="flex flex-col items-center justify-center">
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

        <div className="glass-card lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-accent-cyan" />
              <h2 className="font-semibold">Delay Rate by Hub (%)</h2>
            </div>
            <span className="text-xs text-[rgb(var(--muted-foreground))]">
              Tap a hub below for deep-dive
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={hubs.map((h) => ({
                  hub: h.hub.replace(' Hub', ''),
                  delay_pct: Number((h.delay_rate * 100).toFixed(2)),
                  orders: h.orders,
                }))}
                margin={{ top: 10, right: 16, bottom: 20, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
                <XAxis dataKey="hub" tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} />
                <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} domain={[0, 26]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgb(var(--card))',
                    borderColor: 'rgb(var(--border))',
                    borderRadius: '0.75rem',
                    color: 'rgb(var(--foreground))',
                  }}
                />
                <Bar dataKey="delay_pct" name="Delay %" radius={[6, 6, 0, 0]}>
                  {hubs.map((entry, idx) => (
                    <Cell key={entry.hub} fill={HUB_COLORS[idx % HUB_COLORS.length]} />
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
                className="text-left px-3 py-2 rounded-xl bg-[rgb(var(--secondary)/0.5)] hover:bg-accent-cyan/10 border border-[rgb(var(--border)/0.5)] hover:border-accent-cyan/40 transition-colors"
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
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Monthly Trend + Delay Reasons */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold">Monthly Delay Rate Trend (24 Months)</h2>
            <span className="text-xs text-[rgb(var(--muted-foreground))]">2023-01 to 2024-12</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthly} margin={{ top: 10, right: 16, bottom: 10, left: 0 }}>
                <defs>
                  <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }} />
                <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} domain={[15, 26]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgb(var(--card))',
                    borderColor: 'rgb(var(--border))',
                    borderRadius: '0.75rem',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="delay_pct"
                  name="Delay %"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  fill="url(#trendGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold">Delay Reason Distribution (5,908 Delays)</h2>
            <span className="text-xs text-[rgb(var(--muted-foreground))]">Historical counts</span>
          </div>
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
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgb(var(--card))',
                    borderColor: 'rgb(var(--border))',
                    borderRadius: '0.75rem',
                  }}
                />
                <Bar dataKey="count" name="Delayed Orders" fill="#8b5cf6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Fleet Maintenance & Alert Assets */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="glass-card flex flex-col items-center justify-center">
          <h2 className="font-semibold mb-2 self-start">Fleet Readiness (45 Assets)</h2>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={[
                    { name: 'Active', value: data.active_vehicles || 0 },
                    { name: 'Maintenance', value: data.maintenance_vehicles || 0 },
                  ]}
                  dataKey="value"
                  innerRadius={55}
                  outerRadius={78}
                  paddingAngle={4}
                >
                  <Cell fill="#10b981" />
                  <Cell fill="#dc2626" />
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgb(var(--card))',
                    borderColor: 'rgb(var(--border))',
                    borderRadius: '0.75rem',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex gap-6 text-xs font-semibold">
            <span className="text-emerald-500">● Active: {data.active_vehicles}</span>
            <span className="text-crimson-500">● Maintenance: {data.maintenance_vehicles}</span>
          </div>
        </div>

        <GlowCard glow="crimson" className="lg:col-span-2">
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
