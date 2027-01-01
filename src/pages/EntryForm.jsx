import { useState } from 'react'
import C from '../lib/core'
import { supabase } from '../supabaseClient'
import { KIND, explain, memo, readAmount, rs, when } from '../lib/books'
import { AccountOptions, Sheet } from './ui'

const money = (a) => a.money, payNow = (a) => a.money || (a.type === 'liability' && !a.head)
/* each kind of entry: label, account types and a filter for the debit side and for the credit side */
const FORM = {
  expense: { dr: ['Spent on', ['expense']], cr: ['Paid from', ['asset', 'liability'], payNow] },
  income: { dr: ['Received into', ['asset']], cr: ['Income head', ['income']] },
  due: { dr: ['Liability paid', ['liability']], cr: ['Paid from', ['asset'], money] },
  advance: { dr: ['Advance for (expense head)', ['expense']], cr: ['Paid from', ['asset'], money] },
  transfer: { dr: ['To', ['asset', 'liability']], cr: ['From', ['asset', 'liability']] },
}
const NAMES = { expense: 'Spent', income: 'Received', due: 'Pay a due', advance: 'Pay in advance', transfer: 'Moved' }
const HOW = { now: 'Paid now', later: 'Not paid yet (outstanding)', advance: 'From an advance already paid' }
const num = (id) => (id ? Number(id.slice(1)) : null)

/* the two account choices for a kind: last used on this phone, or the first money account */
function defaults(book, kind) {
  const last = memo.get('last')?.[kind] || {}, r = { how: 'now' }
  for (const side of ['dr', 'cr']) {
    const [, types, only] = FORM[kind][side], ok = (a) => a && types.includes(a.type) && !a.archived && (!only || only(a))
    const pick = types[0] !== 'asset' || kind === 'transfer' // heads and liabilities are chosen each time
    r[side] = side === 'dr' && kind !== 'income' ? '' : ok(book.acc[last[side]]) ? last[side] : pick ? '' : C.cash(book).filter(ok).sort((a, b) => num(a.id) - num(b.id))[0]?.id || ''
  }
  return r
}
/* which form an existing entry belongs to, read from the two accounts it uses */
function shape(book, e) {
  const d = book.acc[e.dr], c = book.acc[e.cr], r = { kind: e.kind, dr: e.dr, cr: e.cr, how: 'now' }
  if (e.kind === 'expense' && c.head === d.id) r.how = c.type === 'liability' ? 'later' : 'advance'
  else if (e.kind === 'transfer' && d.type === 'liability' && c.money) r.kind = 'due'
  else if (e.kind === 'transfer' && d.head && d.type === 'asset' && c.money) { r.kind = 'advance'; r.dr = d.head }
  return r
}

