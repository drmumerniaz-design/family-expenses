import { useState } from 'react'
import C from '../lib/core'
import { fileName, nice, saveExcel } from '../lib/books'
import { AccountOptions, Table } from './ui'

const KINDS = { summary: 'Summary', ie: 'Income and expenditure', ledger: 'Ledger statement', months: 'Month by month', trial: 'Trial balance', sheet: 'Balance sheet', dues: 'Outstanding and prepaid', journal: 'Journal, every entry' }
const atDate = (k) => k === 'trial' || k === 'sheet' || k === 'ie'

function range(book, span, own) {
  const now = C.today(), ym = now.slice(0, 7), y = +now.slice(0, 4)
  if (span === 'last') { const m = C.addMonth(ym, -1); return { from: m + '-01', to: C.monthEnd(m) } }
  if (span === 'year') return { from: y + '-01-01', to: y + '-12-31' }
  if (span === 'fy') { const s = +now.slice(5, 7) >= 7 ? y : y - 1; return { from: s + '-07-01', to: s + 1 + '-06-30' } }
  if (span === 'all') { const p = book.posted, end = p.at(-1)?.date || now; return { from: p[0]?.date || ym + '-01', to: end > now ? end : now } }
  if (span === 'own') return own
  return { from: ym + '-01', to: C.monthEnd(ym) }
}

export default function Reports({ app, start }) {
  const { book, rows, toast } = app, now = C.today()
  const [f, setF] = useState({ kind: start?.account ? 'ledger' : 'summary', account: start?.account || C.byType(book, 'asset')[0]?.id || '', span: start?.dates ? 'own' : start?.account ? 'all' : 'month', from: start?.dates?.from || now.slice(0, 7) + '-01', to: start?.dates?.to || now })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const r = range(book, f.span, f), ok = C.okDate(r.from) && C.okDate(r.to) && r.from <= r.to
  const to = atDate(f.kind) && r.to > now ? now : r.to
  const title = KINDS[f.kind] + (f.kind === 'ledger' ? ': ' + (book.acc[f.account] ? C.tag(book.acc[f.account]) : '') : '')
  const sub = ok ? (atDate(f.kind) ? 'As on ' + nice(to) : `${nice(r.from)} to ${nice(to)}`) : ''
  const tables = ok ? C.report(book, f.kind, { from: r.from, to, account: f.account }) : []
  const excel = () => saveExcel(`${fileName(rows.name)}_${fileName(title)}_${atDate(f.kind) ? 'as_on_' + to : r.from + '_to_' + to}.xlsx`, [{ tab: title, title, sub, tables }]).catch(() => toast('Could not make the Excel file. Check the connection and try again.'))
  return (
    <section className="stack">
      <h2>Reports</h2>
      <div className="card stack">
        <div className="two">
          <label>Report<select id="r-kind" value={f.kind} onChange={set('kind')}>{Object.entries(KINDS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          {f.kind === 'ledger' && <label>Head or account<select id="r-acc" value={f.account} onChange={set('account')}><AccountOptions book={book} types={['asset', 'liability', 'income', 'expense']} all /></select></label>}
          <label>Dates<select id="r-span" value={f.span} onChange={set('span')}><option value="month">This month</option><option value="last">Last month</option><option value="year">This calendar year</option><option value="fy">Financial year (July to June)</option><option value="all">Everything</option><option value="own">Choose dates</option></select></label>
        </div>
        {f.span === 'own' && <div className="two"><label>From<input type="date" value={f.from} onChange={set('from')} /></label><label>To<input type="date" value={f.to} onChange={set('to')} /></label></div>}
        <button className="main" id="r-xls" disabled={!ok} onClick={excel}>Download this report in Excel</button>
      </div>
      <div className="card" id="r-out">{ok ? <><h2>{title}</h2><p className="soft">{sub}, in rupees</p>{tables.map((t) => <Table key={t.name} t={t} />)}</> : <p>Choose a From date and a To date after it.</p>}</div>
    </section>
  )
}

export function fullExcel(book, name) {
  const p = book.posted, now = C.today(), from = p[0]?.date || now, end = p.at(-1)?.date || now, to = end > now ? end : now, used = C.totals(book, '', '')
  const one = (kind, name, account) => ({ tab: account ? C.tag(book.acc[account]) : name, title: name, sub: atDate(kind) ? 'As on ' + to : `${from} to ${to}`, tables: C.report(book, kind, { from, to, account }) })
  return saveExcel(`Expenses_${fileName(name)}_full_${now}.xlsx`, [...['summary', 'ie', 'months', 'trial', 'sheet', 'dues', 'journal'].map((k) => one(k, KINDS[k])),
    ...Object.values(book.acc).filter((a) => used[a.id]).map((a) => one('ledger', 'Ledger: ' + C.tag(a), a.id))])
}
