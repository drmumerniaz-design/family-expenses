import { ICONS } from './icons'
import { faceOf, toneOf } from '../lib/view'

export function Icon({ n, size = 24, label }) {
  const [line, area] = ICONS[n]
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 256 256" fill="currentColor" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {area && <path d={area} opacity=".2" />}<path d={line} />
    </svg>
  )
}

/* The tile beside every head, account and entry. Its colour is the class: asset, liability, income, expense, capital. */
export function Tile({ book, a, look, size = 40 }) {
  const { icon, letter, tone } = look || { ...faceOf(book, a), tone: toneOf(a) }
  return <span className={`tile ${tone}`} style={{ '--s': size + 'px' }} aria-hidden="true">{icon ? <Icon n={icon} size={Math.round(size * 0.55)} /> : letter?.toUpperCase()}</span>
}
