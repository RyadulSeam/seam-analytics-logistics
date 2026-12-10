import { useState, useEffect } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  CartesianGrid,
  Cell,
  ReferenceLine,
} from 'recharts'
import { BarChart3, ShieldAlert, Info, CheckCircle2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { GlowCard } from '../components/GlowCard'
import { BlurredModal } from '../components/BlurredModal'
import { ENDPOINTS, api } from '../lib/api'

const BAR_COLORS = ['#06b6d4', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#dc2626', '#64748b']

export default function ModelBenchmark() {
  const [benchmark, setBenchmark] = useState(null)
  const [loading, setLoading] = useState(true)
  const [selectedModel, setSelectedModel] = useState(null)

  useEffect(() => {
    let active = true
    api
      .get(ENDPOINTS.benchmark)
      .then((res) => {
        if (active) setBenchmark(res.data)
      })
      .catch(() => {
        if (active) setBenchmark(null)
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

  if (!benchmark) {
    return (
      <div className="glass-card text-crimson-500 text-sm font-medium">
        Unable to load benchmark report from backend (`/api/v1/models/benchmark`).
      </div>
    )
  }

  const clsResults = benchmark.classification_results || []
  const regResults = benchmark.regression_results || []
  const bestCls = benchmark.best_classifier || {}
  const bestReg = benchmark.best_regressor || {}
  const cm = benchmark.confusion_matrix || [[0, 0], [0, 0]]
  const thresholds = benchmark.threshold_analysis || []
  const topFeatures = benchmark.top_10_feature_importances || []
  const limitations = benchmark.scientific_limitations || []

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">ML Benchmarking Lab</h1>
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            5-fold CV &amp; 80/20 holdout evaluation under strict pre-dispatch zero-leakage rules
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-accent-indigo/10 border border-accent-indigo/25 text-xs font-semibold text-accent-indigo">
          <CheckCircle2 className="w-4 h-4" />
          <span>{clsResults.length} Classifiers • {regResults.length} Regressors</span>
        </div>
      </div>

      {/* Honest Scientific Limitations Callout */}
      {limitations.length > 0 && (
        <div className="glass-card border-amber-500/30 bg-amber-500/5 space-y-2">
          <div className="flex items-center gap-2 text-amber-500 font-semibold text-sm">
            <Info className="w-4 h-4" />
            <span>Scientific Validity &amp; Predictive Ceiling</span>
          </div>
          <ul className="list-disc pl-5 text-xs sm:text-sm text-[rgb(var(--muted-foreground))] space-y-1">
            {limitations.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Selected Models KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <GlowCard glow="cyan">
          <div className="text-xs uppercase text-[rgb(var(--muted-foreground))] font-semibold">Selected Classifier</div>
          <div className="text-lg font-bold text-accent-cyan mt-1">{bestCls.model || '—'}</div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            CV ROC-AUC: {bestCls.cv_roc_auc_mean ?? bestCls.roc_auc ?? '—'}
          </div>
        </GlowCard>
        <GlowCard glow="indigo">
          <div className="text-xs uppercase text-[rgb(var(--muted-foreground))] font-semibold">Classifier Footprint</div>
          <div className="text-lg font-bold text-accent-indigo mt-1">{bestCls.model_size_mb ?? '—'} MB</div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            PR-AUC: {bestCls.pr_auc ?? '—'} (baseline 0.2112)
          </div>
        </GlowCard>
        <GlowCard glow="emerald">
          <div className="text-xs uppercase text-[rgb(var(--muted-foreground))] font-semibold">Selected Regressor</div>
          <div className="text-lg font-bold text-emerald-500 mt-1">{bestReg.model || '—'}</div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            CV RMSE: {bestReg.cv_rmse_mean ?? bestReg.rmse ?? '—'} hrs
          </div>
        </GlowCard>
        <GlowCard glow="crimson">
          <div className="text-xs uppercase text-[rgb(var(--muted-foreground))] font-semibold">Regression R²</div>
          <div className="text-lg font-bold text-crimson-500 mt-1">{bestReg.cv_r2_mean ?? bestReg.r2 ?? '—'}</div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            Not superior to mean baseline
          </div>
        </GlowCard>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-card">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-accent-cyan" />
            <h2 className="font-semibold">Classifier 5-Fold CV ROC-AUC</h2>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clsResults} margin={{ top: 10, right: 16, bottom: 30, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
                <XAxis
                  dataKey="model"
                  angle={-20}
                  textAnchor="end"
                  height={55}
                  tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }}
                />
                <YAxis domain={[0.45, 0.55]} tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} />
                <ReferenceLine y={0.5} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Random (0.50)', fill: '#f59e0b', fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgb(var(--card))',
                    borderColor: 'rgb(var(--border))',
                    borderRadius: '0.75rem',
                  }}
                />
                <Bar dataKey="cv_roc_auc_mean" name="CV ROC-AUC" radius={[5, 5, 0, 0]}>
                  {clsResults.map((entry, idx) => (
                    <Cell key={entry.model} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="w-4 h-4 text-accent-indigo" />
            <h2 className="font-semibold">Regressor 5-Fold CV RMSE (hrs)</h2>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regResults} margin={{ top: 10, right: 16, bottom: 30, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
                <XAxis
                  dataKey="model"
                  angle={-15}
                  textAnchor="end"
                  height={55}
                  tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }}
                />
                <YAxis domain={[20, 26]} tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgb(var(--card))',
                    borderColor: 'rgb(var(--border))',
                    borderRadius: '0.75rem',
                  }}
                />
                <Bar dataKey="cv_rmse_mean" name="CV RMSE (hrs)" radius={[5, 5, 0, 0]}>
                  {regResults.map((entry, idx) => (
                    <Cell key={entry.model} fill={BAR_COLORS[(idx + 2) % BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Classification Table */}
      <div className="glass-card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold">Classification Leaderboard (Tap row for details)</h2>
          <span className="text-xs text-[rgb(var(--muted-foreground))]">Includes DummyClassifier baseline</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--border)/0.5)] text-xs uppercase text-[rgb(var(--muted-foreground))]">
                <th className="pb-2">Model</th>
                <th className="pb-2 text-right">CV ROC-AUC</th>
                <th className="pb-2 text-right">PR-AUC</th>
                <th className="pb-2 text-right">F1 (Delayed)</th>
                <th className="pb-2 text-right">Size (MB)</th>
                <th className="pb-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {clsResults.map((r) => {
                const isSelected = r.model === bestCls.model
                return (
                  <tr
                    key={r.model}
                    onClick={() => setSelectedModel({ ...r, kind: 'Classifier' })}
                    className={`border-b border-[rgb(var(--border)/0.3)] cursor-pointer hover:bg-[rgb(var(--secondary)/0.4)] ${isSelected ? 'bg-accent-cyan/5' : ''}`}
                  >
                    <td className="py-2.5 font-medium">{r.model}</td>
                    <td className="py-2.5 text-right font-mono">{r.cv_roc_auc_mean} ± {r.cv_roc_auc_std}</td>
                    <td className="py-2.5 text-right font-mono">{r.pr_auc}</td>
                    <td className="py-2.5 text-right font-mono">{r.f1_delayed}</td>
                    <td className="py-2.5 text-right font-mono">{r.model_size_mb}</td>
                    <td className="py-2.5 text-right">
                      {isSelected ? (
                        <span className="badge-low">Selected</span>
                      ) : r.is_baseline ? (
                        <span className="badge-medium">Baseline</span>
                      ) : (
                        <span className="text-xs text-[rgb(var(--muted-foreground))]">Evaluated</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confusion Matrix, Thresholds & Permutation Importances */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="glass-card">
          <h2 className="font-semibold mb-3">Holdout Confusion Matrix</h2>
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
              <div className="text-xs text-[rgb(var(--muted-foreground))]">True On-Time</div>
              <div className="text-xl font-bold text-emerald-500">{cm[0]?.[0] ?? 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
              <div className="text-xs text-[rgb(var(--muted-foreground))]">False Alarm (FP)</div>
              <div className="text-xl font-bold text-amber-500">{cm[0]?.[1] ?? 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-crimson-500/10 border border-crimson-500/20">
              <div className="text-xs text-[rgb(var(--muted-foreground))]">Missed Delay (FN)</div>
              <div className="text-xl font-bold text-crimson-500">{cm[1]?.[0] ?? 0}</div>
            </div>
            <div className="p-3 rounded-xl bg-accent-cyan/10 border border-accent-cyan/20">
              <div className="text-xs text-[rgb(var(--muted-foreground))]">Caught Delay (TP)</div>
              <div className="text-xl font-bold text-accent-cyan">{cm[1]?.[1] ?? 0}</div>
            </div>
          </div>
        </div>

        <div className="glass-card">
          <h2 className="font-semibold mb-3">Probability Threshold Trade-Offs</h2>
          <div className="space-y-2 text-xs">
            {thresholds.map((t) => (
              <div
                key={t.threshold}
                className="flex items-center justify-between p-2 rounded-lg bg-[rgb(var(--secondary)/0.5)]"
              >
                <span className="font-mono font-bold">p ≥ {(t.threshold * 100).toFixed(0)}%</span>
                <span>Flagged: {t.predicted_positive_pct}%</span>
                <span>Recall: {(t.recall_delayed * 100).toFixed(1)}%</span>
                <span>Prec: {(t.precision_delayed * 100).toFixed(1)}%</span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-card">
          <h2 className="font-semibold mb-3">Top Permutation Importances (Holdout)</h2>
          <div className="space-y-1.5 text-xs">
            {topFeatures.slice(0, 7).map((f) => (
              <div
                key={f.feature}
                className="flex items-center justify-between p-2 rounded-lg bg-[rgb(var(--secondary)/0.5)]"
              >
                <span className="font-mono">{f.feature}</span>
                <span className="font-mono text-accent-cyan">{f.importance}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <BlurredModal
        isOpen={Boolean(selectedModel)}
        onClose={() => setSelectedModel(null)}
        title={selectedModel ? `${selectedModel.model} (${selectedModel.kind})` : ''}
      >
        {selectedModel && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">CV ROC-AUC</div>
                <div className="font-mono font-bold">{selectedModel.cv_roc_auc_mean} ± {selectedModel.cv_roc_auc_std}</div>
              </div>
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Brier Score</div>
                <div className="font-mono font-bold">{selectedModel.brier_score}</div>
              </div>
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Delayed Precision / Recall</div>
                <div className="font-mono font-bold">{selectedModel.precision_delayed} / {selectedModel.recall_delayed}</div>
              </div>
              <div className="p-3 rounded-xl bg-[rgb(var(--secondary)/0.6)]">
                <div className="text-xs text-[rgb(var(--muted-foreground))]">Train Time / Size</div>
                <div className="font-mono font-bold">{selectedModel.train_time_s}s / {selectedModel.model_size_mb} MB</div>
              </div>
            </div>
            {(benchmark.rejected_reasons?.[selectedModel.model] || []).length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs">
                <strong>Evaluation Notes:</strong> {benchmark.rejected_reasons[selectedModel.model].join('; ')}
              </div>
            )}
          </div>
        )}
      </BlurredModal>
    </motion.div>
  )
}
