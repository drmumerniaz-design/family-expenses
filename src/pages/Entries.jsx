import { useMemo, useState } from 'react'
import C from '../lib/core'
import { rs } from '../lib/books'
import { shape, short } from '../lib/view'
import { Finder } from '../ui/Choose'
import { Icon } from '../ui/Icon'
import { Days } from '../ui/Lists'
import { MonthSheet, Top } from '../ui/Top'

const NONE = { q: '', month: '', acc: '', kind: '' }, EVERY = ['asset', 'liability', 'income', 'expense']
const KINDS = [['', 'All'], ['expense', 'Spent'], ['income', 'Received'], ['dues', 'Dues and advances'], ['transfer', 'Moved'], ['journal', 'Journal'], ['void', 'Voided']]
const group = (k) => (['due', 'receive', 'advance'].includes(k) ? 'dues' : k)

/* Every entry, found by words, amount, month, account or kind */
export default function Entries({ app }) {
  const { book, kept } = app
  const [f, set] = useState({ ...NONE, ...kept.entries }), [shown, setShown] = useState(60), [open, setOpen] = useState(null)
  const setF = (change) => { const next = { ...f, ...change }; kept.entries = next; set(next); setShown(60) }
  const list = useMemo(() => {
    const q = f.q.trim().toLowerCase(), amt = q.replace(/,/g, '')
    return book.all.filter((e) => (f.kind === 'void' ? e.void : !e.void && (!f.kind || group(shape(book, e).kind) === f.kind)) && (!f.month || e.date.startsWith(f.month)) &&
      (!f.acc || e.dr === f.acc || e.cr === f.acc) &&
      (!q || [e.description, book.acc[e.dr].name, book.acc[e.cr].name].some((s) => s.toLowerCase().includes(q)) || (/^[\d.]+$/.test(amt) && String(e.p / 100).startsWith(amt))))
  }, [book, f])
  /* a refund or other reversed entry takes back what was spent or received, as everywhere else */
  const net = (type, side) => list.reduce((s, e) => s + (e.broken || e.void ? 0 : ((book.acc[e.dr].type === type) - (book.acc[e.cr].type === type)) * side * e.p), 0), spent = net('expense', 1), got = net('income', -1)
  const some = f.q || f.month || f.acc || f.kind, acc = book.acc[f.acc]
  return <>
    <Top app={app} title="Entries" />
    <div className="filters">
      <label className="search"><Icon n="magnifying-glass" size={18} /><input id="q" type="search" aria-label="Search entries" placeholder="Search details, head or amount" value={f.q} onChange={(e) => setF({ q: e.target.value })} enterKeyHint="search" /></label>
      <div className="strip">
        <button className="chip" id="q-month" aria-pressed={!!f.month} onClick={() => setOpen('month')}>{f.month ? C.monthName(f.month, 'short') : 'Any month'}<Icon n="caret-down" size={12} /></button>
        <button className="chip" id="q-acc" aria-pressed={!!f.acc} onClick={() => setOpen('acc')}>{acc ? short(acc.name) : 'Any account'}<Icon n="caret-down" size={12} /></button>
        <span className="bar-v" />
        {KINDS.map(([k, n]) => <button key={k} className="chip" data-kind={k || 'all'} aria-pressed={f.kind === k} onClick={() => setF({ kind: k })}>{n}</button>)}
      </div>
    </div>
    <section className="panel" id="q-list">
      <div className="tally" id="q-sum"><p><b className="num">{list.length.toLocaleString('en-US')}</b> {list.length === 1 ? 'entry' : 'entries'}</p>{spent !== 0 && <p><b className="num">{rs(spent)}</b> spent</p>}{got !== 0 && <p><b className="num">{rs(got)}</b> received</p>}{some && <button className="link" id="q-clear" onClick={() => setF(NONE)}>Clear filters</button>}</div>
      <Days app={app} list={list.slice(0, shown)} totals />
      {!list.length && <p className="soft">{some ? 'No entries match.' : 'No entries yet. Tap the plus button to add the first one.'}</p>}
      {list.length > shown && <button className="btn" onClick={() => setShown(shown + 100)}>Show more</button>}
    </section>
    {open === 'month' && <MonthSheet any book={book} value={f.month} onPick={(month) => { setF({ month }); setOpen(null) }} onClose={() => setOpen(null)} />}
    {open === 'acc' && <Finder book={book} title="Head or account" types={EVERY} list={EVERY.flatMap((t) => C.byType(book, t))} value={f.acc} none={f.acc && 'Any account'} onPick={(acc) => setF({ acc })} onClose={() => setOpen(null)} />}
  </>
}
