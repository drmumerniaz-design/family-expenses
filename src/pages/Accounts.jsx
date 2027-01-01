import { useEffect, useRef, useState } from 'react'
import C from '../lib/core'
import { supabase } from '../supabaseClient'
import { explain, nice, readAmount, rs } from '../lib/books'
import { grouped, inWords, roleOf, sortOf } from '../lib/view'
import { Finder } from '../ui/Choose'
import { Icon, Tile } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { Segments, Top } from '../ui/Top'

const ADD = { asset: 'Add a money account', other: 'Add another asset', liability: 'Add a liability', income: 'Add an income head', expense: 'Add an expense head' }
const NAME = { asset: 'Money', other: 'Other assets', liability: 'Liabilities', equity: 'Capital and surplus', income: 'Income heads', expense: 'Expense heads' }
const SAYS = { asset: 'Cash, bank, wallet', other: 'Advances, money lent, investments, things owned', liability: 'Outstanding expenses, loans, cards' }

/* The chart of accounts: balances that carry forward, and the heads that close every month */
export default function Accounts({ app }) {
  const { book, live, openAccount, openLedger, open, kept } = app, now = C.today(), part = useRef(kept.accounts?.part)
  const [tab, setTab] = useState(kept.accounts?.tab || 'real'), pick = (x) => { setTab(x); kept.accounts = { tab: x } }
  const end = C.totals(book, '', now), mon = C.totals(book, now.slice(0, 7) + '-01', now), year = C.totals(book, C.periodStart(now, 'year'), now), assets = C.sumType(book, end, 'asset'), owed = C.sumType(book, end, 'liability')
  useEffect(() => { // opened from the position on the home screen: go to that group
    if (!part.current) return
    document.getElementById('k-' + part.current)?.scrollIntoView({ block: 'start' }); kept.accounts = { tab: 'real' }; part.current = null
  }, [kept])

  const row = (a) => {
    const flow = C.nominal(a), v = a.id === C.SURPLUS ? C.surplus(book, '', now) : C.net(flow ? mon : end, a) // a nominal head is closed each month; a real account carries forward
    const role = roleOf(book, a), over = a.budget > 0 && v > a.budget
    return (
      <button key={a.id} className="line acc" onClick={() => (a.id === C.SURPLUS ? open('report', { kind: 'ie' }) : openLedger(a.id))}>
        <Tile book={book} a={a} />
        <span className="what"><b>{a.name}</b><small>{a.code}{role ? `, ${a.type === 'liability' && v < 0 ? 'paid ahead' : role.word.toLowerCase()} for ${role.head.name}` : ''}{flow && C.net(year, a) !== v ? `, ${rs(C.net(year, a))} this year` : ''}</small></span>
        <span className="much"><span className={'num' + (!flow && v < 0 ? ' red' : '')}>{rs(v)}</span>{a.budget > 0 && <small className={over ? 'red' : ''}>of {rs(a.budget)}</small>}</span>
        {a.budget > 0 && <i className="track"><b className={over ? 'over' : ''} style={{ width: `${Math.min(100, (Math.max(0, v) / a.budget) * 100)}%` }} /></i>}
      </button>)
  }
  const group = (kind) => {
    const list = Object.values(book.acc).filter((a) => sortOf(a) === kind).sort((x, y) => x.code - y.code), on = list.filter((a) => !a.archived), off = list.filter((a) => a.archived)
    const total = kind === 'equity' ? assets - owed : list.reduce((s, a) => s + C.net(C.nominal(a) ? mon : end, a), 0)
    return (
      <section className="panel group" key={kind} id={'k-' + kind}>
        <div className="head"><h2><i className={'dot ' + (kind === 'other' ? 'asset' : kind)} />{NAME[kind]}{(kind === 'income' || kind === 'expense') && <small> this month</small>}</h2><b className="num">{rs(total)}</b></div>
        {on.map(row)}
        {!on.length && <p className="soft">{SAYS[kind] ? `None yet: ${SAYS[kind].toLowerCase()}.` : 'None yet.'}</p>}
        {off.length > 0 && <details><summary>Hidden ({off.length})</summary>{off.map(row)}</details>}
        {ADD[kind] && <button className="link add-to" id={'add-' + kind} disabled={!live} onClick={() => openAccount(null, kind)}><Icon n="plus" size={14} />{ADD[kind]}</button>}
      </section>)
  }
  return <>
    <Top app={app} title="Accounts" />
    <Segments id="k-tab" label="Which accounts" value={tab} options={[['real', 'Balances'], ['heads', 'Income and expenses']]} onChange={pick} />
    {tab === 'real' ? <>
      <p className="worth" id="k-worth"><span>Net worth</span><b className={'num' + (assets < owed ? ' red' : '')}>Rs {rs(assets - owed)}</b><small>{inWords(assets - owed) || 'Assets less liabilities'}</small></p>
      <div className="two-up">{[['asset', 'other'], ['liability', 'equity']].map((col) => <div key={col[0]}>{col.map(group)}</div>)}</div></>
      : <div className="two-up"><div>{group('expense')}</div><div>{group('income')}</div></div>}
  </>
}

