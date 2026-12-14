import { useState, useEffect, useRef, useId } from 'react'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts'
import { Send, RefreshCw, Loader2, Sparkles, CheckCircle2 } from 'lucide-react'
import { motion } from 'framer-motion'
import { ENDPOINTS, api } from '../lib/api'
import { ChartCard3D } from '../components/ChartCard3D'
import { GlowCard } from '../components/GlowCard'
import { ExecutiveTooltip } from '../components/ExecutiveTooltip'
import { Bar3DVertical, ChartGlowDefs, Pie3DLabel, Pie3DRing } from '../components/Charts3D'
import { useTheme } from '../lib/useTheme'

const STARTER_QUESTIONS = [
  'Which hub has the highest delay rate? Show a chart.',
  'What are the top delay reasons?',
  'Show the monthly delay rate trend.',
  'How is the fleet maintenance status?',
  'How accurate are the ML benchmark models?',
]

function renderInlineMarkdown(text) {
  const tokenRegex = /(\*\*[^]*?\*\*|`[^`]+`|\*[^*\n]+?\*)/g
  const parts = String(text).split(tokenRegex)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[rgb(var(--foreground))]">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-[rgb(var(--background)/0.75)] border border-[rgb(var(--border)/0.5)] font-mono text-xs text-accent-cyan"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-[rgb(var(--muted-foreground))]">
          {part.slice(1, -1)}
        </em>
      )
    }
    return part
  })
}

function FormattedMarkdown({ content }) {
  const normalized = String(content || '').replace(/\\n/g, '\n')
  const lines = normalized.split(/\r?\n/)
  const blocks = []
  let listItems = []
  let listType = null

  const flushList = () => {
    if (!listItems.length) return
    if (listType === 'ol') {
      blocks.push(
        <ol key={`list-${blocks.length}`} className="list-decimal pl-5 space-y-1 text-sm leading-relaxed">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>,
      )
    } else {
      blocks.push(
        <ul key={`list-${blocks.length}`} className="list-disc pl-5 space-y-1 text-sm leading-relaxed">
          {listItems.map((item, i) => (
            <li key={i}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>,
      )
    }
    listItems = []
    listType = null
  }

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim()
    if (!line) {
      flushList()
      return
    }
    const headingMatch = line.match(/^(#{1,6})\s*(.+)$/)
    if (headingMatch) {
      flushList()
      const level = headingMatch[1].length
      const headingText = headingMatch[2]
      blocks.push(
        level <= 2 ? (
          <h2 key={`h-${idx}`} className="text-lg font-bold tracking-tight text-accent-cyan pt-1">
            {renderInlineMarkdown(headingText)}
          </h2>
        ) : (
          <h3 key={`h-${idx}`} className="text-base font-bold tracking-tight text-accent-cyan pt-1">
            {renderInlineMarkdown(headingText)}
          </h3>
        ),
      )
      return
    }
    if (/^[-*•]\s+/.test(line)) {
      if (listType && listType !== 'ul') flushList()
      listType = 'ul'
      listItems.push(line.replace(/^[-*•]\s+/, ''))
      return
    }
    if (/^\d+[.)]\s+/.test(line)) {
      if (listType && listType !== 'ol') flushList()
      listType = 'ol'
      listItems.push(line.replace(/^\d+[.)]\s+/, ''))
      return
    }

    flushList()
    blocks.push(
      <p key={`p-${idx}`} className="text-sm leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>,
    )
  })

  flushList()
  return <div className="space-y-2">{blocks}</div>
}

function DynamicChart({ chartSpec, analysis = '', recommendations = [] }) {
  const { theme } = useTheme()
  const chartId = useId().replace(/:/g, '')
  if (!chartSpec?.has_chart || !Array.isArray(chartSpec.data) || chartSpec.data.length === 0) {
    return null
  }
  const { chart_type, title, x_key, y_key, data } = chartSpec
  const palette = theme === 'dark'
    ? ['#38BDF8', '#818CF8', '#6366F1']
    : ['#0284C7', '#0EA5E9', '#4F46E5']
  const leadingPoint = [...data].sort((a, b) => Number(b[y_key]) - Number(a[y_key]))[0]
  const dataSummary = data.slice(0, 8).map((row) => `- **${row[x_key]}:** ${row[y_key]}`).join('\n')
  const describePoint = ({ category, value, data: chartData }) => {
    const highest = Math.max(...chartData.map((row) => Number(row[y_key])).filter(Number.isFinite))
    return `${category} records ${value}; ${value === highest ? 'this is the highest displayed value.' : 'compare with the highest displayed value.'}`
  }

  return (
    <ChartCard3D
      title={title || 'AI-Generated Chart'}
      insight={leadingPoint ? `${leadingPoint[x_key]} leads at ${leadingPoint[y_key]}.` : 'Chart generated from the current AI analysis.'}
      deepDiveMarkdown={`## AI-generated chart analysis
${analysis || 'No narrative analysis was returned with this chart.'}

### Chart snapshot
- Chart type: **${chart_type || 'bar'}**
- Category field: **${x_key}**
- Metric field: **${y_key}**
- Highest displayed value: **${leadingPoint ? `${leadingPoint[x_key]} (${leadingPoint[y_key]})` : 'Not available'}**

### Displayed values
${dataSummary}

### Operational recommendations
${recommendations.length ? recommendations.map((recommendation) => `- ${recommendation}`).join('\n') : '- Validate the observed pattern against source telemetry before operational decisions.'}`}
      className="mt-3"
    >
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chart_type === 'line' ? (
            <LineChart data={data}>
              <ChartGlowDefs id={`${chartId}-line-glow`} />
              <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
              <XAxis dataKey={x_key} tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }} />
              <YAxis tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }} />
              <ExecutiveTooltip chartData={data} categoryKey={x_key} dataKey={y_key} metricLabel={y_key} describe={describePoint} />
              <Line type="monotone" dataKey={y_key} stroke={palette[0]} strokeWidth={2.5} dot={{ r: 3 }} filter={`url(#${chartId}-line-glow)`} />
            </LineChart>
          ) : chart_type === 'area' ? (
            <AreaChart data={data}>
              <ChartGlowDefs id={`${chartId}-area-glow`} />
              <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
              <XAxis dataKey={x_key} tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }} />
              <YAxis tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }} />
              <ExecutiveTooltip chartData={data} categoryKey={x_key} dataKey={y_key} metricLabel={y_key} describe={describePoint} />
              <Area type="monotone" dataKey={y_key} stroke={palette[0]} fill={palette[2]} fillOpacity={0.25} filter={`url(#${chartId}-area-glow)`} />
            </AreaChart>
          ) : chart_type === 'pie' ? (
            <PieChart>
              <Pie
                data={data}
                dataKey={y_key}
                nameKey={x_key}
                outerRadius={80}
                label={<Pie3DLabel />}
                shape={<Pie3DRing />}
              >
                {data.map((_, idx) => (
                  <Cell key={idx} fill={palette[idx % palette.length]} />
                ))}
              </Pie>
              <ExecutiveTooltip
                chartData={data}
                categoryKey={x_key}
                dataKey={y_key}
                metricLabel={y_key}
                showShare
                describe={describePoint}
              />
            </PieChart>
          ) : (
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border) / 0.35)" />
              <XAxis dataKey={x_key} tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }} />
              <YAxis tick={{ fontSize: 10, fill: 'rgb(var(--muted-foreground))' }} />
              <ExecutiveTooltip chartData={data} categoryKey={x_key} dataKey={y_key} metricLabel={y_key} describe={describePoint} />
              <Bar dataKey={y_key} fill={palette[0]} shape={<Bar3DVertical theme={theme} />} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </ChartCard3D>
  )
}

