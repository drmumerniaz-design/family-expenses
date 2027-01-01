import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import C from '../lib/core'
import { supabase } from '../supabaseClient'
import { explain, memo, readAmount, rs, when } from '../lib/books'
import { favourites, grouped, inWords, pastDetails, shape } from '../lib/view'
import { Choose } from '../ui/Choose'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { Segments } from '../ui/Top'

const money = (a) => a.money, payNow = (a) => a.money || (a.type === 'liability' && !a.head), owed = (a) => !a.money
const EVERY = ['asset', 'liability', 'income', 'expense']
/* each kind of entry: label, account types and a filter for the debit side and for the credit side */
const FORM = {
  expense: { dr: ['Spent on', ['expense']], cr: ['Paid from', ['asset', 'liability'], payNow] },
  income: { dr: ['Received into', ['asset'], money], cr: ['Income head', ['income']] },
  due: { dr: ['Liability paid', ['liability']], cr: ['Paid from', ['asset'], money] },
  transfer: { cr: ['From', ['asset', 'liability']], dr: ['To', ['asset', 'liability']] },
  advance: { dr: ['Advance for', ['expense']], cr: ['Paid from', ['asset'], money] },
  receive: { cr: ['Receivable collected', ['asset'], owed], dr: ['Received into', ['asset'], money] },
  journal: { dr: ['Debit', EVERY], cr: ['Credit', EVERY] },
}
const NAMES = { expense: 'Spent', income: 'Received', due: 'Pay a due', transfer: 'Moved', advance: 'Pay in advance', receive: 'Receive a due', journal: 'Journal' }
const HEAD = { expense: 'dr', advance: 'dr', income: 'cr' } // the side that holds the head in these kinds
const HOW = { expense: [['now', 'Paid now'], ['later', 'Not paid yet'], ['advance', 'From advance']], income: [['now', 'Received now'], ['later', 'Not received yet']] }
const EMPTY = { due: 'Nothing is owed yet. Record an expense as “Not paid yet”, or add a liability under Accounts.', receive: 'Nothing is receivable yet. Record income as “Not received yet”, or add another asset under Accounts.' }
const num = (id) => (id ? Number(id.slice(1)) : null)
/* entries are never deleted: they are voided, and can be restored */
const VOID = { change: () => ({ voided_at: new Date().toISOString() }), done: 'Taken back. It is kept under Entries, Voided.' }, RESTORE = { change: () => ({ voided_at: null }), done: 'Entry restored' }

/* the two account choices for a kind: last used on this phone, or the first money account */
function defaults(book, kind) {
  const last = memo.get('last')?.[kind] || {}, r = { how: 'now' }
  for (const side of ['dr', 'cr']) {
    const [, types, only] = FORM[kind][side], ok = (a) => a && types.includes(a.type) && !a.archived && (!only || only(a))
    const pick = types[0] !== 'asset' || kind === 'transfer' || kind === 'journal' || only === owed // heads, liabilities and receivables are chosen each time
    r[side] = side === 'dr' && !['income', 'receive'].includes(kind) ? '' : ok(book.acc[last[side]]) ? last[side] : pick ? '' : C.cash(book).filter(ok).sort((a, b) => num(a.id) - num(b.id))[0]?.id || ''
  }
  return r
}

