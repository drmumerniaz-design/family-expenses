import { memo } from 'react'

/* Fine interlaced lines, as engraved on a banknote. Each person's rosette has its own shape, drawn from the name. */
function ring(c, r, petals, depth, lines) {
  let d = ''
  for (let k = 0; k < lines; k++) {
    const turn = (k / lines) * 2 * Math.PI
    for (let i = 0; i <= 220; i++) {
      const t = (i / 220) * 2 * Math.PI, q = r * (1 + depth * Math.sin(petals * t + turn))
      d += `${i ? 'L' : 'M'}${(c + q * Math.cos(t)).toFixed(1)} ${(c + q * Math.sin(t)).toFixed(1)}`
    }
    d += 'Z'
  }
  return d
}
function braid(y, height, waves, lines) {
  let d = ''
  for (let k = 0; k < lines; k++) for (let x = 0; x <= 600; x += 5) d += `${x ? 'L' : 'M'}${x} ${(y + height * Math.sin((x / 600) * waves * 2 * Math.PI + (k / lines) * 2 * Math.PI)).toFixed(1)}`
  return d
}

export const Rosette = memo(function Rosette({ seed = '', className = '' }) {
  let h = 7
  for (const ch of seed.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) % 9973
  const petals = 9 + (h % 6), inner = 7 + (h % 5)
  return (
    <svg className={'rosette ' + className} viewBox="0 0 200 200" fill="none" stroke="currentColor" strokeWidth=".7" aria-hidden="true">
      <path d={ring(100, 76, petals, 0.25, 14)} /><path d={ring(100, 41, inner, 0.33, 10)} /><path d={ring(100, 14, 5, 0.3, 6)} />
    </svg>
  )
})
export const Braid = memo(function Braid({ className = '' }) {
  return <svg className={'braid ' + className} viewBox="0 0 600 24" preserveAspectRatio="none" fill="none" stroke="currentColor" strokeWidth=".7" aria-hidden="true"><path vectorEffect="non-scaling-stroke" d={braid(12, 10, 13, 9)} /></svg>
})

/* The mark of the app: a T-account with both sides level */
export function Mark({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M12 17H52M32 17V50" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <path d="M14 29H23M14 40H23M41 29H50M41 40H50" stroke="var(--mark, #f2b632)" strokeWidth="5" strokeLinecap="round" />
    </svg>
  )
}
