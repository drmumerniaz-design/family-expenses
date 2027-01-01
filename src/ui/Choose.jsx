import { useEffect, useMemo, useRef, useState } from 'react'
import C from '../lib/core'
import { rs } from '../lib/books'
import { short } from '../lib/view'
import { Icon, Tile } from './Icon'
import { Sheet } from './Sheet'

const PLACE = { asset: 'Assets', liability: 'Liabilities', income: 'Income heads', expense: 'Expense heads' }

/* Choosing a head or an account: the likely ones are one tap away, all of them are one tap further with a search.
   Heads are shown as icons, accounts with their balances.
   types, only: what may be chosen. keep: also allow this one, though hidden. likely: ids, the most used first. */
export function Choose({ book, id, label, types, only, keep, value, onChange, likely = [], balances, err, empty, onCreate }) {
  const [all, setAll] = useState(false), [first] = useState(value)
  const heads = types.every((t) => t === 'expense' || t === 'income'), room = heads ? 7 : 5
  const allowed = useMemo(() => types.flatMap((t) => C.byType(book, t)).filter((a) => (!a.archived && !a.system && (!only || only(a))) || a.id === keep), [book, types, only, keep])
  const quick = useMemo(() => {
    if (allowed.length <= room) return allowed
    const lead = likely.map((x) => allowed.find((a) => a.id === x)).filter(Boolean)
    return [...new Set([allowed.find((a) => a.id === first), ...lead, ...allowed].filter(Boolean))].slice(0, room)
  }, [allowed, likely, first, room])
  const chosen = allowed.find((a) => a.id === value), shown = chosen && !quick.includes(chosen) ? [...quick.slice(0, room - 1), chosen] : quick, rest = allowed.length > shown.length
  const more = (rest || onCreate) && allowed.length > 0
  return (
    <fieldset id={id} className={'choose' + (err ? ' wrong' : '')} data-value={value || ''}>
      <legend>{label}</legend>
      <div className={heads ? 'icons' : 'chips'}>
        {shown.map((a) => heads
          ? <button key={a.id} type="button" className="pickhead" aria-pressed={a.id === value} title={C.tag(a)} onClick={() => onChange(a.id)}><Tile book={book} a={a} size={48} /><span>{short(a.name)}</span></button>
          : <button key={a.id} type="button" className="chip face" aria-pressed={a.id === value} title={C.tag(a)} onClick={() => onChange(a.id)}>
            <Tile book={book} a={a} size={26} /><span>{short(a.name)}</span>{balances && !C.nominal(a) && <small className="num">{rs(C.net(balances, a))}</small>}</button>)}
        {more && (heads
          ? <button type="button" className="pickhead" id={id + '-all'} onClick={() => setAll(true)}><span className="tile plain" style={{ '--s': '48px' }}><Icon n={rest ? 'magnifying-glass' : 'plus'} size={20} /></span><span>{rest ? 'All heads' : 'New head'}</span></button>
          : <button type="button" className="chip more" id={id + '-all'} onClick={() => setAll(true)}><Icon n="magnifying-glass" size={16} />All accounts</button>)}
      </div>
      {!allowed.length && <p className="soft">{empty}{onCreate && <> <button type="button" className="link" id={id + '-all'} onClick={() => setAll(true)}>Add one</button></>}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      {all && <Finder book={book} title={label} list={allowed} types={types} value={value} balances={balances} onCreate={onCreate} onPick={onChange} onClose={() => setAll(false)} />}
    </fieldset>
  )
}

/* The full list, grouped, with a search by name or code. none: a button that chooses nothing. */
export function Finder({ book, title, list, types, value, balances, none, onPick, onClose, onCreate }) {
  const [q, setQ] = useState(''), [err, setErr] = useState(null), [busy, setBusy] = useState(false), sheet = useRef(), field = useRef()
  useEffect(() => { if (matchMedia('(hover: hover)').matches) field.current?.focus() }, []) // on a phone the keyboard would hide the list
  const t = q.trim().toLowerCase(), hit = list.filter((a) => !t || a.name.toLowerCase().includes(t) || String(a.code).startsWith(t))
  const pick = (id) => { onPick(id); sheet.current.close() }
  const exact = list.some((a) => a.name.toLowerCase() === t)
  const create = async () => {
    setBusy(true); setErr(null)
    const r = await onCreate(q.trim())
    setBusy(false)
    if (r.error) return setErr(r.error)
    pick(r.id)
  }
  return (
    <Sheet ref={sheet} title={title} light tall onClose={onClose} onSubmit={() => hit.length && t && pick(hit[0].id)}>
      <label className="search"><Icon n="magnifying-glass" size={18} /><input ref={field} type="search" className="find" aria-label={'Search ' + title} placeholder="Search by name or code" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="done" /></label>
      {none && <button type="button" className="btn" onClick={() => pick('')}>{none}</button>}
      {types.map((type) => {
        const rows = hit.filter((a) => a.type === type)
        return rows.length > 0 && (
          <section key={type} className="find-group">{types.length > 1 && <h3>{PLACE[type]}</h3>}
            {rows.map((a) => (
              <button key={a.id} type="button" className="line pick" aria-current={a.id === value || undefined} onClick={() => pick(a.id)}>
                <Tile book={book} a={a} /><span className="what"><b>{a.name}</b><small>{a.code}</small></span>
                {balances && !C.nominal(a) ? <span className="num">{rs(C.net(balances, a))}</span> : a.id === value && <Icon n="check" size={18} />}
              </button>))}
          </section>)
      })}
      {!hit.length && <p className="soft">Nothing here is called “{q.trim()}”.</p>}
      {onCreate && t && !exact && <button type="button" className="btn" id="find-new" disabled={busy} onClick={create}><Icon n="plus" size={16} />{busy ? 'Adding…' : `Add “${q.trim()}” as a new head`}</button>}
      {err && <p className="err" role="alert">{err}</p>}
    </Sheet>
  )
}