export default function EntryForm({ app, entry, onClose, onCopy }) {
  const { book, month, view, refresh, toast, rows } = app
  const old = entry?.id ? entry : null, copy = entry && !old && entry.p ? entry : null, sheet = useRef()
  const [ref, setRef] = useState(() => crypto.randomUUID()) // the same entry is never saved twice, even after a failed try
  const [init] = useState(() => (old || copy ? shape(book, entry) : { kind: 'expense', ...defaults(book, entry?.kind || 'expense'), ...entry })) // an entry, or what to begin from
  const [f, setF] = useState(() => {
    const now = C.today()
    return { ...init, amount: old || copy ? grouped(entry.p / 100) : '', note: entry?.description || '',
      date: old ? old.date : view === 'month' && month !== now.slice(0, 7) ? month + '-01' : now }
  })
  const [err, setErr] = useState(null), [busy, setBusy] = useState(false), [added, setAdded] = useState(null)
  const put = (change) => { setF((x) => ({ ...x, ...change })); setErr(null) }
  const row = old && rows.transactions.find((t) => String(t.id) === old.id)

  /* balances before this entry: an entry being changed is first taken out */
  const now = C.today(), on = C.okDate(f.date) && f.date > now ? f.date : now, ym = (C.okDate(f.date) ? f.date : now).slice(0, 7)
  const end = useMemo(() => C.totals(book, '', on), [book, on]), mon = useMemo(() => C.totals(book, ym + '-01', C.monthEnd(ym)), [book, ym])
  const bal = (a) => (a ? C.net(end, a) : 0)
  const head = HEAD[f.kind] && book.acc[f[HEAD[f.kind]]], how = HOW[f.kind]
  const payable = head && C.linked(book, head.id, 'liability'), prepaid = head && C.linked(book, head.id, 'asset'), receivable = prepaid // the linked asset of an income head
  const auto = how && f.how !== 'now' // the other account follows from the head
  const likely = useMemo(() => ({ dr: favourites(book, f.kind, 'dr'), cr: favourites(book, f.kind, 'cr') }), [book, f.kind])
  const past = useMemo(() => pastDetails(book, head?.id || f.dr), [book, head?.id, f.dr])
  const p = readAmount(f.amount)

  /* the two sides as they will be posted; a linked account that does not exist yet is given by name */
  const sides = { dr: book.acc[f.dr], cr: book.acc[f.cr] }
  if (auto && f.kind === 'expense') sides.cr = f.how === 'later' ? payable || (head && { name: head.name + ' payable', type: 'liability' }) : prepaid
  if (auto && f.kind === 'income') sides.dr = receivable || (head && { name: head.name + ' receivable', type: 'asset' })
  if (f.kind === 'advance') sides.dr = prepaid || (head && { name: 'Prepaid ' + head.name, type: 'asset' })

  const send = async (change, done, { more, undo } = {}) => {
    setBusy(true); setErr(null)
    const { data, error } = old ? await supabase.from('transactions').update(change).eq('id', old.id) : await supabase.from('transactions').insert({ ...change, ref }).select('id')
    const twice = error?.code === '23505' && !old // the first try did reach the database
    if (error && !twice) { setBusy(false); return setErr({ text: explain(error) }) }
    await refresh(); setBusy(false)
    const id = old?.id || data?.[0]?.id, back = undo && id && { label: 'Undo', run: async () => {
      const r = await supabase.from('transactions').update(undo.change()).eq('id', id)
      await refresh(); toast(r.error ? explain(r.error) : undo.done)
    } }
    if (more) { setRef(crypto.randomUUID()); setAdded(done); put({ amount: '', note: '', [HEAD[f.kind] || 'dr']: HEAD[f.kind] ? '' : f.dr }); return document.getElementById('f-amount')?.focus() }
    toast(done, back); sheet.current.close()
  }
  /* the payable, prepaid or receivable account of a head: made on first use, or an unlinked one of that name is linked */
  const ensure = async (type, name) => {
    const same = Object.values(book.acc).find((a) => a.type === type && !a.money && !a.head && a.name.toLowerCase() === name.toLowerCase())
    const t = supabase.from('accounts'), link = { head_id: num(head.id) }
    const { data, error } = same ? await t.update(link).eq('id', num(same.id)).select('id')
      : await t.insert({ name, type, ...(type === 'asset' && { money: false }), ...link }).select('id')
    if (error || !data?.[0]) throw error || new Error('The linked account could not be made.')
    return 'a' + data[0].id
  }
  const wrong = (at, text) => { setErr({ at, text }); document.getElementById(at ? 'f-' + at : 'f-amount')?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
  const save = async (more) => {
    if (busy) return
    const { kind } = f
    let { dr, cr } = f
    if (!(p > 0)) return wrong('amount', 'Enter an amount above zero.')
    const gap = auto ? !head && HEAD[kind] : !dr ? 'dr' : !cr ? 'cr' : null
    if (gap) return wrong(gap, `Choose “${FORM[kind][gap][0]}”.`)
    if (dr === cr) return wrong('dr', 'Both sides are the same account. Choose two different ones.')
    if (!C.okDate(f.date)) return wrong('date', 'Choose a valid date, from the year 2000 on.')
    const D = book.acc[dr], K = book.acc[cr], real = (a) => a && !C.nominal(a)
    if (kind === 'journal' && !real(D) && !real(K)) return wrong('cr', 'One side must be an asset or a liability account. To move an amount between two heads, pass it through an account in two entries.')
    if (kind === 'receive' && !old && p > bal(K)) return wrong('amount', `Only Rs ${rs(Math.max(0, bal(K)))} is receivable on ${K.name}.`)
    if (auto && f.how === 'advance') {
      if (!prepaid) return wrong('how', `No advance has been paid for ${head.name}. Record it under “Pay in advance” first.`)
      if (!old && p > bal(prepaid)) return wrong('amount', `Only Rs ${rs(Math.max(0, bal(prepaid)))} of the advance for ${head.name} is left.`)
    }
    if (kind === 'due' && !old && p > bal(D)) return wrong('amount', `Only Rs ${rs(Math.max(0, bal(D)))} is outstanding on ${D.name}.`)
    memo.set('last', { ...memo.get('last'), [kind]: { dr: f.dr, cr: f.cr } })
    try {
      setBusy(true)
      if (auto && kind === 'expense') cr = f.how === 'later' ? payable?.id || await ensure('liability', head.name + ' payable') : prepaid.id
      if (auto && kind === 'income') dr = receivable?.id || await ensure('asset', head.name + ' receivable')
      if (kind === 'advance') dr = prepaid?.id || await ensure('asset', 'Prepaid ' + head.name)
    } catch (e) { setBusy(false); return setErr({ text: explain(e) }) }
    /* the database keeps an entry as: one account, and either a head or a second account */
    const dh = dr[0] === 'c', ch = cr[0] === 'c', cat = dh ? dr : ch ? cr : null, own = dh ? cr : ch ? dr : cr
    const flow = cat && (book.acc[cat].type === 'expense' ? 'outflow' : 'inflow'), reversed = !!cat && (flow === 'outflow') !== dh
    send({ kind: flow || 'transfer', tx_date: f.date, amount: p / 100, note: f.note.trim() || null, account_id: num(own), category_id: num(cat), to_account_id: cat ? null : num(dr), reversed }, `Saved: Rs ${rs(p)}`, { more, undo: !old && VOID })
  }
  const makeHead = async (name) => {
    const { data, error } = await supabase.from('categories').insert({ name, kind: f.kind === 'income' ? 'inflow' : 'outflow' }).select('id')
    if (error) return { error: explain(error) }
    await refresh(); return { id: 'c' + data[0].id }
  }

  const pick = (side) => { const [label, types, only] = FORM[f.kind][side], isHead = HEAD[f.kind] === side; return (
    <Choose key={f.kind + side} id={'f-' + side} book={book} label={label} types={types} only={only} keep={init.kind === f.kind ? init[side] : undefined} value={f[side]} onChange={(id) => put({ [side]: id })}
      likely={likely[side]} balances={end} err={err?.at === side && err.text} empty={EMPTY[f.kind]} onCreate={isHead ? makeHead : undefined} />) }
  const gone = old?.void, yesterday = C.dayBefore(now)

  return (
    <Sheet ref={sheet} tall title={old ? 'Edit entry' : 'Add entry'} onClose={onClose} onSubmit={() => !gone && save()} foot={gone ? null : <>
      {!old && <button type="button" className="btn" id="f-more" disabled={busy} onClick={() => save(true)}>Save, add another</button>}
      <button className="btn main" disabled={busy}>{busy ? 'Saving' : old ? 'Save changes' : p > 0 ? `Save Rs ${rs(p)}` : 'Save'}</button></>}>
      {gone && <p className="warn">This entry is voided, so it is not counted in any figure. Restore it to use it again.</p>}
      {added && <p className="added" role="status"><Icon n="check" size={16} />{added}. Add the next one.</p>}
      <div className="fields" inert={gone}>
      <div className="kinds" role="group" aria-label="Kind of entry">{Object.keys(FORM).map((k) => <button key={k} type="button" className="chip" aria-pressed={f.kind === k} onClick={() => put({ kind: k, ...defaults(book, k) })}>{NAMES[k]}</button>)}</div>
      <Amount value={f.amount} onChange={(amount) => put({ amount })} start={!old} words={p > 0 ? inWords(p) : ''} err={err?.at === 'amount' && err.text} />
      {how ? <>{pick(HEAD[f.kind])}
        <div id="f-how" data-value={f.how}><Segments label={f.kind === 'income' ? 'Receipt' : 'Payment'} value={f.how} options={how} onChange={(x) => put({ how: x })} />{err?.at === 'how' && <p className="err" role="alert">{err.text}</p>}</div>
        {!auto && pick(HEAD[f.kind] === 'dr' ? 'cr' : 'dr')}</> : Object.keys(FORM[f.kind]).map(pick)}

      {f.kind === 'expense' && !auto && !old && payable && bal(payable) > 0 && <p className="tip" id="f-hint">Rs {rs(bal(payable))} of {head.name} is already outstanding. If this payment settles it, it should reduce that liability, not be charged as an expense again.{' '}
        <button type="button" className="link" onClick={() => put({ kind: 'due', dr: payable.id })}>Pay the due instead</button></p>}
      {f.kind === 'income' && !auto && !old && receivable && bal(receivable) > 0 && <p className="tip" id="f-hint">Rs {rs(bal(receivable))} of {head.name} is already receivable. If this receipt settles it, it should reduce that receivable, not be counted as income again.{' '}
        <button type="button" className="link" onClick={() => put({ kind: 'receive', cr: receivable.id })}>Receive the due instead</button></p>}
      {!gone && <Posting sides={sides} p={p > 0 ? p : 0} end={end} mon={mon} on={on} ym={ym} old={old} note={why(f, head, prepaid)} />}

      <label>Details<input id="f-desc" maxLength={200} list="f-past" placeholder="What was it for?" value={f.note} onChange={(e) => put({ note: e.target.value })} enterKeyHint="done" /></label>
      <datalist id="f-past">{past.map((x) => <option key={x} value={x} />)}</datalist>
      <div className="when"><label htmlFor="f-date">Date</label>
        <div className="chips"><button type="button" className="chip" aria-pressed={f.date === now} onClick={() => put({ date: now })}>Today</button><button type="button" className="chip" aria-pressed={f.date === yesterday} onClick={() => put({ date: yesterday })}>Yesterday</button>
          <input id="f-date" type="date" value={f.date} onChange={(e) => put({ date: e.target.value })} /></div>{err?.at === 'date' && <p className="err" role="alert">{err.text}</p>}</div>
      </div>
      {err && !['amount', 'dr', 'cr', 'how', 'date'].includes(err.at) && <p className="err" role="alert">{err.text}</p>}
      {old && <div className="old">
        <button type="button" className="btn" disabled={busy} onClick={() => onCopy(old)}><Icon n="copy" size={18} />Copy as new entry</button>
        <button type="button" className={'btn' + (gone ? '' : ' bad')} id="f-void" disabled={busy} onClick={() => (gone ? send(RESTORE.change(), RESTORE.done) : send(VOID.change(), 'Entry voided', { undo: RESTORE }))}><Icon n={gone ? 'arrow-counter-clockwise' : 'prohibit'} size={18} />{gone ? 'Restore entry' : 'Void entry'}</button>
        <small>Entered on {when(row?.created_at)}.{row?.updated_at && ` Last changed on ${when(row.updated_at)}.`}</small>
      </div>}
    </Sheet>
  )
}

/* the amount, with commas as it is typed, and in lakh or crore so that a wrong zero is seen at once */
function Amount({ value, onChange, start, words, err }) {
  const box = useRef(), caret = useRef(null)
  useLayoutEffect(() => { if (caret.current !== null && document.activeElement === box.current) { const at = Math.max(0, box.current.value.length - caret.current); box.current.setSelectionRange(at, at) } caret.current = null }, [value])
  return (
    <div className={'amount' + (err ? ' wrong' : '')}>
      <label htmlFor="f-amount">Rs</label><input ref={box} id="f-amount" aria-label="Amount in rupees" inputMode="decimal" autoComplete="off" placeholder="0" data-focus={start || undefined} value={value} style={{ '--len': Math.max(6, value.length) }}
        onChange={(e) => { caret.current = e.target.value.length - e.target.selectionEnd; onChange(grouped(e.target.value)) }} enterKeyHint="done" />
      {words && <small>{words}</small>}{err && <p className="err" role="alert">{err}</p>}
    </div>
  )
}

/* one line on what this kind does, in plain words */
function why(f, head, prepaid) {
  if (f.kind === 'expense' && f.how === 'later') return 'No money moves. The liability grows until you pay it with “Pay a due”.'
  if (f.kind === 'expense' && f.how === 'advance') return head && !prepaid ? `No advance has been paid for ${head.name} yet.` : 'No money moves. The advance paid earlier is used up.'
  if (f.kind === 'income' && f.how === 'later') return 'Counted as income now. Collect it later with “Receive a due”.'
  if (f.kind === 'due') return 'Reduces what you owe and your money. It is not an expense again.'
  if (f.kind === 'receive') return 'Reduces what is due to you and adds to your money. It is not income again.'
  if (f.kind === 'advance') return 'Held as an asset. It becomes an expense when used: Spent, “From advance”.'
  if (f.kind === 'journal') return 'For adjustments: a refund, a correction, writing off.'
  return ''
}

/* What will be posted, as a T-account: debit on the left, credit on the right, and each balance before and after */
function Posting({ sides, p, end, mon, on, ym, old, note }) {
  const half = (side, a) => {
    const word = <span className="side">{side === 'dr' ? 'Debit' : 'Credit'}</span>
    if (!a) return <div>{word}<b className="soft">Not chosen</b></div>
    const flow = a.id && C.nominal(a), own = C.TYPES[a.type].side
    let was = a.id ? C.net(flow ? mon : end, a) : 0
    if (old && a.id && (flow ? old.date.startsWith(ym) : old.date <= on)) was -= ((old.dr === a.id) - (old.cr === a.id)) * own * old.p // the entry as it was before this change
    const will = was + (side === 'dr' ? 1 : -1) * own * p, low = a.money && will < 0 && will < was
    return <div>{word}<b>{a.id ? C.tag(a) : a.name}</b><span className="num">{rs(was)} <i>becomes</i> <strong className={low ? 'red' : ''}>{rs(will)}</strong></span>
      {(flow || !a.id || low) && <small className={low ? 'red' : ''}>{low ? 'More than it holds' : flow ? `in ${C.monthName(ym)}` : 'new, linked to the head'}</small>}</div>
  }
  return (
    <section className="posting" id="f-post" aria-label="What will be posted">
      <div className="t-pair">{half('dr', sides.dr)}{half('cr', sides.cr)}</div>
      {note && <p className="soft" id="f-auto">{note}</p>}
    </section>
  )
}
