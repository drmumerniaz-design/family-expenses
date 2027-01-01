import { useState } from 'react'
import C from '../lib/core'
import { supabase } from '../supabaseClient'
import { explain, nice, readAmount, rs } from '../lib/books'
import { AccountOptions, Sheet } from './ui'

const ADD = { asset: 'Add a money account', other: 'Add another asset', liability: 'Add a liability', income: 'Add an income head', expense: 'Add an expense head' }

export default function Accounts({ app }) {
  const { book, live, openAccount, openLedger } = app, now = C.today()
  const end = C.totals(book, '', now), mon = C.totals(book, now.slice(0, 7) + '-01', now), year = C.totals(book, C.periodStart(now, 'year'), now)
  const Row = ({ a }) => {
    const flow = C.nominal(a), v = C.net(flow ? mon : end, a) // a nominal head is closed each month; a real account carries forward
    return (
      <div className="acc">
        <button className="item" onClick={() => openLedger(a.id)}>
          <strong><span className="code">{a.code}</span> {a.name}</strong><span className={'num' + (!flow && v < 0 ? ' red' : '')}>{rs(v)}</span>
          {flow ? <small>{rs(C.net(year, a))} this year{a.budget > 0 && `, monthly budget ${rs(a.budget)}`}</small> : (a.head || a.opening !== 0) && <small>{[a.head && `${a.type === 'liability' ? 'Outstanding' : book.acc[a.head].type === 'income' ? 'Receivable' : 'Prepaid'} for ${book.acc[a.head].name}`, a.opening !== 0 && `Opened with ${rs(a.opening)} on ${nice(a.openedOn)}`].filter(Boolean).join('. ')}</small>}
        </button>
        {!a.system && <button className="link" disabled={!live} aria-label={'Edit ' + a.name} onClick={() => openAccount(a)}>Edit</button>}
      </div>
    )
  }
  return (
    <section className="stack">
      <div className="row between"><h2>Accounts</h2><button className="main" disabled={!live} onClick={() => openAccount()}>Add account or head</button></div>
      {['asset', 'liability', 'income', 'expense'].map((type) => {
        const list = C.byType(book, type), on = list.filter((a) => !a.archived), off = list.filter((a) => a.archived)
        const parts = type === 'asset'
          ? [['asset', 'Money: cash, bank, wallet', on.filter((a) => a.money)], ['other', 'Other assets: money lent, investments, things owned', on.filter((a) => !a.money)]]
          : [[type, '', on]]
        return (
          <div className="card" key={type} id={'k-' + type}>
            <div className="row between"><h3>{C.TYPES[type].many}{(type === 'income' || type === 'expense') && <small> this month</small>}</h3><b className="num">{rs(C.sumType(book, type === 'income' || type === 'expense' ? mon : end, type))}</b></div>
            {parts.map(([kind, label, rows]) => (
              <div key={kind} className="part">
                {label && <small>{label}</small>}
                {rows.map((a) => <Row key={a.id} a={a} />)}{!rows.length && <p className="soft">None yet.</p>}
                <button className="link" id={'add-' + kind} disabled={!live} onClick={() => openAccount(null, kind)}>{ADD[kind]}</button>
              </div>))}
            {off.length > 0 && <details><summary>Hidden ({off.length})</summary>{off.map((a) => <Row key={a.id} a={a} />)}</details>}
          </div>
        )
      })}
    </section>
  )
}

