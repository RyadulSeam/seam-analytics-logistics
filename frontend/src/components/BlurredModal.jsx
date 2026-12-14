import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { cn } from '../lib/utils'

function renderInlineMarkdown(text) {
  return String(text).split(/(\*\*[^*]+\*\*)/g).map((part, index) => (
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={index} className="font-bold text-[rgb(var(--foreground))]">{part.slice(2, -2)}</strong>
      : part
  ))
}

function MarkdownBriefing({ content }) {
  const lines = String(content || '').replace(/\\n/g, '\n').split(/\r?\n/)
  const blocks = []
  let listItems = []

  const flushList = () => {
    if (!listItems.length) return
    blocks.push(
      <ul key={`list-${blocks.length}`} className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
        {listItems.map((item, index) => <li key={index}>{renderInlineMarkdown(item)}</li>)}
      </ul>,
    )
    listItems = []
  }

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim()
    if (!line) {
      flushList()
      return
    }

    const heading = line.match(/^(#{2,3})\s+(.+)$/)
    if (heading) {
      flushList()
      const Heading = heading[1].length === 2 ? 'h2' : 'h3'
      const isRecommendation = /operational recommendations?/i.test(heading[2])
      blocks.push(
        <Heading
          key={`heading-${index}`}
          className={cn(
            'pt-1 font-bold tracking-tight',
            Heading === 'h2' ? 'text-lg text-cyan-700 dark:text-cyan-300' : 'text-base text-cyan-700 dark:text-cyan-300',
            isRecommendation && 'rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200',
          )}
        >
          {renderInlineMarkdown(heading[2])}
        </Heading>,
      )
      return
    }

    const callout = line.match(/^>\s*(KPI|Recommendation):\s*(.+)$/i)
    if (callout) {
      flushList()
      const isKpi = callout[1].toLowerCase() === 'kpi'
      blocks.push(
        <div
          key={`callout-${index}`}
          className={cn(
            'rounded-xl border px-4 py-3 text-sm font-semibold leading-relaxed',
            isKpi
              ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-900 dark:text-cyan-100'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100',
          )}
        >
          <span className="mr-2 text-[10px] font-black uppercase tracking-widest">
            {isKpi ? 'Key KPI' : 'Operational recommendation'}
          </span>
          {renderInlineMarkdown(callout[2])}
        </div>,
      )
      return
    }

    const bullet = line.match(/^[-*•]\s+(.+)$/)
    if (bullet) {
      listItems.push(bullet[1])
      return
    }

    flushList()
    blocks.push(<p key={`paragraph-${index}`} className="text-sm leading-relaxed">{renderInlineMarkdown(line)}</p>)
  })

  flushList()
  return <div className="space-y-3">{blocks}</div>
}

function BrandEmblem() {
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-300/35 bg-gradient-to-br from-cyan-500 via-indigo-500 to-emerald-500 shadow-lg shadow-cyan-500/20">
      <svg width="20" height="20" viewBox="0 0 128 128" fill="none" aria-hidden="true">
        <path d="M64 20 C84 20, 96 30, 96 46 C96 56, 86 64, 74 64 L54 64 C42 64, 32 72, 32 82 C32 98, 44 108, 64 108 C84 108, 96 98, 96 84" stroke="white" strokeWidth="10" strokeLinecap="round" />
      </svg>
    </span>
  )
}

export function BlurredModal({
  isOpen,
  onClose,
  title,
  children,
  markdown,
  className = '',
}) {
  useEffect(() => {
    if (!isOpen) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-slate-900/55 backdrop-blur-2xl dark:bg-slate-950/80" />
      <motion.div
        initial={{ y: 18, opacity: 0, scale: 0.92 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 12, opacity: 0, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 300, damping: 26 }}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          'relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[rgb(var(--border)/0.7)]',
          'bg-[rgb(var(--card))] text-[rgb(var(--foreground))] shadow-2xl shadow-black/40',
          className,
        )}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[rgb(var(--border)/0.5)] px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandEmblem />
            <div className="min-w-0">
              <p className="truncate text-[10px] font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">
                Seam Analytics
              </p>
              <h3 className="truncate text-base font-bold tracking-tight sm:text-lg">{title}</h3>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="shrink-0 rounded-lg p-2 transition-colors hover:bg-[rgb(var(--secondary))]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5 sm:p-6">
          {markdown && <MarkdownBriefing content={markdown} />}
          {children}
        </div>
      </motion.div>
    </motion.div>
  )
}
