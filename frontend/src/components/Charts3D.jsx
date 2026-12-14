import { useId } from 'react'
import { Sector } from 'recharts'

function svgId(id) {
  return id.replace(/:/g, '')
}

export function Bar3DVertical({ x, y, width, height, fill = '#38BDF8' }) {
  const id = svgId(useId())
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  const depth = Math.min(7, width * 0.18, height * 0.2)

  return (
    <g>
      <defs>
        <linearGradient id={`bar-front-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="35%" stopColor={fill} stopOpacity="1" />
          <stop offset="100%" stopColor={fill} stopOpacity="0.78" />
        </linearGradient>
      </defs>
      <rect x={x + 2} y={y + 3} width={width} height={height} rx="2" fill="#020617" opacity="0.14" />
      <path d={`M${x},${y} L${x + depth},${y - depth} L${x + width + depth},${y - depth} L${x + width},${y} Z`} fill="#fff" opacity="0.28" />
      <path d={`M${x + width},${y} L${x + width + depth},${y - depth} L${x + width + depth},${y + height - depth} L${x + width},${y + height} Z`} fill="#020617" opacity="0.28" />
      <rect x={x} y={y} width={Math.max(0, width - depth)} height={height} rx="2" fill={`url(#bar-front-${id})`} />
    </g>
  )
}

export function Bar3DHorizontal({ x, y, width, height, fill = '#38BDF8' }) {
  const id = svgId(useId())
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null
  const depth = Math.min(6, height * 0.22, width * 0.08)

  return (
    <g>
      <defs>
        <linearGradient id={`bar-side-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="100%" stopColor={fill} stopOpacity="0.82" />
        </linearGradient>
      </defs>
      <rect x={x + 2} y={y + 2} width={width} height={height} rx={height / 2} fill="#020617" opacity="0.13" />
      <path d={`M${x},${y + depth} L${x + depth},${y} L${x + width + depth},${y} L${x + width},${y + depth} Z`} fill="#fff" opacity="0.28" />
      <path d={`M${x + width},${y + depth} L${x + width + depth},${y} L${x + width + depth},${y + height - depth} L${x + width},${y + height} Z`} fill="#020617" opacity="0.24" />
      <rect x={x} y={y + depth} width={width} height={Math.max(1, height - depth)} rx={Math.max(1, (height - depth) / 2)} fill={`url(#bar-side-${id})`} />
    </g>
  )
}

export function Pie3DRing(props) {
  const id = svgId(useId())
  const { cx, cy, fill = '#38BDF8' } = props
  return (
    <g>
      <Sector {...props} cy={cy + 6} fill="#020617" opacity={0.28} />
      <defs>
        <linearGradient id={`pie-gloss-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="55%" stopColor={fill} />
          <stop offset="100%" stopColor={fill} stopOpacity="0.78" />
        </linearGradient>
      </defs>
      <Sector {...props} cx={cx} cy={cy} fill={`url(#pie-gloss-${id})`} stroke="#fff" strokeOpacity="0.2" />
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
