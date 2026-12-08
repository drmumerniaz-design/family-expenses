import { useState } from 'react'
import { supabase } from '../supabaseClient'

const CURRENCIES = ['PKR', 'INR', 'SAR', 'AED', 'QAR', 'KWD', 'OMR', 'BHD', 'USD', 'GBP', 'EUR', 'CAD', 'AUD']

export default function More({ ctx }) {
  return (
    <div className="page">
      <Profile ctx={ctx} />
      <Categories ctx={ctx} />
      <Settings ctx={ctx} />
      <section className="card">
        <h3>Account</h3>
        <p className="muted small">Signed in as {ctx.session.user.email}</p>
        <button className="secondary" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </section>
    </div>
  )
}

function Profile({ ctx }) {
  const me = ctx.profiles.find((p) => p.id === ctx.session.user.id)
  const [name, setName] = useState(me?.display_name || '')
  const [msg, setMsg] = useState(null)

  const save = async () => {
    if (!name.trim()) return
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', ctx.session.user.id)
    setMsg(error ? error.message : 'Saved ✓')
    if (!error) ctx.reloadLookups()
  }

  return (
    <section className="card">
      <h3>My name</h3>
      <p className="muted small">Shown next to the entries you add.</p>
      <div className="inline">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Abu, Ammi" />
        <button className="primary" onClick={save}>Save</button>
      </div>
      {msg && <p className="small">{msg}</p>}
    </section>
  )
}

function Categories({ ctx }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState('outflow')
  const [err, setErr] = useState(null)
  const [showArchived, setShowArchived] = useState(false)

  const add = async () => {
    if (!name.trim()) return
    const { error } = await supabase.from('categories').insert({ name: name.trim(), kind })
    if (error) return setErr(error.message.includes('duplicate') ? 'That category already exists.' : error.message)
    setErr(null)
    setName('')
    ctx.reloadLookups()
  }

  const rename = async (c) => {
    const n = window.prompt('New name for this category:', c.name)
    if (!n || !n.trim() || n.trim() === c.name) return
    const { error } = await supabase.from('categories').update({ name: n.trim() }).eq('id', c.id)
    setErr(error?.message || null)
    ctx.reloadLookups()
  }

  const toggleArchive = async (c) => {
    const { error } = await supabase.from('categories').update({ archived: !c.archived }).eq('id', c.id)
    setErr(error?.message || null)
    ctx.reloadLookups()
  }

  const remove = async (c) => {
    if (!window.confirm(`Delete "${c.name}"?`)) return
    const { error } = await supabase.from('categories').delete().eq('id', c.id)
    if (error) {
      setErr(`"${c.name}" is used by existing entries, so it can't be deleted. Archive it instead to hide it.`)
    } else {
      setErr(null)
    }
    ctx.reloadLookups()
  }

  const list = ctx.categories.filter((c) => showArchived || !c.archived)

  return (
    <section className="card">
      <h3>Categories</h3>
      <div className="inline">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category name" />
        <select value={kind} onChange={(e) => setKind(e.target.value)} className="narrowsel">
          <option value="outflow">Outflow</option>
          <option value="inflow">Inflow</option>
        </select>
        <button className="primary" onClick={add}>Add</button>
      </div>
      {err && <p className="error small">{err}</p>}

      {['inflow', 'outflow'].map((k) => (
        <div key={k}>
          <h4 className={k === 'inflow' ? 'pos' : 'neg'}>{k === 'inflow' ? 'Inflow' : 'Outflow'}</h4>
          <ul className="catlist">
            {list.filter((c) => c.kind === k).map((c) => (
              <li key={c.id} className={c.archived ? 'archived' : ''}>
                <span>{c.name}{c.archived ? ' (archived)' : ''}</span>
                <span className="actions">
                  <button className="link" onClick={() => rename(c)}>Rename</button>
                  <button className="link" onClick={() => toggleArchive(c)}>{c.archived ? 'Restore' : 'Archive'}</button>
                  <button className="link danger-text" onClick={() => remove(c)}>Delete</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <label className="check">
        <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
        Show archived categories
      </label>
    </section>
  )
}

function Settings({ ctx }) {
  const [family, setFamily] = useState(ctx.settings?.family_name || '')
  const [currency, setCurrency] = useState(ctx.settings?.currency || 'PKR')
  const [msg, setMsg] = useState(null)

  const save = async () => {
    const { error } = await supabase.from('app_settings')
      .update({ family_name: family.trim() || 'Our Family', currency }).eq('id', 1)
    setMsg(error ? error.message : 'Saved ✓')
    if (!error) ctx.reloadLookups()
  }

  return (
    <section className="card">
      <h3>Family settings</h3>
      <p className="muted small">These apply to everyone in the family.</p>
      <label>Family name
        <input value={family} onChange={(e) => setFamily(e.target.value)} />
      </label>
      <label>Currency
        <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <button className="primary" onClick={save}>Save settings</button>
      {msg && <p className="small">{msg}</p>}
    </section>
  )
}
