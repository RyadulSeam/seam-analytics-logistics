import { useState } from 'react'
import { ArrowUpRight, Sparkles } from 'lucide-react'
import { GlowCard } from './GlowCard'
import { BlurredModal } from './BlurredModal'

export function ChartCard3D({
  title,
  insight,
  deepDiveMarkdown,
  children,
  className = '',
  actionLabel = 'Inspect / Deep-Dive',
}) {
  const [isOpen, setIsOpen] = useState(false)

  const openFromShell = (event) => {
    if (event.target.closest('button, a, [data-chart-interactive]')) return
    setIsOpen(true)
  }

  return (
    <>
      <div onClick={openFromShell} className={className}>
        <GlowCard glow="cyan" className="h-full overflow-visible p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent-cyan" />
              <h2 className="min-w-0 text-sm font-semibold leading-snug sm:text-base">{title}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {insight && (
                <span className="rounded-full border border-cyan-300/50 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold leading-tight text-white shadow-sm dark:bg-slate-950">
                  <span className="text-cyan-200">Insight:</span> {insight}
                </span>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-bold text-cyan-800 transition-colors hover:bg-cyan-500/20 dark:text-cyan-200"
              >
                {actionLabel} <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div data-chart-interactive>{children}</div>
        </GlowCard>
      </div>
      <BlurredModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={`${title} — Deep-Dive`}
        markdown={deepDiveMarkdown}
      />
    </>
  )
}
