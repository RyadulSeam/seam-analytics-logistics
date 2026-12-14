import { useEffect, useState } from 'react'
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from 'framer-motion'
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
  const [isTouch, setIsTouch] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const pointerX = useMotionValue(-500)
  const pointerY = useMotionValue(-500)
  const rotateX = useSpring(useMotionValue(0), { stiffness: 220, damping: 24 })
  const rotateY = useSpring(useMotionValue(0), { stiffness: 220, damping: 24 })
  const spotlight = useMotionTemplate`radial-gradient(300px circle at ${pointerX}px ${pointerY}px, rgba(255,255,255,0.12), transparent 72%)`

  useEffect(() => {
    const query = window.matchMedia('(hover: none), (pointer: coarse)')
    const update = () => setIsTouch(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  const glowClasses = {
    cyan: 'glow-cyan',
    indigo: 'glow-indigo',
    emerald: 'glow-emerald',
    crimson: 'glow-crimson',
    amber: 'glow-amber',
    none: '',
  }
  const isInteractive = Boolean(deepDiveMarkdown)

  const handlePointerMove = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    pointerX.set(x)
    pointerY.set(y)
    if (!isTouch) {
      rotateX.set(((y / bounds.height) - 0.5) * -5)
      rotateY.set(((x / bounds.width) - 0.5) * 5)
    }
  }

  const openFromCard = (event) => {
    if (!isInteractive || event.target.closest('button, a, input, select, textarea')) return
    setIsOpen(true)
  }

  return (
    <>
      <motion.div
        whileHover={!isTouch ? { scale: 1.02 } : undefined}
        whileTap={{ scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 400, damping: 22 }}
        style={{ rotateX: isTouch ? 0 : rotateX, rotateY: isTouch ? 0 : rotateY, transformPerspective: 1100 }}
        onMouseMove={handlePointerMove}
        onMouseLeave={() => {
          rotateX.set(0)
          rotateY.set(0)
          pointerX.set(-500)
          pointerY.set(-500)
        }}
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
        className={cn(
          'glass-card relative overflow-hidden group specular-highlight seam-depth-card',
          glowClasses[glow] || '',
          isInteractive && 'cursor-pointer',
          className,
        )}
        {...props}
      >
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
          style={{ background: spotlight }}
        />
        <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        <div className="relative z-10">{children}</div>
        {hoverInsight && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 translate-y-2 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-300/50 bg-slate-950/95 px-3 py-2 text-xs font-semibold text-white shadow-xl shadow-black/30">
              <span>{hoverInsight}</span>
              {isInteractive && <span className="shrink-0 text-cyan-200">Click for Deep-Dive ↗</span>}
            </div>
          </div>
        )}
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