const RANGE = { asset: '1001 to 1199', other: '1201 to 1999', liability: '2001 to 2999', income: '4001 to 4999', expense: '5001 to 5999' }
const KIND = { expense: 'Expense head', income: 'Income head', asset: 'Money account', other: 'Other asset', liability: 'Liability' }
const ABOUT = { expense: 'Where money goes, such as groceries or fees.', income: 'Where money comes from, such as salary or rent received.', asset: 'Cash, a bank account or a wallet. Counted as money in hand.', other: 'Money lent, an investment, an advance, something owned.', liability: 'A loan, a card, an unpaid bill: anything you owe.' }

export function AccountForm({ app, account, onClose }) {
  const a = account?.id ? account : null // otherwise a new one, perhaps of a given kind
  const { book, refresh, toast } = app, first = book.posted.find((e) => !e.opening), sheet = useRef()
  const [f, setF] = useState({ name: a?.name || '', type: a ? sortOf(a) : account?.kind || 'expense', code: a?.code ? String(a.code) : '', head: a?.head || '', budget: a?.budget ? grouped(a.budget / 100) : '',
    opening: a?.opening ? (a.opening < 0 ? '-' : '') + grouped(a.opening / 100) : '', on: a?.openedOn || (first?.date || C.today()).slice(0, 7) + '-01' })
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false), [finding, setFinding] = useState(false)
  const put = (change) => { setF({ ...f, ...change }); setErr(null) }, set = (k) => (e) => put({ [k]: e.target.value })
  const type = f.type === 'other' ? 'asset' : f.type, real = type === 'asset' || type === 'liability', canLink = f.type === 'liability' || f.type === 'other'
  const linkTypes = f.type === 'liability' ? ['expense'] : ['expense', 'income'], linkedTo = book.acc[f.head]
  const signed = (s) => (s.trim().startsWith('-') ? '-' : '') + grouped(s) // an opening balance may be below zero
  const send = async (row, done) => {
    setBusy(true); setErr(null)
    const t = supabase.from(real ? 'accounts' : 'categories')
    const { error } = a ? await t.update(row).eq('id', Number(a.id.slice(1))) : await t.insert(real ? { type, ...(type === 'asset' && { money: f.type === 'asset' }), ...row } : { kind: type === 'income' ? 'inflow' : 'outflow', ...row })
    if (error) { setBusy(false); return setErr(explain(error)) }
    await refresh(); setBusy(false); toast(done || 'Saved: ' + f.name.trim()); sheet.current.close()
  }
  const save = () => {
    const name = f.name.trim(), b = f.budget.trim() ? readAmount(f.budget) : 0, raw = f.opening.trim()
    const o = raw ? readAmount(raw.replace(/^-/, '')) * (raw[0] === '-' ? -1 : 1) : 0
    if (!name) return setErr('Enter a name.')
    if (f.code.trim() && !/^\d{4}$/.test(f.code.trim())) return setErr('The code is four digits. Leave it empty and one is given.')
    const more = { ...(f.code.trim() && { code: Number(f.code.trim()) }), ...(canLink && { head_id: f.head ? Number(f.head.slice(1)) : null }) }
    if (Object.values(book.acc).some((x) => x.id !== a?.id && x.type === type && x.name.toLowerCase() === name.toLowerCase())) return setErr('You already have one with this name.')
    if (f.type === 'expense' && Number.isNaN(b)) return setErr('Enter the budget as a number.')
    if (real && Number.isNaN(o)) return setErr('Enter the balance as a number.')
    if (real && o && !C.okDate(f.on)) return setErr('Choose a valid date for the opening balance.')
    send(real ? { name, opening: o / 100, opened_on: o ? f.on : null, ...more } : f.type === 'expense' ? { name, budget: b ? b / 100 : null, ...more } : { name, ...more })
  }
  const lakh = inWords(readAmount(f.opening.replace(/^-/, '')) || 0)
  return (
    <Sheet ref={sheet} title={a ? 'Edit ' + a.name : 'Add an account or head'} onClose={onClose} onSubmit={save} foot={<button className="btn main" disabled={busy}>{busy ? 'Saving' : 'Save'}</button>}>
      <div id="c-type" data-value={f.type}>{a ? <p className="soft">{KIND[f.type]}. {ABOUT[f.type]}</p> : <>
        <div className="kinds" role="group" aria-label="Kind">{Object.entries(KIND).map(([k, n]) => <button key={k} type="button" className="chip" data-k={k} aria-pressed={f.type === k} onClick={() => put({ type: k, head: '', code: '' })}>{n}</button>)}</div>
        <p className="soft">{ABOUT[f.type]}</p></>}</div>
      <div className="named"><label>Name<input id="c-name" maxLength={60} data-focus={!a || undefined} value={f.name} onChange={set('name')} /></label>
        <label>Code<input id="c-code" inputMode="numeric" maxLength={4} placeholder="Auto" value={f.code} onChange={set('code')} /></label></div>
      <small className="soft">Codes for this kind run from {RANGE[f.type]}.</small>
      {real && <div className="two"><label>{f.type === 'asset' ? 'Opening balance (Rs)' : f.type === 'other' ? 'Opening value (Rs)' : 'Owed at the start (Rs)'}<input id="c-opening" inputMode="decimal" placeholder="0" value={f.opening} onChange={(e) => put({ opening: signed(e.target.value) })} />{lakh && <small>{lakh}</small>}</label>
        <label>As on<input id="c-on" type="date" value={f.on} onChange={set('on')} /></label></div>}
      {real && f.opening && <button type="button" className="chip" id="c-minus" aria-pressed={f.opening[0] === '-'} onClick={() => put({ opening: f.opening[0] === '-' ? f.opening.slice(1) : '-' + f.opening })}>Below zero</button>}
      {f.type === 'expense' && <label>Monthly budget (Rs, optional)<input id="c-budget" inputMode="decimal" placeholder="No budget" value={f.budget} onChange={(e) => put({ budget: grouped(e.target.value) })} /></label>}
      {canLink && <div className="linkto" id="c-head" data-value={f.head}><b>Linked head</b>
        {linkedTo ? <p><Tile book={book} a={linkedTo} size={36} /><span>{linkedTo.name}</span><button type="button" className="link" onClick={() => setFinding(true)}>Change</button><button type="button" className="link" id="c-unlink" onClick={() => put({ head: '' })}>Unlink</button></p>
          : <button type="button" className="btn" id="c-link" onClick={() => setFinding(true)}>Link to a head</button>}
        <small className="soft">{f.type === 'liability' ? 'Link it if it holds the unpaid amounts of an expense head, such as Zakat payable.' : 'Link it if it holds advances for an expense head, or amounts due from an income head.'} Otherwise leave it.</small></div>}
      {finding && <Finder book={book} title="Linked head" types={linkTypes} list={linkTypes.flatMap((t) => C.byType(book, t)).filter((x) => !x.archived || x.id === f.head)} value={f.head} onPick={(head) => put({ head })} onClose={() => setFinding(false)} />}
      {err && <p className="err" role="alert">{err}</p>}
      {a && <div className="old"><button type="button" className="btn" disabled={busy} onClick={() => send({ archived: !a.archived }, a.archived ? a.name + ' is shown again' : a.name + ' is hidden from lists')}><Icon n={a.archived ? 'eye' : 'eye-slash'} size={18} />{a.archived ? 'Show this again' : 'Hide from lists'}</button>
        {a.opening !== 0 && <small>Opened with {rs(a.opening)} on {nice(a.openedOn)}.</small>}</div>}
    </Sheet>
  )
}
