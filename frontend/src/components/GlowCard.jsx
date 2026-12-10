import { motion } from 'framer-motion'
import { cn } from '../lib/utils'

export function GlowCard({
  children,
  glow = 'cyan',
  className = '',
  ...props
}) {
  const glowClasses = {
    cyan: 'glow-cyan',
    indigo: 'glow-indigo',
    emerald: 'glow-emerald',
    crimson: 'glow-crimson',
    amber: 'glow-amber',
    none: '',
  }

  return (
    <motion.div
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.985 }}
      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
      className={cn(
        'glass-card relative overflow-hidden group specular-highlight',
        glowClasses[glow] || '',
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  )
}
