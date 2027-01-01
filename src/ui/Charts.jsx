import { useLayoutEffect, useRef, useState } from 'react'
import C from '../lib/core'
import { nice, rs } from '../lib/books'
import { monthOnly, monthly, pace } from '../lib/view'

/* the real width of the element, so a chart is drawn at its true size */
function useWidth() {
  const ref = useRef(), [w, setW] = useState(0)
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    o.observe(ref.current); setW(ref.current.clientWidth)
    return () => o.disconnect()
  }, [])
  return [ref, w]
}

/* Received and spent for the last months. Each month is a button that opens it. */
export function MonthBars({ book, month, last, onPick, only, named, n = 6 }) {
  const list = monthly(book, last, n, only), top = Math.max(1, ...list.flatMap((m) => [m.received || 0, m.spent]))
  const bar = (v, cls) => <i className={cls} style={{ height: v > 0 ? `max(3px, ${(v / top) * 100}%)` : 0 }} />
  const bars = (
    <div className={'bars' + (list.some((m) => m.received || m.spent) ? '' : ' flat')} role="group" aria-label="Last months">
      {list.map((m) => { const short = monthOnly(m.ym, 'short'), say = `${short} ${m.ym.slice(0, 4)}: ${only ? '' : `received ${rs(m.received)}, `}spent ${rs(m.spent)}`; return (
        <button key={m.ym} aria-current={m.ym === month || undefined} disabled={!onPick} onClick={() => onPick?.(m.ym)} title={say} aria-label={say}>
          <span className="pair">{!only && bar(m.received, 'in')}{bar(m.spent, 'out')}</span><small>{short}</small>
        </button>) })}
    </div>)
  return named ? <div>{bars}<p className="legend"><span><i className="dot income" />Received</span><span><i className="dot expense" />Spent</span></p></div> : bars
}

const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')

/* A chart that answers a finger or the mouse: finds the nearest of the given positions (0 to 1) along its width */
function usePoint(xs) {
  const [at, setAt] = useState(null)
  const on = (e) => {
    const b = e.currentTarget.getBoundingClientRect(), f = (e.clientX - b.left) / b.width
    setAt(xs.reduce((best, x, i) => (Math.abs(x - f) < Math.abs(xs[best] - f) ? i : best), 0))
  }
  return [at, { onPointerMove: on, onPointerDown: on, onPointerLeave: () => setAt(null), onPointerCancel: () => setAt(null) }]
}

/* Spending added up through the month, against the month before */
export function Pace({ book, month }) {
  const before = C.addMonth(month, -1), a = pace(book, month), b = pace(book, before), days = Math.max(+C.monthEnd(month).slice(8), +C.monthEnd(before).slice(8))
  const xs = Array.from({ length: days }, (_, i) => i / (days - 1)), [ref, w] = useWidth(), [at, touch] = usePoint(xs)
  const h = 120, top = Math.max(1, a.at(-1) || 0, b.at(-1) || 0), x = (i) => 6 + xs[i] * (w - 12), y = (v) => h - 8 - (Math.max(0, v) / top) * (h - 20)
  const day = at ?? Math.max(0, a.length - 1), reached = day < a.length, now = reached ? a[day] : a.at(-1) ?? 0, then = b[Math.min(day, b.length - 1)] ?? 0
  return (
    <div className="pace" id="h-pace">
      <p>By day {day + 1}: {reached && <><b className="num">{rs(now)}</b> spent in {monthOnly(month)}, </>}<span className="num">{rs(then)}</span> in {monthOnly(before)}.</p>
      <div ref={ref} className="plot" {...touch}>
        {w > 0 && <svg width={w} height={h} role="img" aria-label={`Spending added up day by day, ${monthOnly(month)} against ${monthOnly(before)}`}>
          <path className="axis" d={`M0 ${h - 7.5}H${w}`} />
          {b.length > 0 && <path className="then" d={path(b.map((v, i) => [x(i), y(v)]))} />}
          {a.length > 0 && <path className="now" d={path(a.map((v, i) => [x(i), y(v)]))} />}
          {at !== null && <path className="hair" d={`M${x(at)} 4V${h - 8}`} />}
          {b.length > 0 && at !== null && <circle className="then" cx={x(Math.min(at, b.length - 1))} cy={y(then)} r="4" />}
          {a.length > 0 && <circle className="now" cx={x(Math.min(day, a.length - 1))} cy={y(now)} r="4.5" />}
        </svg>}
      </div>
      <p className="legend"><span><i className="now" />{monthOnly(month)}</span><span><i className="then" />{monthOnly(before)}</span></p>
    </div>
  )
}

/* The balance of one account over time, a step at every entry */
export function BalanceLine({ points, tone }) {
  const days = (d) => Date.parse(d + 'T00:00:00Z') / 864e5, from = days(points[0].date), span = days(points.at(-1).date) - from || 1
  const xs = points.map((p) => (days(p.date) - from) / span), [ref, w] = useWidth(), [at, touch] = usePoint(xs)
  const h = 92, vs = points.map((p) => p.v), hi = Math.max(0, ...vs), lo = Math.min(0, ...vs), x = (i) => 6 + xs[i] * (w - 12), y = (v) => 8 + ((hi - v) / (hi - lo || 1)) * (h - 16)
  const steps = points.flatMap((p, i) => (i ? [[x(i), y(points[i - 1].v)], [x(i), y(p.v)]] : [[x(0), y(p.v)]])), k = at ?? points.length - 1
  return (
    <div className={'balance ' + tone}>
      <div ref={ref} className="plot" {...touch}>
        {w > 0 && <svg width={w} height={h} role="img" aria-label={`Balance from ${nice(points[0].date)} to ${nice(points.at(-1).date)}`}>
          <path className="fill" d={`${path(steps)}L${x(points.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} /><path className="axis" d={`M0 ${y(0)}H${w}`} /><path className="now" d={path(steps)} />
          {at !== null && <path className="hair" d={`M${x(at)} 2V${h - 2}`} />}<circle className="now" cx={x(k)} cy={y(points[k].v)} r="4.5" />
        </svg>}
      </div>
      <p className="soft">{nice(points[k].date)}: <b className="num">{rs(points[k].v)}</b></p>
    </div>
  )
}
