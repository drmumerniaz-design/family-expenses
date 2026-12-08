import { useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { todayISO } from '../lib/format'

export default function TxForm({ ctx, tx, onSaved, onCancel }) {
  const editing = Boolean(tx)
  const [kind, setKind] = useState(tx?.kind || 'outflow')
  const [amount, setAmount] = useState(tx ? String(tx.amount) : '')
  const [date, setDate] = useState(tx?.tx_date || todayISO())
  const [categoryId, setCategoryId] = useState(tx?.category_id ? String(tx.category_id) : '')
  const [method, setMethod] = useState(tx?.method || 'cash')
  const [note, setNote] = useState(tx?.note || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [ok, setOk] = useState(null)

  const cats = useMemo(
    () => ctx.categories.filter((c) => c.kind === kind && (!c.archived || String(c.id) === categoryId)),
    [ctx.categories, kind, categoryId]
  )

  const switchKind = (k) => {
    setKind(k)
    setCategoryId('')
  }

  const save = async (e, addAnother = false) => {
    e?.preventDefault()
    const value = Number(amount)
    if (!value || value <= 0) return setErr('Enter an amount greater than zero.')
    if (!categoryId) return setErr('Choose a category.')
    setBusy(true)
    setErr(null)
    const payload = {
      kind, amount: value, tx_date: date, category_id: Number(categoryId),
      method, note: note.trim() || null,
    }
    const { error } = editing
      ? await supabase.from('transactions').update(payload).eq('id', tx.id)
      : await supabase.from('transactions').insert(payload)
    setBusy(false)
    if (error) return setErr(error.message)
    if (addAnother) {
      setAmount('')
      setNote('')
      setOk('Saved ✓ — add the next one')
      setTimeout(() => setOk(null), 2500)
    } else {
      onSaved()
    }
  }

  const remove = async () => {
    if (!window.confirm('Delete this entry? This cannot be undone.')) return
    setBusy(true)
    const { error } = await supabase.from('transactions').delete().eq('id', tx.id)
    setBusy(false)
    if (error) return setErr(error.message)
    onSaved()
  }

  return (
    <form className="page" onSubmit={save}>
      <h2>{editing ? 'Edit entry' : 'New entry'}</h2>

      <div className="segmented">
        <button type="button" className={kind === 'outflow' ? 'active neg' : ''} onClick={() => switchKind('outflow')}>
          Outflow (expense)
        </button>
        <button type="button" className={kind === 'inflow' ? 'active pos' : ''} onClick={() => switchKind('inflow')}>
          Inflow (income)
        </button>
      </div>

      <label>Amount ({ctx.currency})
        <input className="big" type="number" inputMode="decimal" step="0.01" min="0"
          placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus={!editing} />
      </label>

      <label>Category
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">— choose —</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>

      <div className="row2">
        <label>Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label>Paid / received by
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="cash">💵 Cash</option>
            <option value="bank">🏦 Bank transfer</option>
            <option value="card">💳 Card</option>
            <option value="other">Other</option>
          </select>
        </label>
      </div>

      <label>Note (optional)
        <input type="text" maxLength={200} placeholder="e.g. Monthly grocery at store"
          value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      {err && <p className="error">{err}</p>}
      {ok && <p className="success">{ok}</p>}

      <button className="primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save'}</button>
      {!editing && (
        <button type="button" className="secondary" disabled={busy} onClick={(e) => save(e, true)}>
          Save &amp; add another
        </button>
      )}
      {editing && (
        <>
          <button type="button" className="secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="danger" onClick={remove} disabled={busy}>Delete entry</button>
          <p className="muted small">
            Entered by {tx.profiles?.display_name || '—'} on {new Date(tx.created_at).toLocaleString()}
          </p>
        </>
      )}
    </form>
  )
}
