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

export function Bar3DVertical({ x, y, width, height, fill, theme = 'dark' }) {
  const id = svgId(useId())
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  const isAlert = String(fill || '').toUpperCase() === '#F43F5E'
  const palette = isAlert
    ? { start: '#F43F5E', end: '#E11D48', cap: '#FB7185', bevel: '#9F1239', shadow: '#F43F5E' }
    : getBarPalette(theme)
  const { start, end, cap, bevel, shadow } = palette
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

function getPieBevelColor(fill) {
  const color = String(fill || '').toUpperCase()
  if (color === '#10B981') return '#6EE7B7'
  if (color === '#F43F5E') return '#FDA4AF'
  if (color === '#0284C7' || color === '#0EA5E9') return '#7DD3FC'
  if (color === '#818CF8' || color === '#6366F1' || color === '#4F46E5') return '#A5B4FC'
  return '#7DD3FC'
}

function getOuterArcPath(cx, cy, radius, startAngle, endAngle) {
  const toPoint = (angle) => {
    const radians = (angle * Math.PI) / 180
    return [cx + radius * Math.cos(radians), cy + radius * Math.sin(radians)]
  }
  const [startX, startY] = toPoint(startAngle)
  const [endX, endY] = toPoint(endAngle)
  const angleSpan = Math.abs(endAngle - startAngle)
  const sweep = endAngle >= startAngle ? 1 : 0
  const arc = `A${radius},${radius} 0`

  if (angleSpan >= 359.999) {
    const [middleX, middleY] = toPoint(startAngle + (sweep ? 180 : -180))
    return `M${startX},${startY} ${arc} 1,${sweep} ${middleX},${middleY} ${arc} 1,${sweep} ${endX},${endY}`
  }

  return `M${startX},${startY} ${arc} ${angleSpan > 180 ? 1 : 0},${sweep} ${endX},${endY}`
}

export function Pie3DRing(props) {
  const id = svgId(useId())
  const { cx, cy, fill = '#38BDF8', startAngle, endAngle, outerRadius } = props
  const [start, end] = getPieForegroundColors(fill)
  const bevel = getPieBevelColor(fill)
  const squash = 0.64
  const transform = `translate(0 ${cy * (1 - squash)}) scale(1 ${squash})`
  const outerRim = getOuterArcPath(cx, cy, outerRadius, startAngle, endAngle)

  return (
    <g transform={transform}>
      {[12, 10, 8, 6, 4, 2].map((offset) => (
        <Sector
          {...props}
          key={offset}
          cy={cy + offset}
          fill={getPieBaseColor(fill)}
          fillOpacity={1}
          stroke="none"
        />
      ))}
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
      <path d={outerRim} fill="none" stroke={bevel} strokeWidth="1.25" strokeLinecap="round" />
    </g>
  )
}

export function Pie3DLabel({ x, y, cy, name, value }) {
  const label = name ?? value
  const labelY = cy + (y - cy) * 0.64
  return (
    <text
      x={x}
      y={labelY}
      textAnchor="middle"
      fill="currentColor"
      className="text-[10px] font-medium"
    >
      {label}
    </text>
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
