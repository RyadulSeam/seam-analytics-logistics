import { useState, useEffect } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
} from 'recharts'
import { Info, CheckCircle2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { GlowCard } from '../components/GlowCard'
import { BlurredModal } from '../components/BlurredModal'
import { ChartCard3D } from '../components/ChartCard3D'
import { ExecutiveTooltip } from '../components/ExecutiveTooltip'
import { Bar3DVertical } from '../components/Charts3D'
import { ENDPOINTS, api } from '../lib/api'
import { useTheme } from '../lib/useTheme'

export default function ModelBenchmark() {
  const { theme } = useTheme()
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
        <GlowCard
          glow="cyan"
          hoverInsight={`${bestCls.model || 'Selected model'} leads the classifier selection.`}
          deepDiveTitle="Selected Classifier — Executive Deep-Dive"
          deepDiveMarkdown={`## Selected classifier
> KPI: **${bestCls.model || 'Unavailable'}** selected using five-fold cross-validation metrics.

### Evaluation snapshot
- Mean CV ROC-AUC: **${bestCls.cv_roc_auc_mean ?? bestCls.roc_auc ?? '—'}**
- CV ROC-AUC standard deviation: **${bestCls.cv_roc_auc_std ?? '—'}**
- Holdout ROC-AUC: **${bestCls.roc_auc ?? '—'}**
- PR-AUC: **${bestCls.pr_auc ?? '—'}**
- Delayed-class F1: **${bestCls.f1_delayed ?? '—'}**

### Engineering recommendation
Balance cross-validated performance against holdout behavior, inference cost, and model footprint before deployment.`}
        >
          <div className="text-xs uppercase text-[rgb(var(--muted-foreground))] font-semibold">Selected Classifier</div>
          <div className="mt-1 break-words text-base font-bold leading-snug text-accent-cyan sm:text-lg">{bestCls.model || '—'}</div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            CV ROC-AUC: {bestCls.cv_roc_auc_mean ?? bestCls.roc_auc ?? '—'}
          </div>
        </GlowCard>
        <GlowCard
          glow="indigo"
          hoverInsight={`${bestCls.model_size_mb ?? '—'} MB selected classifier footprint.`}
          deepDiveTitle="Classifier Footprint — Executive Deep-Dive"
          deepDiveMarkdown={`## Classifier deployment footprint
> KPI: **${bestCls.model_size_mb ?? '—'} MB** serialized size; reported PR-AUC is **${bestCls.pr_auc ?? '—'}**.

### Interpretation
- PR-AUC is useful for understanding delayed-order ranking under class imbalance.
- Footprint affects artifact storage and deployment constraints.

### Engineering recommendation
Use the smallest model that preserves acceptable holdout and cross-validation performance for the operational use case.`}
        >
          <div className="text-xs uppercase text-[rgb(var(--muted-foreground))] font-semibold">Classifier Footprint</div>
          <div className="mt-1 break-words text-base font-bold leading-snug text-accent-indigo sm:text-lg">{bestCls.model_size_mb ?? '—'} MB</div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            PR-AUC: {bestCls.pr_auc ?? '—'} (baseline 0.2112)
          </div>
        </GlowCard>
        <GlowCard
          glow="emerald"
          hoverInsight={`${bestReg.model || 'Selected regressor'} has a ${bestReg.cv_rmse_mean ?? bestReg.rmse ?? '—'} hr CV RMSE.`}
          deepDiveTitle="Selected Regressor — Executive Deep-Dive"
          deepDiveMarkdown={`## Selected regressor
> KPI: **${bestReg.model || 'Unavailable'}**, with mean CV RMSE **${bestReg.cv_rmse_mean ?? bestReg.rmse ?? '—'} hours**.

### Evaluation snapshot
- Mean CV R²: **${bestReg.cv_r2_mean ?? bestReg.r2 ?? '—'}**
- Holdout RMSE: **${bestReg.rmse ?? '—'} hours**
- Holdout MAE: **${bestReg.mae ?? '—'} hours**
- Model footprint: **${bestReg.model_size_mb ?? '—'} MB**

### Engineering recommendation
Consider the weak or negative R² baseline when translating ETA predictions into dispatch decisions.`}
        >
          <div className="text-xs uppercase text-[rgb(var(--muted-foreground))] font-semibold">Selected Regressor</div>
          <div className="mt-1 break-words text-base font-bold leading-snug text-emerald-500 sm:text-lg">{bestReg.model || '—'}</div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            CV RMSE: {bestReg.cv_rmse_mean ?? bestReg.rmse ?? '—'} hrs
          </div>
        </GlowCard>
        <GlowCard
          glow="crimson"
          hoverInsight={`Holdout comparison remains near the mean baseline (R² ${bestReg.cv_r2_mean ?? bestReg.r2 ?? '—'}).`}
          deepDiveTitle="Regression R-squared — Model Caveat"
          deepDiveMarkdown={`## Predictive ceiling
> KPI: **CV R² ${bestReg.cv_r2_mean ?? bestReg.r2 ?? '—'}**; the selected regression model is not superior to a mean baseline in this evaluation.

### Decision context
- Review RMSE and MAE as operational error measures rather than relying on R² alone.
- Avoid presenting point ETAs as high-confidence commitments where the model has limited explanatory power.

### Operational recommendation
Communicate uncertainty and use ETA outputs as decision support, not as guaranteed arrival times.`}
        >
          <div className="text-xs uppercase text-[rgb(var(--muted-foreground))] font-semibold">Regression R²</div>
          <div className="mt-1 break-words text-base font-bold leading-snug text-crimson-500 sm:text-lg">{bestReg.cv_r2_mean ?? bestReg.r2 ?? '—'}</div>
          <div className="text-xs text-[rgb(var(--muted-foreground))] mt-1">
            Not superior to mean baseline
          </div>
        </GlowCard>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCard3D
          title="Classifier 5-Fold CV ROC-AUC"
          insight={`${clsResults.length} models benchmarked against the 0.50 random reference.`}
          deepDiveMarkdown={`## Classifier discrimination
> KPI: **${clsResults.length} models** compared using the five-fold CV ROC-AUC mean.

### Reading the chart
- The dashed reference marks **0.50**, equivalent to random ranking.
- Use the leaderboard for CV variability, holdout ROC-AUC, PR-AUC, F1, and model footprint.

### Engineering recommendation
Treat small differences near the random reference cautiously and prioritize stable holdout and class-specific metrics.`}
        >
          <div className="relative h-64 w-full">
            <span className="pointer-events-none absolute right-2 top-1 z-10 rounded-full border border-amber-400/50 bg-slate-950 px-2.5 py-1 text-[10px] font-bold text-amber-200 shadow-lg">
              Random reference • 0.50
            </span>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clsResults} margin={{ top: 30, right: 16, bottom: 30, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
                <XAxis
                  dataKey="model"
                  angle={-20}
                  textAnchor="end"
                  height={55}
                  tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }}
                />
                <YAxis domain={[0.45, 0.55]} tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} />
                <ReferenceLine y={0.5} stroke={theme === 'dark' ? '#6366F1' : '#4F46E5'} strokeDasharray="4 4" />
                <ExecutiveTooltip
                  chartData={clsResults}
                  categoryKey="model"
                  dataKey="cv_roc_auc_mean"
                  metricLabel="5-fold CV ROC-AUC"
                  describe={({ point, value }) => `${point.model === bestCls.model ? 'Selected winner. ' : ''}${value >= 0.5 ? 'Above' : 'Below'} the 0.50 random-ranking reference.`}
                />
                <Bar dataKey="cv_roc_auc_mean" name="CV ROC-AUC" shape={<Bar3DVertical theme={theme} />} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard3D>

        <ChartCard3D
          title="Regressor 5-Fold CV RMSE (hrs)"
          insight={bestReg.model ? `${bestReg.model}: ${bestReg.cv_rmse_mean ?? '—'} hours mean CV RMSE.` : 'No selected regressor available.'}
          deepDiveMarkdown={`## ETA regression error
> KPI: **${bestReg.cv_rmse_mean ?? '—'} hours mean CV RMSE** for ${bestReg.model || 'the selected regressor'}.

### Reading the chart
- Lower RMSE indicates smaller typical prediction error on the five-fold validation splits.
- Compare against holdout RMSE and MAE before assessing real-world usefulness.

### Engineering recommendation
Use the benchmark as a comparative baseline; the reported R² caveat limits interpretation of point predictions.`}
        >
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
                <ExecutiveTooltip
                  chartData={regResults}
                  categoryKey="model"
                  dataKey="cv_rmse_mean"
                  metricLabel="5-fold CV RMSE"
                  valueSuffix=" hrs"
                  describe={({ point, value, data }) => `${point.model === bestReg.model ? 'Selected model. ' : ''}${value === Math.min(...data.map((item) => Number(item.cv_rmse_mean))) ? 'Lowest' : 'Compared'} mean cross-validation error.`}
                />
                <Bar dataKey="cv_rmse_mean" name="CV RMSE (hrs)" shape={<Bar3DVertical theme={theme} />} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard3D>
      </div>

      {/* Classification Table */}
      <GlowCard
        glow="indigo"
        hoverInsight={`${clsResults.length} classification models ranked by five-fold CV, holdout metrics, and footprint.`}
        deepDiveTitle="Classification Leaderboard — Deep-Dive"
        deepDiveMarkdown={`## Classification leaderboard
> KPI: **${clsResults.length} models** compared using five-fold cross-validation and an 80/20 holdout.

### Model results
${clsResults.map((model) => `- **${model.model}${model.model === bestCls.model ? ' (selected)' : ''}:** CV ROC-AUC ${model.cv_roc_auc_mean ?? '—'} ± ${model.cv_roc_auc_std ?? '—'}, holdout ROC-AUC ${model.roc_auc ?? '—'}, PR-AUC ${model.pr_auc ?? '—'}, delayed-class F1 ${model.f1_delayed ?? '—'}, footprint ${model.model_size_mb ?? '—'} MB${model.is_baseline ? ' (baseline reference)' : ''}`).join('\n')}

### Engineering recommendation
Compare CV stability with holdout ROC-AUC, PR-AUC, and delayed-class F1; treat the DummyClassifier as a reference baseline rather than a deployment candidate.`}
        className="min-w-0"
      >
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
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
                    data-chart-interactive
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
      </GlowCard>

      <GlowCard
        glow="cyan"
        hoverInsight={`${regResults.length} regressors ranked by five-fold CV RMSE with holdout error and footprint.`}
        deepDiveTitle="Regression Leaderboard — Deep-Dive"
        deepDiveMarkdown={`## Regression leaderboard
> KPI: **${regResults.length} regressors** ranked by mean five-fold CV RMSE; lower error is better.

### Model results
${regResults.map((model) => `- **${model.model}${model.model === bestReg.model ? ' (selected)' : ''}:** CV RMSE ${model.cv_rmse_mean ?? '—'} hrs, holdout RMSE ${model.rmse ?? '—'} hrs, holdout MAE ${model.mae ?? '—'} hrs, CV R² ${model.cv_r2_mean ?? '—'}, footprint ${model.model_size_mb ?? '—'} MB${model.is_baseline ? ' (baseline reference)' : ''}`).join('\n')}

### Engineering recommendation
Prefer stable cross-validation performance, then compare holdout error and deployment footprint. Interpret R² alongside RMSE and MAE; avoid treating point ETAs as guarantees.`}
        className="min-w-0"
      >
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <h2 className="font-semibold">Regression Leaderboard</h2>
          <span className="text-xs text-[rgb(var(--muted-foreground))]">Ranked by 5-fold CV RMSE</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[rgb(var(--border)/0.5)] text-xs uppercase text-[rgb(var(--muted-foreground))]">
                <th className="pb-2">Model</th>
                <th className="pb-2 text-right">CV RMSE (hrs)</th>
                <th className="pb-2 text-right">Holdout RMSE</th>
                <th className="pb-2 text-right">Holdout MAE</th>
                <th className="pb-2 text-right">CV R²</th>
                <th className="pb-2 text-right">Size (MB)</th>
                <th className="pb-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {regResults.map((model) => {
                const isSelected = model.model === bestReg.model
                return (
                  <tr
                    key={model.model}
                    className={`border-b border-[rgb(var(--border)/0.3)] ${isSelected ? 'bg-accent-cyan/5' : ''}`}
                  >
                    <td className="py-2.5 font-medium">{model.model}</td>
                    <td className="py-2.5 text-right font-mono">{model.cv_rmse_mean ?? '—'}</td>
                    <td className="py-2.5 text-right font-mono">{model.rmse ?? '—'}</td>
                    <td className="py-2.5 text-right font-mono">{model.mae ?? '—'}</td>
                    <td className="py-2.5 text-right font-mono">{model.cv_r2_mean ?? '—'}</td>
                    <td className="py-2.5 text-right font-mono">{model.model_size_mb ?? '—'}</td>
                    <td className="py-2.5 text-right">
                      {isSelected ? (
                        <span className="badge-low">Selected</span>
                      ) : model.is_baseline ? (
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
      </GlowCard>

      {/* Confusion Matrix, Thresholds & Permutation Importances */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        <GlowCard
          glow="crimson"
          hoverInsight={`Holdout matrix: ${cm[1]?.[1] ?? 0} delayed orders caught and ${cm[1]?.[0] ?? 0} missed.`}
          deepDiveTitle="Holdout Confusion Matrix — Deep-Dive"
          deepDiveMarkdown={`## Holdout confusion matrix
> KPI: **${cm[1]?.[1] ?? 0} delayed orders caught** and **${cm[1]?.[0] ?? 0} delayed orders missed** on the held-out set.

### Counts
- True On-Time: **${cm[0]?.[0] ?? 0}**
- False Alarm: **${cm[0]?.[1] ?? 0}**
- Missed Delay: **${cm[1]?.[0] ?? 0}**
- Caught Delay: **${cm[1]?.[1] ?? 0}**

### Operational recommendation
Review false alarms against missed delays when selecting an operating threshold; the relative cost of each error depends on dispatch capacity and service commitments.`}
          className="h-full min-w-0"
        >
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
        </GlowCard>

        <GlowCard
          glow="amber"
          hoverInsight={`${thresholds.length} probability cutoffs compare flagged volume, delayed-order recall, and precision.`}
          deepDiveTitle="Probability Threshold Trade-Offs — Deep-Dive"
          deepDiveMarkdown={`## Probability threshold trade-offs
> KPI: **${thresholds.length} probability cutoffs** are compared across flagged volume, recall, and precision.

### Threshold results
${thresholds.map((item) => `- **${(item.threshold * 100).toFixed(0)}%:** ${item.predicted_positive_pct}% flagged, ${(item.recall_delayed * 100).toFixed(1)}% delayed recall, ${(item.precision_delayed * 100).toFixed(1)}% delayed precision`).join('\n') || '- No threshold analysis is available.'}

### Operational recommendation
Choose a cutoff that balances missed delays against the operational capacity to investigate or intervene on flagged orders.`}
          className="h-full min-w-0"
        >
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
        </GlowCard>

        <GlowCard
          glow="indigo"
          hoverInsight={`${topFeatures.length} holdout permutation importances are available; the top ${Math.min(7, topFeatures.length)} are shown.`}
          deepDiveTitle="Permutation Importances — Deep-Dive"
          deepDiveMarkdown={`## Holdout permutation importances
> KPI: **${topFeatures.length} features** were evaluated; the leading ${Math.min(7, topFeatures.length)} are shown.

### Highest-ranked features
${topFeatures.slice(0, 7).map((feature, index) => `- **${index + 1}. ${feature.feature}:** ${feature.importance}`).join('\n') || '- No permutation importance values are available.'}

### Interpretation
Permutation importance measures the change in holdout model performance after shuffling a feature; it is a model-specific ranking, not proof of causal impact.

### Engineering recommendation
Use these rankings to prioritize validation of data quality and model behavior, then confirm operational relevance with domain experts.`}
          className="h-full min-w-0"
        >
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
        </GlowCard>
      </div>

      <BlurredModal
        isOpen={Boolean(selectedModel)}
        onClose={() => setSelectedModel(null)}
        title={selectedModel ? `${selectedModel.model} (${selectedModel.kind})` : ''}
        markdown={selectedModel ? `## ${selectedModel.model} — ${selectedModel.kind} benchmark
> KPI: **${selectedModel.cv_roc_auc_mean ?? selectedModel.roc_auc ?? '—'} mean five-fold CV ROC-AUC** (± ${selectedModel.cv_roc_auc_std ?? '—'}).

### Cross-validation and holdout
- CV folds: **5**
- CV ROC-AUC: **${selectedModel.cv_roc_auc_mean ?? '—'} ± ${selectedModel.cv_roc_auc_std ?? '—'}**
- CV PR-AUC: **${selectedModel.cv_pr_auc_mean ?? '—'}**
- Holdout ROC-AUC: **${selectedModel.roc_auc ?? '—'}**
- Holdout PR-AUC: **${selectedModel.pr_auc ?? '—'}**
- Delayed-class precision / recall / F1: **${selectedModel.precision_delayed ?? '—'} / ${selectedModel.recall_delayed ?? '—'} / ${selectedModel.f1_delayed ?? '—'}**
- Holdout Brier score: **${selectedModel.brier_score ?? '—'}**

### Engineering footprint
- Serialized size: **${selectedModel.model_size_mb ?? '—'} MB**
- Training time: **${selectedModel.train_time_s ?? '—'} seconds**
- Inference latency: **${selectedModel.inference_latency_ms ?? '—'} ms per prediction**
- ${selectedModel.is_baseline ? 'This DummyClassifier is a reference baseline, not a deployment candidate.' : 'Assess the model against the dummy baseline and the selected classifier before deployment.'}

### Engineering rationale
The benchmark uses a stratified five-fold CV comparison and a held-out 80/20 split. Consider class imbalance through PR-AUC and delayed-class F1, then balance those metrics against latency and serialized footprint.

${(benchmark.rejected_reasons?.[selectedModel.model] || []).length ? `### Evaluation notes\n${benchmark.rejected_reasons[selectedModel.model].map((reason) => `- ${reason}`).join('\n')}` : ''}` : ''}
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
