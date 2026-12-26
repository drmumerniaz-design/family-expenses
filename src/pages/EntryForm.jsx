import { useState } from 'react'
import C from '../lib/core'
import { supabase } from '../supabaseClient'
import { KIND, explain, memo, readAmount, rs, when } from '../lib/books'
import { AccountOptions, Sheet } from './ui'

const FORM = {
  expense: { dr: ['Spent on', ['expense']], cr: ['Paid from', ['asset', 'liability']] },
  income: { dr: ['Received into', ['asset']], cr: ['Income head', ['income']] },
  transfer: { dr: ['To', ['asset', 'liability']], cr: ['From', ['asset', 'liability']] },
}
const NAMES = { expense: 'Spent', income: 'Received', transfer: 'Moved' }
const num = (id) => (id ? Number(id.slice(1)) : null)

/* the two account choices for a kind: last used on this phone, or the first money account */
function defaults(book, kind) {
  const last = memo.get('last')?.[kind] || {}, r = {}
  for (const side of ['dr', 'cr']) {
    const types = FORM[kind][side][1], ok = (a) => a && types.includes(a.type) && !a.archived
    const flow = types[0] === 'expense' || types[0] === 'income'
    r[side] = kind === 'expense' && side === 'dr' ? '' : ok(book.acc[last[side]]) ? last[side]
      : flow || kind === 'transfer' ? '' : C.byType(book, 'asset').filter(ok).sort((a, b) => num(a.id) - num(b.id))[0]?.id || ''
  }
  return r
}

export default function EntryForm({ app, entry, onClose, onCopy }) {
  const { book, month, view, refresh, toast, names, rows } = app
  const old = entry?.id ? entry : null
  const [ref] = useState(() => crypto.randomUUID()) // the same entry is never saved twice, even after a failed try
  const [f, setF] = useState(() => {
    const now = C.today(), kind = entry?.kind || 'expense'
    return { kind, ...(entry ? { dr: entry.dr, cr: entry.cr } : defaults(book, kind)), amount: entry ? String(entry.p / 100) : '', note: entry?.description || '',
      date: old ? old.date : view === 'home' && month !== now.slice(0, 7) ? month + '-01' : now }
  })
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const row = old && rows.transactions.find((t) => String(t.id) === old.id)

  const send = async (change, done) => {
    setBusy(true); setErr(null)
    let { error } = old ? await supabase.from('transactions').update(change).eq('id', old.id) : await supabase.from('transactions').insert({ ...change, ref })
    if (error?.code === '23505' && !old) error = null // the first try did reach the database
    if (error) { setBusy(false); return setErr(explain(error)) }
    await refresh(); toast(done); onClose()
  }
  const save = () => {
    if (busy) return
    const p = readAmount(f.amount), { kind, dr, cr } = f
    if (!(p > 0)) return setErr('Enter an amount above zero, with no more than two decimals.')
    if (!dr || !cr) return setErr(`Choose “${FORM[kind][dr ? 'cr' : 'dr'][0]}”.`)
    if (dr === cr) return setErr('From and To must be different accounts.')
    if (!C.okDate(f.date)) return setErr('Choose a valid date, from the year 2000 on.')
    memo.set('last', { ...memo.get('last'), [kind]: { dr, cr } })
    const own = kind === 'income' ? dr : cr, head = kind === 'expense' ? dr : kind === 'income' ? cr : null
    send({ kind: KIND[kind], tx_date: f.date, amount: p / 100, note: f.note.trim() || null, account_id: num(own), category_id: num(head), to_account_id: kind === 'transfer' ? num(dr) : null }, `Saved: Rs ${rs(p)}`)
  }

  return (
    <Sheet title={old ? 'Edit entry' : 'Add entry'} onClose={onClose} onSubmit={save}>
      <div className="seg">{Object.keys(FORM).map((k) => <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k, ...defaults(book, k) })}>{NAMES[k]}</button>)}</div>
      <label>Amount (Rs)<input id="f-amount" className="amount" inputMode="decimal" autoComplete="off" placeholder="0" autoFocus={!old} value={f.amount} onChange={set('amount')} /></label>
      <div className="two">{['dr', 'cr'].map((side) => (
        <label key={side}>{FORM[f.kind][side][0]}
          <select id={'f-' + side} value={f[side]} onChange={set(side)}><option value="">Choose…</option><AccountOptions book={book} types={FORM[f.kind][side][1]} keep={entry?.[side]} /></select>
        </label>))}
      </div>
      <label>Details<input id="f-desc" maxLength={200} autoComplete="off" placeholder="What was it for?" value={f.note} onChange={set('note')} /></label>
      <label>Date<input id="f-date" type="date" value={f.date} onChange={set('date')} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      {!old?.void && <button className="main" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
      {old && <>
        <div className="row between">
          <button type="button" disabled={busy} onClick={() => onCopy(old)}>Copy as new entry</button>
          <button type="button" className="red" disabled={busy} onClick={() => send({ voided_at: old.void ? null : new Date().toISOString() }, old.void ? 'Entry restored' : 'Entry voided. Find it under Entries, Show: Voided.')}>{old.void ? 'Restore entry' : 'Void entry'}</button>
        </div>
        <small>Entered by {names[row?.created_by] || 'someone'} on {when(row?.created_at)}.{row?.updated_at && ` Last changed by ${names[row.updated_by] || 'someone'} on ${when(row.updated_at)}.`}</small>
      </>}
    </Sheet>
  )
}
