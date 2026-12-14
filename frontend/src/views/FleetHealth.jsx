import { useState, useEffect } from 'react'
import { Truck, MapPin, Users, AlertTriangle } from 'lucide-react'
import { motion } from 'framer-motion'
import { GlowCard } from '../components/GlowCard'
import { GlowRingGauge } from '../components/GlowRingGauge'
import { ENDPOINTS, api } from '../lib/api'
import { formatPercent, formatHours, delayBadgeClass } from '../lib/utils'

export default function FleetHealth() {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    let active = true
    api
      .get(ENDPOINTS.analytics)
      .then((res) => {
        if (active) setSummary(res.data)
      })
      .catch(() => {
        if (active) setSummary(null)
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
        <div className="w-10 h-10 rounded-full border-4 border-accent-cyan border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!summary) {
    return (
      <div className="glass-card text-crimson-500 text-sm font-medium">
        Failed to load fleet and hub telemetry from backend.
      </div>
    )
  }

  const totalVehicles = summary.total_vehicles || 45
  const activePct = (summary.active_vehicles / totalVehicles) * 100
  const alertPct = (summary.alert_vehicles / totalVehicles) * 100
  const hubs = summary.hub_breakdown || []
  const models = summary.vehicle_summary || []
  const allVehicles = summary.fleet_vehicles || []
  const filteredVehicles = allVehicles.filter((v) => {
    if (filter === 'alert') return v.alert === 1
    if (filter === 'active') return v.vehicle_status === 'Active'
    if (filter === 'maintenance') return v.vehicle_status === 'Maintenance'
    return true
  })
  const drivers = summary.driver_summary || {}

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Fleet &amp; Hub Operations</h1>
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            Verified asset status across {summary.total_hubs} hubs, {totalVehicles} vehicles, and {summary.total_drivers} drivers
          </p>
        </div>
      </div>

      {/* Gauges Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlowCard
          glow="emerald"
          hoverInsight={`${formatPercent(activePct, 1)} of the fleet is active.`}
          deepDiveTitle="Fleet Active Share — Deep-Dive"
          deepDiveMarkdown={`## Fleet availability
> KPI: **${summary.active_vehicles} of ${totalVehicles} vehicles active** (${formatPercent(activePct, 1)}).

### Operational recommendation
Protect available dispatch capacity by reviewing active assets against upcoming route demand.`}
          className="flex min-h-[220px] flex-col items-center justify-center"
        >
          <GlowRingGauge size={120} value={activePct} label="Fleet Active Share" sublabel={`${summary.active_vehicles}/${totalVehicles}`} color="emerald" />
        </GlowCard>
        <GlowCard
          glow="cyan"
          hoverInsight={`Network on-time performance is ${formatPercent((summary.on_time_rate || 0) * 100, 2)}.`}
          deepDiveTitle="Network On-Time SLA — Deep-Dive"
          deepDiveMarkdown={`## Network service level
> KPI: **${formatPercent((summary.on_time_rate || 0) * 100, 2)} on-time**.

### Operational recommendation
Compare hub-level delay rates and order volumes to prioritize service recovery.`}
          className="flex min-h-[220px] flex-col items-center justify-center"
        >
          <GlowRingGauge size={120} value={(summary.on_time_rate || 0) * 100} label="Network On-Time SLA" sublabel="27,979 orders" color="cyan" />
        </GlowCard>
        <GlowCard
          glow="crimson"
          hoverInsight={`${summary.alert_vehicles} vehicles are flagged for maintenance.`}
          deepDiveTitle="Maintenance Alerts — Deep-Dive"
          deepDiveMarkdown={`## Fleet maintenance exposure
> KPI: **${summary.alert_vehicles} vehicles** flagged across **${totalVehicles} total vehicles** (${formatPercent(alertPct, 1)}).

### Operational recommendation
Validate maintenance status and dispatch assignments for each flagged vehicle.`}
          className="flex min-h-[220px] flex-col items-center justify-center"
        >
          <GlowRingGauge size={120} value={alertPct} label="Maintenance Alerts" sublabel={`${summary.alert_vehicles} units`} color="crimson" />
        </GlowCard>
      </div>

      {/* Hub Cards */}
      <div>
        <h2 className="font-semibold mb-3 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-accent-cyan" />
          <span>Regional Texas Hubs ({hubs.length})</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {hubs.map((hub) => (
            <GlowCard
              key={hub.hub}
              glow={hub.delay_rate >= 0.215 ? 'crimson' : 'cyan'}
              hoverInsight={`${formatPercent(hub.delay_rate * 100, 2)} delay across ${hub.orders.toLocaleString()} orders.`}
              deepDiveTitle={`${hub.hub} — Hub Operations Briefing`}
              deepDiveMarkdown={`## ${hub.hub} operating profile
> KPI: **${formatPercent(hub.delay_rate * 100, 2)} delay** across **${hub.orders.toLocaleString()} orders**.

### Capacity and service
- Configured capacity: **${hub.hub_capacity}**
- Average delivery: **${formatHours(hub.avg_delivery_hours, 2)}**
- Customer satisfaction: **${hub.avg_csat}/5.0**
- Delayed orders: **${hub.delayed_orders?.toLocaleString?.() ?? 'Not available'}**

### Operational recommendation
Review processing constraints and order volume together when prioritizing hub-level improvements.`}
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold">{hub.hub}</h3>
                <span className={delayBadgeClass(hub.delay_rate)}>
                  {formatPercent(hub.delay_rate * 100, 2)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-[rgb(var(--muted-foreground))]">
                <div>Capacity: <strong className="text-[rgb(var(--foreground))]">{hub.hub_capacity}</strong></div>
                <div>Orders: <strong className="text-[rgb(var(--foreground))]">{hub.orders.toLocaleString()}</strong></div>
                <div>Transit: <strong className="text-[rgb(var(--foreground))]">{formatHours(hub.avg_delivery_hours, 1)}</strong></div>
                <div>CSAT: <strong className="text-[rgb(var(--foreground))]">{hub.avg_csat}/5.0</strong></div>
              </div>
            </GlowCard>
          ))}
        </div>
      </div>

      {/* Vehicle Models Summary */}
      <div className="glass-card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold flex items-center gap-2">
            <Truck className="w-4 h-4 text-accent-indigo" />
            <span>Fleet Models ({models.length})</span>
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {models.map((m) => (
            <GlowCard
              key={m.model}
              glow="indigo"
              hoverInsight={`${m.active} active of ${m.total} total units.`}
              deepDiveTitle={`${m.model} — Fleet Model Briefing`}
              deepDiveMarkdown={`## ${m.model} fleet profile
> KPI: **${m.total} units**, including **${m.active} active** and **${m.maintenance} in maintenance**.

### Reliability indicators
- Average breakdowns: **${m.avg_breakdowns}**
- Active share: **${formatPercent(m.total ? (m.active / m.total) * 100 : 0, 1)}**

### Operational recommendation
Use breakdown history and current maintenance status to plan replacement capacity.`}
              className="p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{m.model}</span>
                <span className="text-xs font-mono text-accent-cyan">{m.total} units</span>
              </div>
              <div className="mt-2 text-xs text-[rgb(var(--muted-foreground))] flex justify-between">
                <span>Active: {m.active} / Maint: {m.maintenance}</span>
                <span>Avg Brk: {m.avg_breakdowns}</span>
              </div>
            </GlowCard>
          ))}
        </div>
      </div>

      {/* Filterable Fleet Table */}
      <GlowCard
        glow="amber"
        hoverInsight={`${filteredVehicles.length} vehicles currently match the ${filter} roster filter.`}
        deepDiveTitle="Fleet Roster — Operations Briefing"
        deepDiveMarkdown={`## Fleet roster snapshot
> KPI: **${filteredVehicles.length} vehicles** currently match the **${filter}** filter.

### Current fleet composition
- Active units: **${allVehicles.filter((vehicle) => vehicle.vehicle_status === 'Active').length}**
- Maintenance units: **${allVehicles.filter((vehicle) => vehicle.vehicle_status === 'Maintenance').length}**
- Alert units: **${allVehicles.filter((vehicle) => vehicle.alert === 1).length}**

### Operational recommendation
Check flagged assets and maintenance status before assigning vehicles to time-critical routes.`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2 className="font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <span>Fleet Roster ({filteredVehicles.length} vehicles)</span>
          </h2>
          <div className="flex gap-1.5 flex-wrap">
            {[
              { id: 'all', label: 'All' },
              { id: 'alert', label: 'Alerts Only' },
              { id: 'active', label: 'Active' },
              { id: 'maintenance', label: 'Maintenance' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  filter === tab.id
                    ? 'bg-accent-cyan/15 border-accent-cyan text-accent-cyan'
                    : 'border-[rgb(var(--border)/0.5)] text-[rgb(var(--muted-foreground))]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--border)/0.5)] text-xs uppercase text-[rgb(var(--muted-foreground))]">
                <th className="pb-2">Code</th>
                <th className="pb-2">Model</th>
                <th className="pb-2">Status</th>
                <th className="pb-2 text-right">Breakdowns</th>
                <th className="pb-2 text-right">Orders</th>
                <th className="pb-2 text-right">Delay %</th>
              </tr>
            </thead>
            <tbody>
              {filteredVehicles.map((v) => (
                <tr key={v.vehicle_code} className="border-b border-[rgb(var(--border)/0.3)]">
                  <td className="py-2 font-mono font-semibold">{v.vehicle_code}</td>
                  <td className="py-2">{v.vehicle_model}</td>
                  <td className="py-2">
                    <span className={v.vehicle_status === 'Active' ? 'badge-low' : 'badge-high'}>
                      {v.vehicle_status}
                    </span>
                  </td>
                  <td className="py-2 text-right font-mono">{v.breakdown}</td>
                  <td className="py-2 text-right font-mono">{v.orders}</td>
                  <td className="py-2 text-right font-mono">{(v.delay_rate * 100).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlowCard>

      {/* Driver Leaders */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <GlowCard
          glow="emerald"
          hoverInsight="Drivers with the lowest historical delay rates in the current dataset."
          deepDiveTitle="Lowest Delay Rate Drivers"
          deepDiveMarkdown={`## Lower-delay driver cohort
> KPI: **${(drivers.top_performers || []).length} drivers** are shown as the lowest-delay performers.

### Operational recommendation
Review route, shift, and experience context before attributing performance differences to individual drivers.`}
        >
          <h2 className="font-semibold mb-3 flex items-center gap-2 text-emerald-500">
            <Users className="w-4 h-4" /> Lowest Delay Rate Drivers
          </h2>
          <div className="space-y-2 text-xs">
            {(drivers.top_performers || []).map((d) => (
              <div key={d.driver_id} className="flex justify-between p-2.5 rounded-xl bg-[rgb(var(--secondary)/0.5)]">
                <span>#{d.driver_id} {d.driver_name} ({d.employment_type})</span>
                <span className="font-mono font-bold text-emerald-500">{(d.delay_rate * 100).toFixed(2)}%</span>
              </div>
            ))}
          </div>
        </GlowCard>
        <GlowCard
          glow="crimson"
          hoverInsight="Drivers with the highest historical delay rates in the current dataset."
          deepDiveTitle="Highest Delay Rate Drivers"
          deepDiveMarkdown={`## Higher-delay driver cohort
> KPI: **${(drivers.bottom_performers || []).length} drivers** are shown as the highest-delay performers.

### Operational recommendation
Check route difficulty, shift conditions, and sample sizes before planning coaching or workload changes.`}
        >
          <h2 className="font-semibold mb-3 flex items-center gap-2 text-crimson-500">
            <Users className="w-4 h-4" /> Highest Delay Rate Drivers
          </h2>
          <div className="space-y-2 text-xs">
            {(drivers.bottom_performers || []).map((d) => (
              <div key={d.driver_id} className="flex justify-between p-2.5 rounded-xl bg-[rgb(var(--secondary)/0.5)]">
                <span>#{d.driver_id} {d.driver_name} ({d.employment_type})</span>
                <span className="font-mono font-bold text-crimson-500">{(d.delay_rate * 100).toFixed(2)}%</span>
              </div>
            ))}
          </div>
        </GlowCard>
      </div>
    </motion.div>
  )
}
