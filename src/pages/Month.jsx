import { useState } from 'react'
import C from '../lib/core'
import { supabase } from '../supabaseClient'
import { rs, nice, explain } from '../lib/books'
import { Days, Sheet } from './ui'

export default function Month({ app }) {
  const { book, month, setMonth, live, openAccount, openLedger, go } = app
  const [asking, setAsking] = useState(false)
  const from = month + '-01', to = C.monthEnd(month), now = C.today()
  const t = C.totals(book, from, to), m = C.money(book, from, to), spent = C.sumType(book, t, 'expense')
  const heads = C.byType(book, 'expense').map((a) => ({ a, v: C.net(t, a) })).filter((x) => x.v || (x.a.budget && !x.a.archived)).sort((x, y) => y.v - x.v)
  const top = Math.max(1, ...heads.map((x) => Math.max(x.v, x.a.budget)))
  const last = book.all.find((e) => !e.void), future = month > now.slice(0, 7), shut = month <= book.through
  const noOpening = m.closing < 0 && !C.cash(book).some((a) => a.opening)
  const line = (label, v, cls = '') => <div><span>{label}</span><span className={'num ' + cls}>{v}</span></div>

  return (
    <section className="stack">
      <div className="month">
        <button onClick={() => setMonth(C.addMonth(month, -1))} aria-label="Previous month">‹</button>
        <h2>{C.monthName(month)}</h2>
        <button onClick={() => setMonth(C.addMonth(month, 1))} aria-label="Next month">›</button>
      </div>
      <div className="card" id="h-top">
        <p className="soft">Spent{month === now.slice(0, 7) && ` this month, Rs ${rs(C.sumType(book, C.totals(book, now, now), 'expense'))} today`}</p>
        <p className="big">Rs {rs(spent)}</p>
        <div className="sum" style={{ marginTop: 12 }}>
          {line('Opening money', rs(m.opening))}
          {m.brought !== 0 && line('Opening balances set', rs(m.brought))}
          {line('Received', (m.received ? '+' : '') + rs(m.received), 'good')}
          {line('Paid for expenses', rs(-m.paid))}
          {m.loans !== 0 && line('Liabilities, net', rs(m.loans))}
          {m.assets !== 0 && line('Other assets, net', rs(m.assets))}
          {line('Closing money', rs(m.closing), m.closing < 0 ? 'red' : '')}
        </div>
        {noOpening && <><p style={{ marginTop: 10 }}>This is below zero because the money you started with is not recorded.</p>
          <button className="link" onClick={() => go('accounts')}>Set opening balances under Accounts</button></>}
      </div>
      <div className="card" id="h-heads">
        <h3>Where it went</h3>
        {heads.map(({ a, v }) => (
          <button key={a.id} className="bar" onClick={() => openLedger(a.id, { from, to })}>
            <span>{a.name}</span><span className="num">{rs(v)}</span>
            <i><b className={a.budget && v > a.budget ? 'over' : ''} style={{ width: (Math.max(0, v) / top) * 100 + '%' }} />{a.budget > 0 && <u style={{ left: `min(${(a.budget / top) * 100}%, calc(100% - 4px))` }} />}</i>
            {a.budget > 0 && <small style={{ gridColumn: '1/-1' }}>{v > a.budget ? `Rs ${rs(v - a.budget)} over the budget of ${rs(a.budget)}` : `Rs ${rs(a.budget - v)} left of ${rs(a.budget)}`}</small>}
          </button>
        ))}
        {!heads.length && <p className="soft">Nothing spent in {C.monthName(month)}.</p>}
        {!heads.length && last && last.date.slice(0, 7) !== month && <button className="link" onClick={() => setMonth(last.date.slice(0, 7))}>Go to the last entry, {nice(last.date)}</button>}
      </div>
      <div className="card" id="h-last">
        <div className="row between"><h3>Latest entries</h3><button className="link" onClick={() => go('entries')}>See all</button></div>
        <Days app={app} list={book.all.filter((e) => !e.void && e.date.startsWith(month)).slice(0, 6)} />
      </div>
      <div className="card row between" id="h-close">
        <div style={{ flex: '1 1 220px' }}><b>{shut ? 'Month closed' : 'Month open'}</b><br /><small>{shut ? 'Its entries cannot be changed until it is reopened.' : 'Close it once checked. That month and all earlier ones are then locked.'}</small></div>
        <button disabled={!live || (future && !shut)} onClick={() => setAsking(true)}>{shut ? 'Reopen' : 'Close month'}</button>
      </div>
      {asking && <CloseMonth app={app} shut={shut} closing={m.closing} onClose={() => setAsking(false)} />}
    </section>
  )
}

function CloseMonth({ app, shut, closing, onClose }) {
  const { month, refresh, toast, book } = app, name = C.monthName(month)
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false)
  const hard = C.review(book, C.today()).filter((q) => q.hard).length
  const run = async () => {
    setBusy(true)
    const { error } = shut ? await supabase.rpc('reopen_month', { m: month })
      : await supabase.from('closed_months').upsert({ month, closing_balance: closing / 100 })
    setBusy(false)
    if (error) return setErr(explain(error))
    await refresh(); toast(`${name} ${shut ? 'reopened' : 'closed'}`); onClose()
  }
  return (
    <Sheet title={shut ? `Reopen ${name}?` : `Close ${name}?`} onClose={onClose} onSubmit={run}>
      {shut ? <p>This month and any later closed month can be changed again. Later opening balances will follow any change.</p>
        : <p>Closing money is <b>Rs {rs(closing)}</b> and becomes the next month's opening money. This month and all earlier months will be locked.</p>}
      {!shut && month === C.today().slice(0, 7) && <p className="err">This month is not over. After closing, nobody can add today's spending until it is reopened.</p>}
      {!shut && hard > 0 && <p className="err">The check lists {hard} problem{hard > 1 && 's'} to fix first.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <button className="main" disabled={busy}>{shut ? 'Reopen' : 'Close month'}</button>
    </Sheet>
  )
}
