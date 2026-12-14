import { useState, useEffect } from 'react'
import { AlertTriangle, Play, RefreshCw, BellRing, Info, CheckCircle2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { GlowCard } from '../components/GlowCard'
import { GlowRingGauge } from '../components/GlowRingGauge'
import { ENDPOINTS, api } from '../lib/api'
import { riskColor, formatHours } from '../lib/utils'

export default function RiskSimulator() {
  const [meta, setMeta] = useState(null)
  const [loadingMeta, setLoadingMeta] = useState(true)

  const [hubName, setHubName] = useState('Dallas Main Hub')
  const [vehicleCode, setVehicleCode] = useState('FT-001')
  const [vehicleType, setVehicleType] = useState('Van')
  const [driverId, setDriverId] = useState('1')
  const [hubProcHours, setHubProcHours] = useState(2.0)
  const [orderMonth, setOrderMonth] = useState(11)
  const [orderDayOfWeek, setOrderDayOfWeek] = useState(2)

  const [predicting, setPredicting] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [alertStatus, setAlertStatus] = useState(null)

  useEffect(() => {
    let active = true
    api
      .get(ENDPOINTS.metadata)
      .then((res) => {
        if (!active) return
        setMeta(res.data)
        const firstHub = res.data.hub_details?.[0]?.hub_name
        const firstVeh = res.data.vehicle_details?.[0]?.vehicle_code
        const firstType = res.data.vehicle_types?.[0]
        const firstDrv = res.data.driver_details?.[0]?.driver_id
        if (firstHub) setHubName(firstHub)
        if (firstVeh) setVehicleCode(firstVeh)
        if (firstType) setVehicleType(firstType)
        if (firstDrv) setDriverId(firstDrv)
      })
      .catch(() => {
        if (active) setError('Unable to load master asset metadata from backend.')
      })
      .finally(() => {
        if (active) setLoadingMeta(false)
      })
    return () => {
      active = false
    }
  }, [])

  const selectedVehicle = (meta?.vehicle_details || []).find((v) => v.vehicle_code === vehicleCode)
  const selectedDriver = (meta?.driver_details || []).find((d) => d.driver_id === driverId)

  const computeDaysSince = (isoDate) => {
    if (!isoDate) return 365
    const diff = (new Date('2024-12-31').getTime() - new Date(isoDate).getTime()) / 86400000
    return Math.max(0, Math.round(diff))
  }

  const runPrediction = async () => {
    setPredicting(true)
    setError(null)
    try {
      const payload = {
        hub_name: hubName,
        vehicle_type: vehicleType,
        vehicle_model: selectedVehicle?.vehicle_model || 'Mercedes Sprinter',
        vehicle_status: selectedVehicle?.vehicle_status || 'Active',
        breakdown_maintenance_count: selectedVehicle?.breakdown_maintenance_count ?? 5,
        alert: selectedVehicle?.alert ?? 0,
        driver_id: String(driverId),
        employment_type: selectedDriver?.employment_type || 'Full-time',
        experience_years: selectedDriver?.experience_years ?? 5,
        performance_rating: selectedDriver?.performance_rating ?? 4,
        hub_processing_time_hours: Number(hubProcHours),
        order_month: Number(orderMonth),
        order_dayofweek: Number(orderDayOfWeek),
        is_weekend: Number(orderDayOfWeek) >= 5 ? 1 : 0,
        vehicle_age_days: computeDaysSince(selectedVehicle?.purchase_date),
        driver_tenure_days: computeDaysSince(selectedDriver?.hire_date),
      }
      const res = await api.post(ENDPOINTS.predict, payload)
      setResult(res.data)
    } catch {
      setError('Prediction request failed. Verify FastAPI backend is reachable.')
    } finally {
      setPredicting(false)
    }
  }

  const sendTestAlert = async () => {
    setAlertStatus('sending')
    try {
      const res = await api.post(ENDPOINTS.alertTest, {
        title: 'Manual Red Alert Verification',
        payload_dict: {
          order_info: {
            hub: hubName,
            vehicle: `${vehicleCode} (${selectedVehicle?.vehicle_model || vehicleType})`,
            driver: selectedDriver ? `${selectedDriver.driver_name} (#${driverId})` : driverId,
            delay_prob: result?.delay_probability ?? 'N/A',
            pred_hours: result?.predicted_delivery_hours ?? 'N/A',
            risk_level: result?.risk_level ?? 'HIGH',
          },
        },
      })
      const tg = res.data?.telegram?.reason || 'unknown'
      const em = res.data?.email?.reason || 'unknown'
      setAlertStatus(`Telegram: ${tg} | Email: ${em}`)
    } catch {
      setAlertStatus('Test alert endpoint failed.')
    }
  }

  if (loadingMeta) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-accent-cyan border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Pre-Dispatch Risk &amp; Red Alert Simulator
          </h1>
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            Live inference against <code>POST /api/v1/predict</code> using strict pre-dispatch features
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={runPrediction}
            disabled={predicting}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 text-white text-sm font-semibold shadow-lg shadow-cyan-500/20 hover:opacity-95 transition-opacity disabled:opacity-50"
          >
            {predicting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{predicting ? 'Scoring…' : 'Score Dispatch Risk'}</span>
          </button>
          <button
            onClick={sendTestAlert}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-crimson-500/40 bg-crimson-500/10 text-crimson-500 text-sm font-semibold hover:bg-crimson-500/20 transition-colors"
          >
            <BellRing className="w-4 h-4" />
            <span>Test Alert Channel</span>
          </button>
        </div>
      </div>

      {/* Transparency Notice */}
      <div className="glass-card border-amber-500/30 bg-amber-500/5 flex items-start gap-3">
        <Info className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-[rgb(var(--muted-foreground))]">
          <strong className="text-[rgb(var(--foreground))]">Model Calibration Note:</strong> Under strict zero-leakage rules,
          the baseline pre-dispatch classifier achieves ~0.515 CV ROC-AUC and ETA regression has CV R² ≤ 0. Organic scores
          cluster near the historical 21–50% range; automatic Red Alerts trigger when delay probability exceeds 75%.
        </p>
      </div>

      {alertStatus && (
        <div className="glass-card border-accent-cyan/40 text-xs sm:text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-accent-cyan shrink-0" />
          <span>Alert test response: <code>{alertStatus}</code></span>
        </div>
      )}

      {error && (
        <div className="glass-card border-crimson-500/40 text-crimson-500 text-sm">{error}</div>
      )}

      {/* Pre-dispatch input form */}
      <div className="glass-card grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))] mb-1.5">
            Origin Hub
          </label>
          <select
            value={hubName}
            onChange={(e) => setHubName(e.target.value)}
            className="glass-select w-full"
          >
            {(meta?.hub_details || []).map((h) => (
              <option key={h.hub_id} value={h.hub_name}>
                {h.hub_name} (Cap: {h.hub_capacity})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))] mb-1.5">
            Fleet Vehicle
          </label>
          <select
            value={vehicleCode}
            onChange={(e) => setVehicleCode(e.target.value)}
            className="glass-select w-full"
          >
            {(meta?.vehicle_details || []).map((v) => (
              <option key={v.vehicle_id} value={v.vehicle_code}>
                {v.vehicle_code} — {v.vehicle_model} ({v.vehicle_status})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))] mb-1.5">
            Order Vehicle Type
          </label>
          <select
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value)}
            className="glass-select w-full"
          >
            {(meta?.vehicle_types || ['Van', 'Truck', 'Pickup', 'Box Truck']).map((vt) => (
              <option key={vt} value={vt}>
                {vt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))] mb-1.5">
            Assigned Driver
          </label>
          <select
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
            className="glass-select w-full"
          >
            {(meta?.driver_details || []).map((d) => (
              <option key={d.driver_id} value={d.driver_id}>
                #{d.driver_id} — {d.driver_name} ({d.employment_type}, {d.experience_years}y)
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))] mb-1.5">
            Hub Processing Hours ({hubProcHours}h)
          </label>
          <input
            type="range"
            min="0.4"
            max="5.0"
            step="0.1"
            value={hubProcHours}
            onChange={(e) => setHubProcHours(e.target.value)}
            className="w-full accent-cyan-500 mt-2"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))] mb-1.5">
              Month (1–12)
            </label>
            <input
              type="number"
              min="1"
              max="12"
              value={orderMonth}
              onChange={(e) => setOrderMonth(e.target.value)}
              className="glass-input w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[rgb(var(--muted-foreground))] mb-1.5">
              Weekday (0–6)
            </label>
            <input
              type="number"
              min="0"
              max="6"
              value={orderDayOfWeek}
              onChange={(e) => setOrderDayOfWeek(e.target.value)}
              className="glass-input w-full"
            />
          </div>
        </div>
      </div>

      {/* Prediction Result */}
      {result && (
        <GlowCard
          glow={result.risk_level === 'HIGH' ? 'crimson' : result.risk_level === 'MEDIUM' ? 'amber' : 'emerald'}
          hoverInsight={`${result.risk_level} risk • ${Number(result.delay_probability).toFixed(1)}% delay probability.`}
          deepDiveTitle="Dispatch Risk Prediction — Executive Briefing"
          deepDiveMarkdown={`## Dispatch risk assessment
> KPI: **${Number(result.delay_probability).toFixed(1)}% delay probability**, classified as **${result.risk_level}**.

### Prediction outcome
- Predicted transit: **${formatHours(result.predicted_delivery_hours, 2)}**
- Automatic red alert (>75%): **${result.alert_triggered ? 'Triggered' : 'Not triggered'}**
- Dispatch origin: **${hubName}**
- Assigned vehicle: **${vehicleCode} (${selectedVehicle?.vehicle_model || vehicleType})**
- Assigned driver: **${selectedDriver?.driver_name || `#${driverId}`}**

### Model context
This prediction uses the currently selected pre-dispatch operational features. Historical model performance is near the random-classification baseline; interpret the score as decision support rather than certainty.

### Operational recommendation
Review the highest-impact risk inputs and validate resource availability before changing the dispatch assignment.`}
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            <div className="flex justify-center">
              <GlowRingGauge
                value={result.delay_probability}
                label="Delay Probability"
                sublabel={result.risk_level}
                color={
                  result.risk_level === 'HIGH'
                    ? 'crimson'
                    : result.risk_level === 'MEDIUM'
                      ? 'amber'
                      : 'emerald'
                }
              />
            </div>

            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))] uppercase">Risk Tier</div>
                <div className="mt-2">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold ${riskColor(result.risk_level)}`}>
                    {result.risk_level}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))] uppercase">Predicted Transit</div>
                <div className="text-xl font-bold mt-1 text-accent-cyan">
                  {formatHours(result.predicted_delivery_hours, 2)}
                </div>
                <div className="text-[11px] text-[rgb(var(--muted-foreground))]">
                  Baseline mean: 35.78 hrs
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))] uppercase">Red Alert (&gt;75%)</div>
                <div className="text-sm font-bold mt-2">
                  {result.alert_triggered ? (
                    <span className="text-crimson-500 flex items-center gap-1">
                      <AlertTriangle className="w-4 h-4" /> Dispatched
                    </span>
                  ) : (
                    <span className="text-emerald-500">Not Triggered</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </GlowCard>
      )}
    </motion.div>
  )
}
