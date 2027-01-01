import { useState } from 'react'
import C from '../lib/core'
import { fileName, nice, saveExcel } from '../lib/books'
import { MonthBars } from '../ui/Charts'
import { Finder } from '../ui/Choose'
import { Dates, range } from '../ui/Dates'
import { Icon } from '../ui/Icon'
import { Journal, Table } from '../ui/Lists'
import { Top } from '../ui/Top'

const KINDS = { summary: 'Summary', ie: 'Income and expenditure', ledger: 'Ledger statement', months: 'Month by month', trial: 'Trial balance', sheet: 'Balance sheet', dues: 'Outstanding and prepaid', journal: 'Journal, every entry' }
const atDate = (k) => k === 'trial' || k === 'sheet' || k === 'ie'
const INDEX = [
  ['Statements', [['ie', 'trend-up', 'What was earned and spent, by month, quarter and year'], ['sheet', 'scales', 'Assets, liabilities and own funds on any date'], ['trial', 'list-magnifying-glass', 'Every ledger with its debit or credit balance']]],
  ['Money and spending', [['summary', 'chart-pie-slice', 'Money in and out, each head, its share and budget'], ['months', 'calendar-dots', 'Every head across the months, side by side']]],
  ['Books', [['dues', 'clock-countdown', 'What is still to pay or receive, and paid in advance'], ['ledger', 'notebook', 'One account or head, line by line'], ['journal', 'book-open-text', 'Every entry in order, debit and credit']]],
]
const PERIODS = [['month', 'This month'], ['last', 'Last month'], ['quarter', 'This quarter'], ['year', 'This year'], ['fy', 'July to June'], ['all', 'Everything'], ['own', 'Choose dates']]
const ON = [['now', 'Today'], ['last', 'End of last month'], ['lastyear', 'End of last year'], ['own', 'Choose a date']]

/* The list of reports. On a computer the chosen one opens beside it. */
export default function Reports({ app }) {
  const wide = matchMedia('(min-width: 1080px)').matches, [kind, setKind] = useState('ie')
  return <>
    <Top app={app} title="Reports" />
    {wide ? <div className="beside"><Index app={app} on={kind} pick={setKind} /><Paper key={kind} app={app} kind={kind} /></div> : <Index app={app} pick={(k) => app.open('report', { kind: k })} />}
  </>
}
export function Report({ app, kind }) {
  return <Paper app={app} kind={kind} inner />
}

function Index({ app, on, pick }) {
  const { book, rows, openLedger, toast } = app, [find, setFind] = useState(false)
  return (
    <div className="index">
      {INDEX.map(([name, list]) => (
        <section key={name} className="panel"><div className="head"><h2>{name}</h2></div>
          {list.map(([k, icon, about]) => (
            <button key={k} className="line" data-report={k} aria-current={on === k || undefined} onClick={() => (k === 'ledger' ? setFind(true) : pick(k))}>
              <span className="tile plain" style={{ '--s': '40px' }}><Icon n={icon} size={22} /></span><span className="what"><b>{KINDS[k]}</b><small>{about}</small></span><Icon n="caret-right" size={14} /></button>))}
        </section>))}
      <button className="btn" onClick={() => fullExcel(book, rows.name).catch(() => toast('Could not make the Excel file. Check the connection and try again.'))}><Icon n="file-xls" size={20} />All reports in one Excel file</button>
      {find && <Finder book={book} title="Head or account" types={['asset', 'liability', 'income', 'expense']} list={['asset', 'liability', 'income', 'expense'].flatMap((t) => C.byType(book, t))} balances={C.totals(book, '', C.today())} onPick={openLedger} onClose={() => setFind(false)} />}
    </div>
  )
}

/* one report: its dates, its tables, and the same figures in Excel. inner: a screen of its own, with the title in the heading. */
function Paper({ app, kind, inner }) {
  const { book, rows, toast } = app, now = C.today(), one = atDate(kind), [f, setF] = useState({ span: one ? 'now' : kind === 'months' ? 'year' : 'month', from: now.slice(0, 7) + '-01', to: now })
  const r = range(book, f.span, f), ok = C.okDate(r.from) && C.okDate(r.to) && r.from <= r.to, to = one && r.to > now && f.span !== 'own' ? now : r.to
  const title = KINDS[kind], sub = ok ? (one ? 'As on ' + nice(to) : r.from === to ? nice(to) : `${nice(r.from)} to ${nice(to)}`) : '', tables = ok ? C.report(book, kind, { from: r.from, to }) : []
  const months = ok ? C.monthsIn(r.from, to).length : 0
  const excel = () => saveExcel(`${fileName(rows.name)}_${fileName(title)}_${one ? 'as_on_' + to : r.from + '_to_' + to}.xlsx`, [{ tab: title, title, sub, tables }]).catch(() => toast('Could not make the Excel file. Check the connection and try again.'))
  const xls = <button className="btn" id="r-xls" disabled={!ok} onClick={excel}><Icon n="file-xls" size={18} />Excel</button>
  return <>
    {inner && <Top app={app} back title={title}>{xls}</Top>}
    <section className="panel paper" id="r-out">
      <div className="paper-head"><div><h2 className={inner ? 'on-paper' : ''}>{title}</h2><p className="soft">{rows.name}{ok && `. ${sub}, in rupees`}</p></div>
        <div className="row"><button className="btn print" disabled={!ok} onClick={() => window.print()}><Icon n="printer" size={18} />Print</button>{!inner && xls}</div></div>
      <Dates f={f} setF={setF} spans={one ? ON : PERIODS} one={one} />
      {!ok && <p className="soft">Choose a From date and a To date after it.</p>}
      {ok && kind === 'months' && months > 1 && <MonthBars named book={book} last={to.slice(0, 7)} n={Math.min(12, months)} />}
      {ok && (kind === 'journal' ? <Journal app={app} from={r.from} to={to} /> : tables.map((t) => <Table key={t.name} t={t} under={title} inner={inner} />))}
    </section>
  </>
}

export function fullExcel(book, name) {
  const p = book.posted, now = C.today(), from = p[0]?.date || now, end = p.at(-1)?.date || now, to = end > now ? end : now, used = C.totals(book, '', '')
  const one = (kind, name, account) => ({ tab: account ? C.tag(book.acc[account]) : name, title: name, sub: atDate(kind) ? 'As on ' + to : `${from} to ${to}`, tables: C.report(book, kind, { from, to, account }) })
  return saveExcel(`Expenses_${fileName(name)}_full_${now}.xlsx`, [...['summary', 'ie', 'months', 'trial', 'sheet', 'dues', 'journal'].map((k) => one(k, KINDS[k])),
    ...Object.values(book.acc).filter((a) => used[a.id]).map((a) => one('ledger', 'Ledger: ' + C.tag(a), a.id))])
}
