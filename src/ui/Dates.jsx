import { useEffect, useRef } from 'react'
import C from '../lib/core'

/* the first and last day of a ready-made period */
export function range(book, span, own) {
  const now = C.today(), ym = now.slice(0, 7), y = +now.slice(0, 4)
  if (span === 'now') return { from: ym + '-01', to: now }
  if (span === 'last') { const m = C.addMonth(ym, -1); return { from: m + '-01', to: C.monthEnd(m) } }
  if (span === 'quarter') { const s = C.periodStart(now, 'quarter'); return { from: s, to: C.monthEnd(C.addMonth(s.slice(0, 7), 2)) } }
  if (span === 'year') return { from: y + '-01-01', to: y + '-12-31' }
  if (span === 'lastyear') return { from: y - 1 + '-01-01', to: y - 1 + '-12-31' }
  if (span === 'fy') { const s = +now.slice(5, 7) >= 7 ? y : y - 1; return { from: s + '-07-01', to: s + 1 + '-06-30' } }
  if (span === 'all') { const p = book.posted, end = p.at(-1)?.date || now; return { from: p[0]?.date || ym + '-01', to: end > now ? end : now } }
  if (span === 'own') return own
  return { from: ym + '-01', to: C.monthEnd(ym) }
}

/* ready-made periods, or any two dates */
export function Dates({ f, setF, spans, one }) {
  const strip = useRef()
  useEffect(() => { const s = strip.current, c = s.querySelector('[aria-pressed=true]'); if (c) s.scrollLeft = c.offsetLeft - s.offsetLeft - (s.clientWidth - c.offsetWidth) / 2 }, [f.span])
  return <>
    <div ref={strip} className="strip spans" role="group" aria-label="Dates">{spans.map(([k, n]) => <button key={k} className="chip" data-span={k} aria-pressed={f.span === k} onClick={() => setF({ ...f, span: k })}>{n}</button>)}</div>
    {f.span === 'own' && <div className="two">{!one && <label>From<input type="date" id="r-from" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>}<label>{one ? 'As on' : 'To'}<input type="date" id="r-to" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value, ...(one && { from: e.target.value.slice(0, 7) + '-01' }) })} /></label></div>}
  </>
}
