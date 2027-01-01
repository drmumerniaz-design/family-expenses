import { useState } from 'react'
import C from '../lib/core'
import { explain, readAmount, rs } from '../lib/books'
import { supabase } from '../supabaseClient'
import { grouped, inWords, longDay, monthOnly, position } from '../lib/view'
import { Braid, Rosette } from '../ui/Engraving'
import { Heads, Three } from '../ui/Figures'
import { Icon } from '../ui/Icon'
import { Item, TrialBalance } from '../ui/Lists'
import { Position } from '../ui/Position'
import { Top } from '../ui/Top'

/* Where things stand today: money, the position, this month so far, the latest entries and every ledger. */
export default function Home({ app }) {
  const { book, rows, go } = app, now = C.today(), worth = position(book, now).worth
  return <>
    <Top app={app} title={rows.name} sub={longDay(now)} />
    {book.posted.length === 0 ? <Start app={app} /> : (
      <div className="two-up">
        <div>
          <Money app={app} />
          <ThisMonth app={app} />
          <section className="panel o4" id="d-last"><div className="head"><h2>Latest entries</h2><button className="link" onClick={() => go('entries')}>See all</button></div>
            <div>{book.all.filter((e) => !e.void).slice(0, 5).map((e) => <Item key={e.id} e={e} app={app} dated />)}</div>
            {!book.all.some((e) => !e.void) && <p className="soft">No entries yet. Tap the plus button to add the first one.</p>}</section>
        </div>
        <div>
          <section className="stand o2"><div className="head"><h2>Where you stand</h2>{inWords(worth) && <p className="soft">Net worth {inWords(worth)}</p>}</div><Position app={app} /></section>
          <section className="panel o5" id="d-ledgers"><div className="head"><h2>Trial balance today</h2></div>
            <p className="soft">Income and expense heads show {C.monthName(now.slice(0, 7))} only. Earlier months are closed to 3100.</p>
            <TrialBalance app={app} on={now} /></section>
        </div>
      </div>)}
  </>
}

/* Cash and bank, drawn as a note */
function Money({ app }) {
  const { book, rows, openLedger, openAccount } = app, end = C.totals(book, '', C.today()), money = C.sumMoney(book, end)
  const tills = C.cash(book).filter((a) => !a.archived || C.net(end, a))
  return (
    <section className="note o1" id="d-top" style={{ '--len': Math.max(6, rs(money).length) }}>
      <div className="face"><Rosette seed={rows.name} />
        <p>Money in hand</p><p className="fig"><small>Rs</small>{rs(money)}</p>{inWords(money) && <p className="words">{inWords(money)}</p>}</div>
      <Braid />
      <div className="tills">{tills.map((a) => <button key={a.id} onClick={() => openLedger(a.id)}><span>{a.name}</span><b className="num">{rs(C.net(end, a))}</b></button>)}</div>
      {money < 0 && <p className="below">Below zero: an opening balance or some money received is not recorded yet. <button onClick={() => openAccount(tills.find((a) => C.net(end, a) < 0) || tills[0])}>Set the opening balance</button></p>}
    </section>
  )
}

function ThisMonth({ app }) {
  const { book, go, setMonth } = app, now = C.today(), ym = now.slice(0, 7), t = C.totals(book, ym + '-01', now), inc = C.sumType(book, t, 'income'), exp = C.sumType(book, t, 'expense')
  const today = C.sumType(book, C.totals(book, now, now), 'expense'), open = () => { setMonth(ym); go('month') }
  return (
    <section className="panel o3" id="d-month">
      <div className="head"><h2>{monthOnly(ym)} so far</h2><button className="link" onClick={open}>Open month</button></div>
      <Three received={inc} spent={exp} />
      <Heads app={app} from={ym + '-01'} to={C.monthEnd(ym)} max={4} />
      {exp === 0 ? <p className="soft">Nothing spent yet this month.</p> : <p className="soft">Spent today: Rs {rs(today)}</p>}
    </section>
  )
}

/* The first visit: the balances one starts with, then the first entry */
function Start({ app }) {
  const { book, live, refresh, toast, openEntry, go } = app, list = C.cash(book).filter((a) => !a.archived)
  const [v, setV] = useState({}), [err, setErr] = useState(null), [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    const given = list.map((a) => [a, (v[a.id] || '').trim()]).filter(([, x]) => x).map(([a, x]) => [a, readAmount(x)])
    if (!given.length) return setErr('Enter at least one balance. It can be a round figure; you can correct it later.')
    if (given.some(([, p]) => Number.isNaN(p))) return setErr('Enter each balance as a number.')
    setBusy(true); setErr(null)
    for (const [a, p] of given) {
      const { error } = await supabase.from('accounts').update({ opening: p / 100, opened_on: p ? C.today() : null }).eq('id', Number(a.id.slice(1)))
      if (error) { setBusy(false); return setErr(explain(error)) }
    }
    await refresh(); toast('Opening balances saved')
  }
  return (
    <div className="start">
      <form className="note" onSubmit={save}><div className="face"><Rosette seed={app.rows.name} /><h2>Start with what you have today</h2><p>Count your cash, look up your bank balance, and enter both here. Every figure in the app builds on these.</p></div>
        <div className="begin">{list.map((a) => <label key={a.id}>{a.name} (Rs)<input inputMode="decimal" placeholder="0" value={v[a.id] || ''} onChange={(e) => setV({ ...v, [a.id]: grouped(e.target.value) })} /></label>)}</div>
        {err && <p className="below" role="alert">{err}</p>}
        <button className="btn light" disabled={!live || busy}>{busy ? 'Saving' : 'Save opening balances'}</button></form>
      <section className="panel"><h2>Then record as you go</h2><p>Tap the plus button whenever you spend or receive something. An amount and a head are enough.</p>
        <button className="btn" disabled={!live} onClick={() => openEntry()}><Icon n="plus" size={18} />Add the first entry</button>
        <p className="soft">You can also <button className="link" onClick={() => go('accounts')}>look at your accounts and heads</button> first and rename them to suit you.</p></section>
    </div>
  )
}
