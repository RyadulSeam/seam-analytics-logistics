import { useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { GlowCard } from './GlowCard'
import { BlurredModal } from './BlurredModal'

export function ChartCard3D({
  title,
  insight,
  deepDiveMarkdown,
  children,
  className = '',
}) {
  const [isOpen, setIsOpen] = useState(false)

  const openFromShell = (event) => {
    if (event.target.closest('button, a, [data-chart-interactive]')) return
    setIsOpen(true)
  }

  return (
    <>
      <div
        onClick={openFromShell}
        role="group"
        aria-label={`${title}. Open chart analysis`}
        className={`cursor-pointer ${className}`}
      >
        <GlowCard glow="cyan" className="h-full overflow-visible p-4 sm:p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold leading-snug sm:text-base">{title}</h2>
              {insight && (
                <p className="mt-1 text-xs leading-relaxed text-[rgb(var(--muted-foreground))]">
                  {insight}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              aria-label={`Maximize ${title} and open analysis`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgb(var(--border)/0.6)] text-[rgb(var(--muted-foreground))] transition-colors hover:border-accent-cyan/50 hover:bg-accent-cyan/10 hover:text-accent-cyan"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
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
