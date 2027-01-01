import { useState } from 'react'
import C from '../lib/core'
import { monthOnly } from '../lib/view'
import { Icon } from './Icon'
import { Sheet } from './Sheet'

/* The heading of every screen. Inner screens get a back button; the main ones get the books check and settings. */
export function Top({ app, title, sub, back, children }) {
  return (
    <header className={'top' + (back ? ' inner' : '')}>
      {back && <button className="round" aria-label="Back" onClick={() => app.back()}><Icon n="caret-left" size={20} /></button>}
      <div className="title"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children}
      {!back && <div className="tools"><CheckButton app={app} /><SettingsButton app={app} /></div>}
    </header>
  )
}
export function CheckButton({ app, wide }) {
  const n = app.review.length, say = n ? `${n} to review` : 'all clear'
  return <button className={wide ? 'side' : 'round'} id={wide ? 'check-wide' : 'check'} aria-label={'Books check: ' + say} onClick={app.openCheck}><Icon n={n ? 'warning-circle' : 'seal-check'} size={22} />{wide && <span>Books check</span>}{n > 0 && <b className="count">{n}</b>}</button>
}
export function SettingsButton({ app, wide }) {
  return <button className={wide ? 'side' : 'round me'} id={wide ? 'settings-wide' : 'settings'} aria-label="Backup and settings" onClick={() => app.open('settings')}>{wide ? <><Icon n="gear-six" size={22} /><span>Backup and settings</span></> : app.rows.name.trim()[0].toUpperCase()}</button>
}

/* One of a few choices, side by side */
export function Segments({ value, options, onChange, label, id }) {
  return <div className="seg" role="group" aria-label={label} id={id}>{options.map(([k, n]) => <button key={k} type="button" data-k={k} aria-pressed={value === k} onClick={() => onChange(k)}>{n}</button>)}</div>
}

/* A year of months to choose from. Dots mark the months that hold entries. */
export function MonthSheet({ book, value, onPick, onClose, any }) {
  const now = C.today().slice(0, 7), [y, setY] = useState(+(value || now).slice(0, 4)), used = new Set(book.posted.map((e) => e.date.slice(0, 7)))
  return (
    <Sheet title="Choose a month" light onClose={onClose}>
      <div className="year"><button type="button" className="round" aria-label="Previous year" onClick={() => setY(y - 1)}><Icon n="caret-left" size={18} /></button><b>{y}</b><button type="button" className="round" aria-label="Next year" onClick={() => setY(y + 1)}><Icon n="caret-right" size={18} /></button></div>
      <div className="months">{Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`).map((ym) => (
        <button key={ym} type="button" className={used.has(ym) ? 'used' : ''} aria-pressed={ym === value} aria-current={ym === now ? 'date' : undefined} onClick={() => onPick(ym)}>{monthOnly(ym, 'short')}</button>))}</div>
      {any && value && <button type="button" className="btn" onClick={() => onPick('')}>All months</button>}
    </Sheet>
  )
}
