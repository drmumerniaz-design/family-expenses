import { useState } from 'react'
import C from '../lib/core'
import { fileName, memo, nice, rs, saveExcel } from '../lib/books'
import { inWords, monthOnly, roleOf } from '../lib/view'
import { BalanceLine, MonthBars } from '../ui/Charts'
import { Dates, range } from '../ui/Dates'
import { Icon, Tile } from '../ui/Icon'
import { Top } from '../ui/Top'

const SPANS = [['month', 'This month'], ['last', 'Last month'], ['year', 'This year'], ['all', 'Everything'], ['own', 'Choose dates']]

/* The ledger of one account or head: its balance, what can be done with it, and every line with the running balance */
export default function Account({ app, id, dates }) {
  const { book, rows, back, live, openAccount, openEntry, openLedger, toast } = app, a = book.acc[id], now = C.today()
  const [f, setF] = useState({ span: dates ? 'own' : 'all', from: dates?.from || now.slice(0, 7) + '-01', to: dates?.to || now })
  const [old, setOld] = useState(memo.get('ledger') === 'old'), turn = () => { memo.set('ledger', old ? 'new' : 'old'); setOld(!old) } // oldest first, as in a written ledger
  if (!a) return <Top app={app} back title="Not found" />
  const flow = C.nominal(a), role = roleOf(book, a), ym = now.slice(0, 7), v = C.net(C.totals(book, flow ? ym + '-01' : '', now), a)
  const payable = flow && C.linked(book, id, 'liability'), held = flow && C.linked(book, id, 'asset')
  const r = range(book, f.span, f), ok = C.okDate(r.from) && C.okDate(r.to) && r.from <= r.to
  const st = ok && C.statement(book, id, r.from, r.to)
  const begin = (name, icon, entry) => <button key={name} className="btn" disabled={!live} onClick={() => openEntry({ ...entry, n: Date.now() })}><Icon n={icon} size={18} />{name}</button>
  const actions = a.system || a.archived ? [] : a.type === 'liability' ? [begin('Pay this due', 'hand-coins', { kind: 'due', dr: id }), role && begin('Add to it', 'plus', { kind: 'expense', dr: a.head, how: 'later' })]
    : a.money ? [begin('Spend', 'arrow-up-right', { kind: 'expense', cr: id }), begin('Receive', 'arrow-down-left', { kind: 'income', dr: id }), begin('Move', 'arrows-left-right', { kind: 'transfer', cr: id })]
      : a.type === 'asset' ? (role?.word === 'Prepaid' ? [begin('Use the advance', 'arrow-up-right', { kind: 'expense', dr: a.head, how: 'advance' }), begin('Pay more', 'hourglass-medium', { kind: 'advance', dr: a.head })]
        : role ? [begin('Receive it', 'hand-arrow-down', { kind: 'receive', cr: id }), begin('Add to it', 'plus', { kind: 'income', cr: a.head, how: 'later' })]
          : [begin('Move money in', 'arrow-down-left', { kind: 'transfer', dr: id }), begin('Move money out', 'arrow-up-right', { kind: 'transfer', cr: id })])
        : a.type === 'expense' ? [begin('Spend on it', 'arrow-up-right', { kind: 'expense', dr: id }), begin('Pay in advance', 'hourglass-medium', { kind: 'advance', dr: id })]
          : [begin('Receive', 'arrow-down-left', { kind: 'income', cr: id })]
  /* the balance at the end of each day that has a line */
  const points = []
  if (st && !flow) {
    points.push({ date: r.from, v: st.opening })
    for (const l of st.lines) if (points.at(-1).date === l.e.date) points.at(-1).v = l.run; else points.push({ date: l.e.date, v: l.run })
    if (points.at(-1).date < r.to) points.push({ date: r.to, v: st.closing })
  }
  const title = 'Ledger statement: ' + C.tag(a), sub = ok ? (r.from === r.to ? nice(r.to) : `${nice(r.from)} to ${nice(r.to)}`) : ''
  const excel = () => saveExcel(`${fileName(rows.name)}_${fileName(title)}_${r.from}_to_${r.to}.xlsx`, [{ tab: title, title, sub, tables: C.report(book, 'ledger', { ...r, account: id }) }]).catch(() => toast('Could not make the Excel file. Check the connection and try again.'))
  const days = []
  if (st) for (const l of old ? st.lines : [...st.lines].reverse()) { if (days.at(-1)?.date !== l.e.date) days.push({ date: l.e.date, lines: [] }); days.at(-1).lines.push(l) }

  const edge = (name, v, last) => <div className={'edge' + (last ? ' last' : '')}><span>{name}</span><b className={'num' + (v < 0 ? ' red' : '')}>{rs(v)}</b></div>

  return <>
    <Top app={app} back={back} title={a.name}>{!a.system && <button className="btn" id="a-edit" disabled={!live} aria-label={'Edit ' + a.name} onClick={() => openAccount(a)}><Icon n="pencil-simple" size={16} />Edit</button>}</Top>
    <div className="two-up">
      <div>
        <section className={'panel card ' + a.type} id="a-top"><Tile book={book} a={a} size={48} />
          <p><span>{flow ? `${a.type === 'income' ? 'Received' : 'Spent'} in ${monthOnly(ym)}` : a.type === 'liability' ? (v < 0 ? 'Paid ahead' : 'Outstanding today') : 'Balance today'}</span><b className={'num' + (v < 0 && a.type !== 'liability' ? ' red' : '')}>Rs {rs(a.type === 'liability' ? Math.abs(v) : v)}</b>{inWords(v) && <small>{inWords(v)}</small>}</p>
          <small className="soft">{a.code}, {a.money ? 'money account' : C.TYPES[a.type].one.toLowerCase()}{role && <>, {role.word.toLowerCase()} for <button className="link" onClick={() => openLedger(a.head)}>{role.head.name}</button></>}</small>
          {flow && (payable || held) && <div className="links">{[payable, held].filter(Boolean).map((x) => <button key={x.id} className="chip" onClick={() => openLedger(x.id)}>{x.name} <span className="num">{rs(C.net(C.totals(book, '', now), x))}</span></button>)}</div>}
          {a.budget > 0 && <div className="budget"><i className="track"><b className={v > a.budget ? 'over' : ''} style={{ width: `${Math.min(100, (Math.max(0, v) / a.budget) * 100)}%` }} /></i><small>{v > a.budget ? `Rs ${rs(v - a.budget)} over the budget of ${rs(a.budget)}` : `Rs ${rs(a.budget - v)} left of ${rs(a.budget)}`}</small></div>}
        </section>
        {actions.some(Boolean) && <div className="acts">{actions}</div>}
        {flow && a.type === 'expense' && <section className="panel"><div className="head"><h2>Last six months</h2></div><MonthBars book={book} only={a} month={ym} last={ym} onPick={(m) => setF({ span: 'own', from: m + '-01', to: C.monthEnd(m) })} /></section>}
        {points.length > 2 && <section className="panel"><div className="head"><h2>Balance over time</h2></div><BalanceLine points={points} tone={a.type} /></section>}
      </div>
      <section className="panel" id="r-out"><div className="head"><h2>Ledger</h2><span className="row"><button className="link" id="r-order" onClick={turn}>{old ? 'Newest first' : 'Oldest first'}</button><button className="link" id="r-xls" disabled={!ok} onClick={excel}>Excel</button></span></div>
        <Dates f={f} setF={setF} spans={SPANS} />
        {!ok ? <p className="soft">Choose a From date and a To date after it.</p> : <div className="ledger-lines">
          <p className="soft">{sub}</p>
          {edge(old ? 'Opening balance' : 'Closing balance', old ? st.opening : st.closing, !old)}
          {days.map(({ date, lines }) => <section key={date}><h3>{nice(date)}</h3>{lines.map((l, i) => (
            <button key={i} className="line lg" disabled={l.e.opening} onClick={() => openEntry(book.all.find((e) => e.id === l.e.id))}>
              <span className="what"><b>{l.e.description || l.other.name}</b><small>{l.dr ? 'To ' : 'By '}{C.tag(l.other)}</small></span>
              <span className="much"><span className="num">{rs(l.dr || l.cr)} <abbr title={l.dr ? 'Debit' : 'Credit'}>{l.dr ? 'Dr' : 'Cr'}</abbr></span><small className="num">{rs(l.run)}</small></span>
            </button>))}</section>)}
          {!days.length && <p className="soft">No entries in this period.</p>}
          {edge(old ? 'Closing balance' : 'Opening balance', old ? st.closing : st.opening, old)}
          <p className="soft">Debits {rs(st.dr)}, credits {rs(st.cr)}.{days.length > 0 && ' The smaller figure is the balance after each line.'}</p>
        </div>}
      </section>
    </div>
  </>
}
