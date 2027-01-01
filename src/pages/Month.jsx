import { useState } from 'react'
import C from '../lib/core'
import { supabase } from '../supabaseClient'
import { explain, nice, rs } from '../lib/books'
import { monthOnly } from '../lib/view'
import { MonthBars, Pace } from '../ui/Charts'
import { Heads, Three } from '../ui/Figures'
import { Icon } from '../ui/Icon'
import { Item } from '../ui/Lists'
import { Sheet } from '../ui/Sheet'
import { MonthSheet, Top } from '../ui/Top'

/* One month: what came in, where it went, how it compares, and closing it. */
export default function Month({ app }) {
  const { book, month, setMonth, live, go } = app
  const [asking, setAsking] = useState(false), [choosing, setChoosing] = useState(false)
  const from = month + '-01', to = C.monthEnd(month), cur = C.today().slice(0, 7), before = C.addMonth(month, -1)
  const t = C.totals(book, from, to), m = C.money(book, from, to), spent = C.sumType(book, t, 'expense'), list = book.all.filter((e) => !e.void && e.date.startsWith(month))
  const future = month > cur, shut = month <= book.through, newest = book.all.find((e) => !e.void)
  const last = month > cur ? month : month > C.addMonth(cur, -6) ? cur : month // the six months shown end here
  const compare = spent > 0 || C.sumType(book, C.totals(book, before + '-01', C.monthEnd(before)), 'expense') > 0
  const line = (label, v, cls = '') => <div><span>{label}</span><span className={'num ' + cls}>{v}</span></div>

  return <>
    <Top app={app} title={C.monthName(month)} />
    <div className="two-up">
      <div>
        <section className="panel" id="h-top">
          <div className="month-nav">
            <button className="round" aria-label="Previous month" onClick={() => setMonth(C.addMonth(month, -1))}><Icon n="caret-left" size={18} /></button>
            <MonthBars book={book} month={month} last={last} onPick={setMonth} />
            <button className="round" aria-label="Next month" onClick={() => setMonth(C.addMonth(month, 1))}><Icon n="caret-right" size={18} /></button>
          </div>
          <Three received={C.sumType(book, t, 'income')} spent={spent} />
          <button className="link" onClick={() => setChoosing(true)}>Go to another month</button>
        </section>
        <section className="panel" id="h-heads"><div className="head"><h2>Where it went</h2></div>
          <Heads app={app} from={from} to={to} />
          {spent === 0 && <p className="soft">Nothing spent in {C.monthName(month)}.{!list.length && newest && newest.date.slice(0, 7) !== month && <> <button className="link" onClick={() => setMonth(newest.date.slice(0, 7))}>Go to the last entry, {nice(newest.date)}</button></>}</p>}</section>
        {compare && !future && <section className="panel"><div className="head"><h2>Spending through the month</h2></div><Pace book={book} month={month} /></section>}
      </div>
      <div>
        <section className="panel" id="h-money"><div className="head"><h2>Cash and bank</h2></div>
          <div className="sum">
            {line('Opening money', rs(m.opening))}
            {m.brought !== 0 && line('Opening balances set', rs(m.brought))}
            {line('Received', (m.received > 0 ? '+' : '') + rs(m.received))}
            {line('Paid for expenses', rs(-m.paid))}
            {m.loans !== 0 && line('Liabilities, net', rs(m.loans))}
            {m.assets !== 0 && line('Other assets, net', rs(m.assets))}
            {line('Closing money', rs(m.closing), m.closing < 0 ? 'red' : '')}
          </div></section>
        <section className="panel" id="h-last"><div className="head"><h2>Entries</h2><button className="link" onClick={() => go('entries', { q: '', acc: '', kind: '', month })}>{list.length > 5 ? `See all ${list.length}` : 'Search entries'}</button></div>
          <div>{list.slice(0, 5).map((e) => <Item key={e.id} e={e} app={app} dated />)}</div>{!list.length && <p className="soft">No entries in {C.monthName(month)}.</p>}</section>
        <section className="panel close" id="h-close"><Icon n={shut ? 'lock-simple' : 'lock-simple-open'} size={24} />
          <p><b>{shut ? 'Month closed' : 'Month open'}</b><small>{shut ? 'Its entries cannot be changed until it is reopened.' : 'Closing locks it and every earlier month.'}</small></p>
          <button className="btn" disabled={!live || (future && !shut)} onClick={() => setAsking(true)}>{shut ? 'Reopen' : 'Close month'}</button></section>
      </div>
    </div>
    {choosing && <MonthSheet book={book} value={month} onPick={(ym) => { setMonth(ym); setChoosing(false) }} onClose={() => setChoosing(false)} />}
    {asking && <CloseMonth app={app} shut={shut} closing={m.closing} onClose={() => setAsking(false)} />}
  </>
}

function CloseMonth({ app, shut, closing, onClose }) {
  const { month, refresh, toast, review } = app, name = C.monthName(month), hard = review.filter((q) => q.hard).length
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    const { error } = shut ? await supabase.rpc('reopen_month', { m: month })
      : await supabase.from('closed_months').upsert({ month, closing_balance: closing / 100 })
    setBusy(false)
    if (error) return setErr(explain(error))
    await refresh(); toast(`${name} ${shut ? 'reopened' : 'closed'}`); onClose()
  }
  return (
    <Sheet title={shut ? `Reopen ${name}?` : `Close ${name}?`} onClose={onClose} onSubmit={run} foot={<button className="btn main" disabled={busy}>{shut ? 'Reopen' : 'Close month'}</button>}>
      {shut ? <p>This month and any later closed month can be changed again. Later opening balances will follow any change.</p>
        : <p>Closing money is <b>Rs {rs(closing)}</b> and becomes the next month's opening money. This month and all earlier months will be locked.</p>}
      {!shut && month === C.today().slice(0, 7) && <p className="warn">{monthOnly(month)} is not over. After closing, nothing more can be added to it until it is reopened.</p>}
      {!shut && hard > 0 && <p className="warn">The books check lists {hard} problem{hard > 1 && 's'} to fix first.</p>}
      {err && <p className="err" role="alert">{err}</p>}
    </Sheet>
  )
}
