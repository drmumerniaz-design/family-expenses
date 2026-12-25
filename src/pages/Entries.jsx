import { useMemo, useState } from 'react'
import { rs } from '../lib/books'
import { AccountOptions, Days } from './ui'

const NONE = { q: '', month: '', acc: '', kind: '', by: '' }
export default function Entries({ app }) {
  const { book, names } = app
  const [f, setF] = useState(NONE), [shown, setShown] = useState(60)
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setShown(60) }
  const list = useMemo(() => {
    const q = f.q.trim().toLowerCase(), amt = q.replace(/,/g, '')
    return book.all.filter((e) => (f.kind === 'void' ? e.void : !e.void && (!f.kind || e.kind === f.kind)) && (!f.month || e.date.startsWith(f.month)) &&
      (!f.acc || e.dr === f.acc || e.cr === f.acc) && (!f.by || e.by === f.by) &&
      (!q || [e.description, book.acc[e.dr].name, book.acc[e.cr].name].some((s) => s.toLowerCase().includes(q)) || (/^[\d.]+$/.test(amt) && String(e.p / 100).startsWith(amt))))
  }, [book, f])
  const sum = (k) => list.filter((e) => e.kind === k && !e.broken).reduce((s, e) => s + e.p, 0), spent = sum('expense'), got = sum('income')
  return (
    <section className="stack">
      <h2>Entries</h2>
      <div className="card two">
        <label>Search<input id="q" type="search" placeholder="Details or amount" value={f.q} onChange={set('q')} /></label>
        <label>Month<input type="month" value={f.month} onChange={set('month')} /></label>
        <label>Head or account<select value={f.acc} onChange={set('acc')}><option value="">All</option><AccountOptions book={book} types={['asset', 'liability', 'income', 'expense']} all /></select></label>
        <label>Entered by<select value={f.by} onChange={set('by')}><option value="">Everyone</option>{Object.entries(names).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        <label>Show<select id="q-kind" value={f.kind} onChange={set('kind')}><option value="">All entries</option><option value="expense">Spent</option><option value="income">Received</option><option value="transfer">Moved</option><option value="void">Voided</option></select></label>
      </div>
      <div className="card" id="q-list">
        <div className="row between"><b id="q-sum">{list.length} {list.length === 1 ? 'entry' : 'entries'}{spent > 0 && `, Rs ${rs(spent)} spent`}{got > 0 && `, Rs ${rs(got)} received`}</b><button className="link" onClick={() => setF(NONE)}>Clear filters</button></div>
        <Days app={app} list={list.slice(0, shown)} />
        {!list.length && <p className="soft">No entries match.</p>}
        {list.length > shown && <button onClick={() => setShown(shown + 100)}>Show more</button>}
      </div>
    </section>
  )
}
