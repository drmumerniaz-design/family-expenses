import C from '../lib/core'
import { nice, rs } from '../lib/books'
import { dayName, describe, shortDay } from '../lib/view'
import { Tile } from './Icon'

/* One entry. The whole line opens it. dated: say the day on the line, for lists without day headings. */
export function Item({ e, app, dated }) {
  const { book, openEntry } = app, x = describe(book, e)
  return (
    <button className={'line item' + (e.void ? ' void' : '')} onClick={() => openEntry(e)}>
      <Tile look={x} />
      <span className="what"><b>{x.title}</b><small>{x.line}</small></span>
      <span className="much"><span className="num">{x.plus ? '+' : ''}{rs(e.p)}</span>{(dated || e.void || x.word) && <small>{dated ? shortDay(e.date) : e.void ? 'voided' : x.word}</small>}</span>
    </button>
  )
}

/* Entries under their dates, newest first, with what was spent that day */
export function Days({ list, app, totals }) {
  const { book } = app, days = []
  for (const e of list) { if (days.at(-1)?.date !== e.date) days.push({ date: e.date, rows: [] }); days.at(-1).rows.push(e) }
  return days.map(({ date, rows }) => {
    const spent = totals ? rows.reduce((s, e) => s + (e.void || e.broken ? 0 : (book.acc[e.dr].type === 'expense' ? e.p : 0) - (book.acc[e.cr].type === 'expense' ? e.p : 0)), 0) : 0
    return (
      <section key={date} className="day"><h2><span>{dayName(date)}</span>{spent !== 0 && <span className="num">{rs(spent)} spent</span>}</h2>
        {rows.map((e) => <Item key={e.id} e={e} app={app} />)}</section>)
  })
}

const isNum = (c) => c && typeof c === 'object'
const show = (c) => (isNum(c) ? ('p' in c ? rs(c.p) : (c.pct * 100).toFixed(2) + '%') : c)
const code = (c) => { const m = typeof c === 'string' && c.match(/^(\d{4}) (.+)$/); return m ? <><span className="code">{m[1]}</span> {m[2]}</> : c }

/* A report table, drawn from the same rows that go to Excel. under: the heading above it, which the table's own name need not repeat; inner: that heading is the page's own. */
export function Table({ t, under, inner }) {
  const right = t.head.map((_, i) => t.rows.some(([c]) => isNum(c[i]))), many = t.head.length, name = t.name.replace(/\d{4}-\d\d-\d\d/g, nice)
  const own = under && name.startsWith(under) ? name.slice(under.length).replace(/^[:,]\s*/, '') : null, none = t.rows.length === 1 && t.rows[0][1] === 'total' && t.rows[0][0].every((c) => !isNum(c) || c.p === 0)
  const H = inner ? 'h2' : 'h3', title = own === null ? <H>{name}</H> : own && !own.startsWith('closed to ') && <p className="soft">{own[0].toUpperCase() + own.slice(1)}.</p> // the closing date is already given above the dates
  if (none && many > 2) return <section className="report">{title}<p className="soft">None in this period.</p></section>
  return (
    <section className="report">
      {title}
      <div className="scroll" tabIndex={many > 5 ? 0 : undefined}><table className={many > 5 ? 'wide' : many > 3 ? 'snug' : ''}>
        <thead><tr>{t.head.map((h, i) => <th key={i} scope="col" className={right[i] ? 'r' : ''}>{h || <span className="sr">Item</span>}</th>)}</tr></thead>
        <tbody>{t.rows.map(([c, k], r) => <tr key={r} className={k || ''}>{c.map((x, i) => <td key={i} className={right[i] ? 'r' + (isNum(x) && x.p < 0 ? ' red' : '') : C.isDate(x) ? 'd' : ''}>{i ? show(x) : code(show(x))}</td>)}</tr>)}</tbody>
      </table></div>
    </section>
  )
}

/* The trial balance on the home screen: every ledger, its balance on the debit or the credit side */
export function TrialBalance({ app, on }) {
  const { book, openLedger, open } = app, all = C.position(book, on)
  const groups = ['asset', 'liability', 'equity', 'income', 'expense'].map((type) => ({ type, rows: all.filter((x) => x.a.type === type) })).filter((g) => g.rows.length)
  const dr = all.reduce((s, x) => s + Math.max(x.v, 0), 0), cr = all.reduce((s, x) => s + Math.max(-x.v, 0), 0)
  return <>
    <div className="scroll"><table className="tb">
      <thead><tr><th scope="col">Ledger</th><th scope="col" className="r">Debit</th><th scope="col" className="r">Credit</th></tr></thead>
      {groups.map((g) => (
        <tbody key={g.type}><tr className="group"><th scope="rowgroup" colSpan={3}><i className={'dot ' + g.type} />{C.TYPES[g.type].many}</th></tr>
          {g.rows.map(({ a, v }) => (
            <tr key={a.id}>
              <td><button className="ledger" onClick={() => (a.id === C.SURPLUS ? open('report', { kind: 'ie' }) : openLedger(a.id))}><span className="code">{a.code}</span> {a.name}</button></td>
              <td className="r">{v > 0 ? rs(v) : ''}</td><td className="r">{v < 0 ? rs(-v) : ''}</td>
            </tr>))}
        </tbody>))}
      <tfoot><tr className="total"><td>Total</td><td className="r">{rs(dr)}</td><td className="r">{rs(cr)}</td></tr></tfoot>
    </table></div>
    <p className={dr === cr ? 'agree' : 'err'} id="d-check">{dr === cr ? 'Balanced: debits equal credits.' : 'Not balanced. Open the books check.'}</p>
  </>
}

/* The journal in its written form: debit first, credit set in below it, details in brackets */
export function Journal({ app, from, to }) {
  const { book, openEntry } = app, list = book.posted.filter((e) => e.date >= from && e.date <= to)
  return (
    <div className="journal">
      {list.map((e) => (
        <button key={e.id} className="jv" disabled={e.opening} onClick={() => openEntry(book.all.find((x) => x.id === e.id))}>
          <small>{e.date.split('-').reverse().join('/')}</small>
          <span>{C.tag(book.acc[e.dr])}</span><span className="num">{rs(e.p)}</span><span />
          <span className="to">To {C.tag(book.acc[e.cr])}</span><span /><span className="num">{rs(e.p)}</span>
          {e.description && <em>({e.description})</em>}
        </button>))}
      {!list.length && <p className="soft">No entries between these dates.</p>}
    </div>
  )
}