export default function EntryForm({ app, entry, onClose, onCopy }) {
  const { book, month, view, refresh, toast, rows } = app
  const old = entry?.id ? entry : null
  const [ref] = useState(() => crypto.randomUUID()) // the same entry is never saved twice, even after a failed try
  const [init] = useState(() => (entry ? shape(book, entry) : { kind: 'expense', ...defaults(book, 'expense') }))
  const [f, setF] = useState(() => {
    const now = C.today()
    return { ...init, amount: entry ? String(entry.p / 100) : '', note: entry?.description || '',
      date: old ? old.date : view === 'month' && month !== now.slice(0, 7) ? month + '-01' : now }
  })
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const row = old && rows.transactions.find((t) => String(t.id) === old.id)
  const end = C.totals(book, '', C.today()), bal = (a) => (a ? C.net(end, a) : 0)
  const head = (f.kind === 'expense' || f.kind === 'advance') && book.acc[f.dr]
  const payable = head && C.linked(book, head.id, 'liability'), prepaid = head && C.linked(book, head.id, 'asset')
  const auto = f.kind === 'expense' && f.how !== 'now' // the credit account follows from the head

  const send = async (change, done) => {
    setBusy(true); setErr(null)
    let { error } = old ? await supabase.from('transactions').update(change).eq('id', old.id) : await supabase.from('transactions').insert({ ...change, ref })
    if (error?.code === '23505' && !old) error = null // the first try did reach the database
    if (error) { setBusy(false); return setErr(explain(error)) }
    await refresh(); toast(done); onClose()
  }
  /* the payable or prepaid account of a head: made on first use, or an unlinked one of that name is linked */
  const ensure = async (type, name) => {
    const same = Object.values(book.acc).find((a) => a.type === type && !a.money && !a.head && a.name.toLowerCase() === name.toLowerCase())
    const t = supabase.from('accounts'), link = { head_id: num(head.id) }
    const { data, error } = same ? await t.update(link).eq('id', num(same.id)).select('id')
      : await t.insert({ name, type, ...(type === 'asset' && { money: false }), ...link }).select('id')
    if (error || !data?.[0]) throw error || new Error('The linked account could not be made.')
    return 'a' + data[0].id
  }
  const save = async () => {
    if (busy) return
    const p = readAmount(f.amount), { kind } = f
    let { dr, cr } = f
    if (!(p > 0)) return setErr('Enter an amount above zero, with no more than two decimals.')
    if (!dr || (!cr && !auto)) return setErr(`Choose “${FORM[kind][dr ? 'cr' : 'dr'][0]}”.`)
    if (dr === cr) return setErr('From and To must be different accounts.')
    if (!C.okDate(f.date)) return setErr('Choose a valid date, from the year 2000 on.')
    if (auto && f.how === 'advance') {
      if (!prepaid) return setErr(`No advance has been paid for ${head.name}. Record it under “Pay in advance” first.`)
      if (!old && p > bal(prepaid)) return setErr(`Only Rs ${rs(Math.max(0, bal(prepaid)))} of the advance for ${head.name} is left.`)
    }
    if (kind === 'due' && !old && p > bal(book.acc[dr])) return setErr(`Only Rs ${rs(Math.max(0, bal(book.acc[dr])))} is outstanding on ${book.acc[dr].name}.`)
    memo.set('last', { ...memo.get('last'), [kind]: { dr: f.dr, cr: f.cr } })
    try {
      setBusy(true)
      if (auto) cr = f.how === 'later' ? payable?.id || await ensure('liability', head.name + ' payable') : prepaid.id
      if (kind === 'advance') dr = prepaid?.id || await ensure('asset', 'Prepaid ' + head.name)
    } catch (e) { setBusy(false); return setErr(explain(e)) }
    const own = kind === 'income' ? dr : cr, cat = kind === 'expense' ? dr : kind === 'income' ? cr : null
    send({ kind: KIND[kind] || 'transfer', tx_date: f.date, amount: p / 100, note: f.note.trim() || null, account_id: num(own), category_id: num(cat), to_account_id: cat ? null : num(dr) }, `Saved: Rs ${rs(p)}`)
  }
  const pick = (side) => { const [label, types, only] = FORM[f.kind][side]; return (
    <label key={side}>{label}
      <select id={'f-' + side} value={f[side]} onChange={set(side)}><option value="">Choose…</option><AccountOptions book={book} types={types} only={only} keep={init.kind === f.kind ? init[side] : undefined} /></select>
    </label>) }

  return (
    <Sheet title={old ? 'Edit entry' : 'Add entry'} onClose={onClose} onSubmit={save}>
      <div className="seg">{Object.keys(FORM).map((k) => <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k, ...defaults(book, k) })}>{NAMES[k]}</button>)}</div>
      <label>Amount (Rs)<input id="f-amount" className="amount" inputMode="decimal" autoComplete="off" placeholder="0" autoFocus={!old} value={f.amount} onChange={set('amount')} /></label>
      <div className="two">{pick('dr')}
        {f.kind === 'expense' ? <label>Payment<select id="f-how" value={f.how} onChange={set('how')}>{Object.entries(HOW).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label> : pick('cr')}
      </div>
      {f.kind === 'expense' && !auto && pick('cr')}
      {f.kind === 'expense' && !auto && !old && payable && bal(payable) > 0 && <p className="soft" id="f-hint">Rs {rs(bal(payable))} of {head.name} is already outstanding. If this payment settles it, it must reduce that liability, not be charged as an expense again.{' '}
        <button type="button" className="link" onClick={() => setF({ ...f, kind: 'due', dr: payable.id })}>Pay the due instead</button></p>}
      {auto && head && <p className="soft" id="f-auto">{f.how === 'later'
        ? (payable ? `Charged to ${C.tag(head)} and added to ${C.tag(payable)}, now Rs ${rs(bal(payable))} outstanding. No money moves.` : `Charged to ${C.tag(head)}. A liability “${head.name} payable” will be made and linked to it. No money moves.`)
        : (prepaid ? `Charged to ${C.tag(head)} and taken from ${C.tag(prepaid)}, which has Rs ${rs(bal(prepaid))} left. No money moves.` : `No advance has been paid for ${head.name} yet.`)}</p>}
      {f.kind === 'advance' && head && <p className="soft" id="f-auto">{prepaid ? `Held in ${C.tag(prepaid)}, now Rs ${rs(bal(prepaid))}.` : `An asset “Prepaid ${head.name}” will be made and linked to it.`} It becomes an expense only when used: Spent, “From an advance already paid”.</p>}
      {f.kind === 'due' && book.acc[f.dr] && <p className="soft" id="f-auto">Rs {rs(bal(book.acc[f.dr]))} is outstanding. Paying reduces the liability and the money account; it is not an expense again.</p>}
      <label>Details<input id="f-desc" maxLength={200} autoComplete="off" placeholder="What was it for?" value={f.note} onChange={set('note')} /></label>
      <label>Date<input id="f-date" type="date" value={f.date} onChange={set('date')} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      {!old?.void && <button className="main" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
      {old && <>
        <div className="row between">
          <button type="button" disabled={busy} onClick={() => onCopy(old)}>Copy as new entry</button>
          <button type="button" className="red" disabled={busy} onClick={() => send({ voided_at: old.void ? null : new Date().toISOString() }, old.void ? 'Entry restored' : 'Entry voided. Find it under Entries, Show: Voided.')}>{old.void ? 'Restore entry' : 'Void entry'}</button>
        </div>
        <small>Entered on {when(row?.created_at)}.{row?.updated_at && ` Last changed on ${when(row.updated_at)}.`}</small>
      </>}
    </Sheet>
  )
}
