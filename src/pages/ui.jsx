import { useEffect, useRef } from 'react'
import C from '../lib/core'
import { rs, nice } from '../lib/books'

export function Sheet({ title, onClose, onSubmit, children }) {
  const ref = useRef()
  useEffect(() => { const d = ref.current; if (!d.open) d.showModal() }, [])
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit?.() }}>
        <div className="row between"><h3>{title}</h3><button type="button" className="link" onClick={onClose}>{onSubmit ? 'Cancel' : 'Close'}</button></div>
        {children}
      </form>
    </dialog>
  )
}

export function AccountOptions({ book, types, keep, all, only }) {
  return types.map((t) => {
    const list = C.byType(book, t).filter((a) => all || (!a.archived && !a.system && (!only || only(a))) || a.id === keep)
    return list.length > 0 && <optgroup key={t} label={C.TYPES[t].many}>{list.map((a) => <option key={a.id} value={a.id}>{C.tag(a)}</option>)}</optgroup>
  })
}

function Item({ e, app }) {
  const { book, openEntry } = app, inc = e.kind === 'income'
  const head = book.acc[inc ? e.cr : e.dr], other = book.acc[inc ? e.dr : e.cr]
  const due = other.type === 'liability', pre = other.type === 'asset' && !other.money // an expense not paid in money
  const line = e.rev ? `Journal: debit ${book.acc[e.dr].name}, credit ${book.acc[e.cr].name}` : e.kind === 'transfer' ? (head.type === 'liability' && other.money ? `Paid ${head.name} from ${other.name}` : head.money && other.type === 'asset' && !other.money ? `Received ${other.name} into ${head.name}` : head.head && head.type === 'asset' && other.money ? `Advance to ${head.name} from ${other.name}` : `${other.name} to ${head.name}`)
    : inc ? `${head.name}, ${other.money || other.type !== 'asset' ? 'into' : 'not yet received:'} ${other.name}` : `${head.name}, ${due ? 'not yet paid: ' : pre ? 'from advance: ' : 'from '}${other.name}`
  return (
    <button className={'item' + (e.void ? ' void' : '')} onClick={() => openEntry(e)}>
      <strong>{e.description || head.name}</strong>
      <span className={'num' + (inc ? ' good' : '')}>{inc ? '+' : ''}{rs(e.p)}</span>
      <small>{line}{e.void ? ', voided' : ''}</small>
    </button>
  )
}
export function Days({ list, app }) {
  return list.map((e, i) => (
    <div key={e.id}>
      {list[i - 1]?.date !== e.date && <div className="day">{nice(e.date)}</div>}
      <Item e={e} app={app} />
    </div>
  ))
}

const isNum = (c) => c && typeof c === 'object'
const show = (c) => (isNum(c) ? ('p' in c ? rs(c.p) : (c.pct * 100).toFixed(2) + '%') : c)
export function Table({ t }) {
  const right = t.head.map((_, i) => t.rows.some(([c]) => isNum(c[i])))
  return (
    <>
      <h3 style={{ marginTop: 20 }}>{t.name}</h3>
      <div className="scroll"><table>
        <thead><tr>{t.head.map((h, i) => <th key={i} className={right[i] ? 'r' : ''}>{h}</th>)}</tr></thead>
        <tbody>{t.rows.map(([c, k], r) => <tr key={r} className={k || ''}>{c.map((x, i) => <td key={i} className={right[i] ? 'r' : C.isDate(x) ? 'd' : ''}>{show(x)}</td>)}</tr>)}</tbody>
      </table></div>
    </>
  )
}