export default function AICopilot() {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const containerRef = useRef(null)

  const sendMessage = async (overrideText) => {
    const text = (overrideText ?? input).trim()
    if (!text || loading) return

    const userMsg = { role: 'user', content: text }
    const historyPayload = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }))

    setMessages((prev) => [...prev, userMsg])
    if (!overrideText) setInput('')
    setLoading(true)

    try {
      const res = await api.post(ENDPOINTS.chat, {
        message: text,
        history: historyPayload,
      })
      const payload = res.data || {}
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: payload.answer || 'No analysis returned.',
          chart_spec: payload.chart_spec,
          recommendations: payload.actionable_recommendations || [],
          followups: payload.suggested_followups || [],
        },
      ])
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Unable to reach Seam AI backend (`/api/v1/ai/chat`). Verify the API server is online.',
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight
    }
  }, [messages, loading])

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-accent-cyan" />
            <span>Seam AI Executive Copilot</span>
          </h1>
          <p className="text-sm text-[rgb(var(--muted-foreground))]">
            Data-grounded KPI Q&amp;A with live validated Recharts visualization
          </p>
          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.14em] text-cyan-800 dark:text-cyan-200">
            Seam Analytics • Executive Command
          </span>
        </div>
        <button
          onClick={() => setMessages([])}
          className="self-start sm:self-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[rgb(var(--secondary))] text-xs font-semibold hover:text-accent-cyan transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Clear Chat</span>
        </button>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {STARTER_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => sendMessage(q)}
            disabled={loading}
            className="px-3 py-1.5 rounded-full text-xs font-medium bg-[rgb(var(--secondary)/0.7)] border border-[rgb(var(--border)/0.6)] hover:border-accent-cyan hover:text-accent-cyan transition-colors"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <GlowCard
        ref={containerRef}
        glow="indigo"
        hoverInsight="Ask a data-grounded question or expand an AI-generated chart for its full briefing."
        className="h-[58vh] min-h-[360px] overflow-y-auto"
      >
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center text-[rgb(var(--muted-foreground))] px-4">
            <Sparkles className="w-8 h-8 text-accent-cyan mb-2" />
            <p className="text-sm font-medium">
              Ask about hub delays, fleet maintenance, monthly trends, or ML benchmark performance.
            </p>
          </div>
        )}

        {messages.length > 0 && (
          <div className="space-y-5">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`my-1.5 flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={
                    msg.role === 'user'
                      ? 'max-w-xl bg-accent-cyan/15 border border-accent-cyan/30 rounded-2xl px-4 py-3 text-sm'
                      : 'w-full max-w-3xl bg-[rgb(var(--secondary)/0.65)] border border-[rgb(var(--border)/0.6)] rounded-2xl px-4 py-3 text-sm space-y-3'
                  }
                >
                  {msg.role === 'user' ? (
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
                  ) : (
                    <FormattedMarkdown content={msg.content} />
                  )}

                  {msg.chart_spec && (
                    <DynamicChart
                      chartSpec={msg.chart_spec}
                      analysis={msg.content}
                      recommendations={msg.recommendations}
                    />
                  )}

                  {Array.isArray(msg.recommendations) && msg.recommendations.length > 0 && (
                    <div className="pt-2 border-t border-[rgb(var(--border)/0.4)] space-y-1">
                      <div className="text-xs font-semibold text-emerald-500 uppercase tracking-wider">
                        Actionable Recommendations
                      </div>
                      {msg.recommendations.map((rec, i) => (
                        <div key={i} className="flex items-start gap-1.5 text-xs text-[rgb(var(--muted-foreground))]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{rec}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {Array.isArray(msg.followups) && msg.followups.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.followups.map((fq, i) => (
                        <button
                          key={i}
                          onClick={() => sendMessage(fq)}
                          className="text-[11px] px-2.5 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/25 text-accent-cyan hover:bg-accent-cyan/20 transition-colors"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {loading && (
          <div className="my-1.5 flex items-center gap-2 text-xs text-[rgb(var(--muted-foreground))]">
            <Loader2 className="w-4 h-4 animate-spin text-accent-cyan" />
            <span>Querying verified telemetry &amp; generating chart…</span>
          </div>
        )}
      </GlowCard>

      {/* Input */}
      <div className="flex gap-2 items-end">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKey}
          placeholder="Ask Seam AI about hubs, delays, fleet, or ML models…"
          className="glass-input flex-1 resize-none"
        />
        <button
          onClick={() => sendMessage()}
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="px-4 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 text-white font-semibold hover:opacity-95 disabled:opacity-50"
        >
          <Send className="w-5 h-5" />
        </button>
      </div>
    </motion.div>
  )
}
