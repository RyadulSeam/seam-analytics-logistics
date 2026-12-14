import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowUpRight } from 'lucide-react'
import { cn } from '../lib/utils'
import { BlurredModal } from './BlurredModal'

export function GlowCard({
  children,
  glow = 'cyan',
  className = '',
  hoverInsight,
  deepDiveMarkdown,
  deepDiveTitle = 'Executive Deep-Dive',
  ...props
}) {
  const [isOpen, setIsOpen] = useState(false)

  const glowClasses = {
    cyan: 'glow-cyan',
    indigo: 'glow-indigo',
    emerald: 'glow-emerald',
    crimson: 'glow-crimson',
    amber: 'glow-amber',
    none: '',
  }
  const isInteractive = Boolean(deepDiveMarkdown)

  const openFromCard = (event) => {
    if (!isInteractive || event.target.closest('button, a, input, select, textarea, [data-chart-interactive]')) return
    setIsOpen(true)
  }

  return (
    <>
      <motion.div
        whileHover={{ y: -4, scale: 1.01 }}
        whileTap={{ scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        onClick={openFromCard}
        onKeyDown={(event) => {
          if (isInteractive && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault()
            setIsOpen(true)
          }
        }}
        role={isInteractive ? 'button' : undefined}
        tabIndex={isInteractive ? 0 : undefined}
        aria-label={isInteractive ? `${deepDiveTitle}. Open briefing` : undefined}
        aria-description={hoverInsight}
        className={cn(
          'glass-card relative overflow-hidden group seam-depth-card',
          glowClasses[glow] || '',
          isInteractive && 'cursor-pointer',
          className,
        )}
        {...props}
      >
        <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        <div className="relative z-10">{children}</div>
      </motion.div>
      {isInteractive && (
        <BlurredModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          title={deepDiveTitle}
          markdown={deepDiveMarkdown}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-600 dark:text-cyan-300">
            <ArrowUpRight className="h-3.5 w-3.5" />
            Executive briefing
          </div>
        </BlurredModal>
      )}
    </>
  )
}