export function AccountForm({ app, account, onClose }) {
  const a = account?.id ? account : null // otherwise a new one, perhaps of a given kind
  const { book, refresh, toast } = app, first = book.posted.find((e) => !e.opening)
  const [f, setF] = useState({ name: a?.name || '', type: a ? (a.type === 'asset' && !a.money ? 'other' : a.type) : account?.kind || 'expense', code: a?.code ? String(a.code) : '', head: a?.head || '', budget: a?.budget ? String(a.budget / 100) : '', opening: a?.opening ? String(a.opening / 100) : '',
    on: a?.openedOn || (first?.date || C.today()).slice(0, 7) + '-01' })
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }), type = f.type === 'other' ? 'asset' : f.type, money = type === 'asset' || type === 'liability', canLink = f.type === 'liability' || f.type === 'other'
  const linkTypes = f.type === 'liability' ? ['expense'] : ['expense', 'income']
  const RANGE = { asset: '1001 to 1199', other: '1201 to 1999', liability: '2001 to 2999', income: '4001 to 4999', expense: '5001 to 5999' }
  const send = async (row) => {
    setBusy(true); setErr(null)
    const t = supabase.from(money ? 'accounts' : 'categories')
    const { error } = a ? await t.update(row).eq('id', Number(a.id.slice(1))) : await t.insert(money ? { type, ...(type === 'asset' && { money: f.type === 'asset' }), ...row } : { kind: type === 'income' ? 'inflow' : 'outflow', ...row })
    setBusy(false)
    if (error) return setErr(explain(error))
    await refresh(); toast('Saved: ' + f.name.trim()); onClose()
  }
  const save = () => {
    const name = f.name.trim(), b = f.budget.trim() ? readAmount(f.budget) : 0, raw = f.opening.trim()
    const o = raw ? readAmount(raw.replace(/^-/, '')) * (raw[0] === '-' ? -1 : 1) : 0
    if (!name) return setErr('Enter a name.')
    if (f.code.trim() && !/^\d{4}$/.test(f.code.trim())) return setErr('The code is four digits. Leave it empty and one is given.')
    const more = { ...(f.code.trim() && { code: Number(f.code.trim()) }), ...(canLink && { head_id: f.head ? Number(f.head.slice(1)) : null }) }
    if (Object.values(book.acc).some((x) => x.id !== a?.id && x.type === type && x.name.toLowerCase() === name.toLowerCase())) return setErr('You already have one with this name.')
    if (f.type === 'expense' && Number.isNaN(b)) return setErr('Enter the budget as a number.')
    if (money && Number.isNaN(o)) return setErr('Enter the balance as a number.')
    if (money && o && !C.okDate(f.on)) return setErr('Choose a valid date for the opening balance.')
    send(money ? { name, opening: o / 100, opened_on: o ? f.on : null, ...more } : f.type === 'expense' ? { name, budget: b ? b / 100 : null, ...more } : { name, ...more })
  }
  return (
    <Sheet title={a ? 'Edit ' + a.name : 'Add account or head'} onClose={onClose} onSubmit={save}>
      <label>Name<input id="c-name" maxLength={60} autoComplete="off" value={f.name} onChange={set('name')} /></label>
      <label>Kind<select id="c-type" value={f.type} disabled={!!a} onChange={set('type')}>
        <option value="expense">Expense head (where money goes)</option><option value="income">Income head (where money comes from)</option>
        <option value="asset">Asset: money (cash, bank, wallet)</option><option value="other">Asset: other (money lent, investment, things owned)</option>
        <option value="liability">Liability (loan, card, money you owe)</option></select></label>
      <label>Account code ({RANGE[f.type]})<input id="c-code" inputMode="numeric" maxLength={4} autoComplete="off" placeholder="Given automatically" value={f.code} onChange={set('code')} /></label>
      {canLink && <label>{f.type === 'liability' ? 'Outstanding (payable) account of this expense head' : 'Prepaid account of this expense head, or receivable of this income head'}<select id="c-head" value={f.head} onChange={set('head')}><option value="">Not linked to a head</option><AccountOptions book={book} types={linkTypes} keep={a?.head} /></select></label>}
      {f.type === 'expense' && <label>Monthly budget (Rs, optional)<input id="c-budget" inputMode="decimal" autoComplete="off" value={f.budget} onChange={set('budget')} /></label>}
      {money && <div className="two">
        <label>{f.type === 'asset' ? 'Balance at the start (Rs)' : f.type === 'other' ? 'Value at the start (Rs)' : 'Owed at the start (Rs)'}<input id="c-opening" inputMode="decimal" autoComplete="off" value={f.opening} onChange={set('opening')} /></label>
        <label>As on date<input id="c-on" type="date" value={f.on} onChange={set('on')} /></label></div>}
      {err && <p className="err" role="alert">{err}</p>}
      <button className="main" disabled={busy}>Save</button>
      {a && <button type="button" disabled={busy} onClick={() => send({ archived: !a.archived })}>{a.archived ? 'Show this again' : 'Hide from lists'}</button>}
    </Sheet>
  )
}
