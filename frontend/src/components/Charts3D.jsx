import { useId } from 'react'
import { Sector } from 'recharts'

function svgId(id) {
  return id.replace(/:/g, '')
}

function getBarPalette(theme) {
  return theme === 'light'
    ? {
        start: '#0EA5E9',
        end: '#4338CA',
        cap: '#38BDF8',
        bevel: '#312E81',
        shadow: '#0284C7',
        horizontalEnd: '#4F46E5',
      }
    : {
        start: '#38BDF8',
        end: '#4F46E5',
        cap: '#7DD3FC',
        bevel: '#1E3A8A',
        shadow: '#38BDF8',
        horizontalEnd: '#6366F1',
      }
}

export function Bar3DVertical({ x, y, width, height, theme = 'dark' }) {
  const id = svgId(useId())
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  const { start, end, cap, bevel, shadow } = getBarPalette(theme)
  const depth = Math.min(7, width * 0.18, height * 0.2)

  return (
    <g>
      <defs>
        <linearGradient id={`bar-front-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={start} />
          <stop offset="100%" stopColor={end} />
        </linearGradient>
        <filter id={`bar-shadow-${id}`} x="-30%" y="-20%" width="160%" height="150%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor={shadow} floodOpacity="0.28" />
        </filter>
      </defs>
      <g filter={`url(#bar-shadow-${id})`}>
        <path
          d={`M${x},${y} L${x + depth},${y - depth} L${x + width + depth},${y - depth} L${x + width},${y} Z`}
          fill={cap}
        />
        <path
          d={`M${x + width},${y} L${x + width + depth},${y - depth} L${x + width + depth},${y + height - depth} L${x + width},${y + height} Z`}
          fill={bevel}
        />
        <rect x={x} y={y} width={width} height={height} rx="2" fill={`url(#bar-front-${id})`} />
      </g>
    </g>
  )
}

export function Bar3DHorizontal({ x, y, width, height, theme = 'dark' }) {
  const id = svgId(useId())
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  const { start, horizontalEnd } = getBarPalette(theme)
  const radius = height / 2
  const highlightStart = Math.min(x + radius, x + width)
  const highlightEnd = Math.max(highlightStart, x + width - radius)

  return (
    <g>
      <defs>
        <linearGradient id={`bar-horizontal-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={start} />
          <stop offset="100%" stopColor={horizontalEnd} />
        </linearGradient>
        <filter id={`bar-horizontal-shadow-${id}`} x="-10%" y="-35%" width="125%" height="180%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor={start} floodOpacity="0.25" />
        </filter>
      </defs>
      <g filter={`url(#bar-horizontal-shadow-${id})`}>
        <rect x={x} y={y} width={width} height={height} rx={radius} fill={`url(#bar-horizontal-${id})`} />
        <path
          d={`M${highlightStart},${y + 1} L${highlightEnd},${y + 1}`}
          fill="none"
          stroke="rgba(255,255,255,0.32)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </g>
    </g>
  )
}

function getPieBaseColor(fill) {
  const color = String(fill || '').toUpperCase()
  if (color === '#10B981' || color === '#059669') return '#065F46'
  if (color === '#F43F5E' || color === '#E11D48') return '#9F1239'
  return '#1E3A8A'
}

function getPieForegroundColors(fill) {
  const color = String(fill || '').toUpperCase()
  if (color === '#10B981') return ['#10B981', '#059669']
  if (color === '#F43F5E') return ['#F43F5E', '#E11D48']
  if (color === '#0284C7') return ['#0284C7', '#4338CA']
  if (color === '#0EA5E9') return ['#0EA5E9', '#4F46E5']
  if (color === '#818CF8') return ['#818CF8', '#6366F1']
  if (color === '#6366F1') return ['#6366F1', '#4F46E5']
  if (color === '#4F46E5') return ['#4F46E5', '#4338CA']
  return ['#38BDF8', '#4F46E5']
}

export function Pie3DRing(props) {
  const id = svgId(useId())
  const { cx, cy, fill = '#38BDF8' } = props
  const [start, end] = getPieForegroundColors(fill)

  return (
    <g>
      <Sector {...props} cy={cy + 4} fill={getPieBaseColor(fill)} stroke="none" />
      <defs>
        <linearGradient id={`pie-front-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={start} />
          <stop offset="100%" stopColor={end} />
        </linearGradient>
        <filter id={`pie-shadow-${id}`} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="2" floodColor={fill} floodOpacity="0.3" />
        </filter>
      </defs>
      <Sector
        {...props}
        cx={cx}
        cy={cy}
        fill={`url(#pie-front-${id})`}
        fillOpacity={1}
        stroke="none"
        filter={`url(#pie-shadow-${id})`}
      />
    </g>
  )
}

export function ChartGlowDefs({ id }) {
  return (
    <defs>
      <filter id={id} x="-20%" y="-30%" width="140%" height="160%">
        <feGaussianBlur stdDeviation="3" result="blur" />
        <feColorMatrix in="blur" type="matrix" values="0 0 0 0 0.22 0 0 0 0 0.55 0 0 0 0 0.95 0 0 0 0.55 0" result="glow" />
        <feMerge>
          <feMergeNode in="glow" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  )
}
