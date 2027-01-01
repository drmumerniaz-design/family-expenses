import { useState } from 'react'
import { supabase } from '../supabaseClient'
import { explain, fileName, makeBackup, memo, phoneCopy, readBackup, saveFile, when } from '../lib/books'
import { applyTheme } from '../lib/theme'
import C from '../lib/core'
import { Icon } from '../ui/Icon'
import { Segments, Top } from '../ui/Top'
import { fullExcel } from './Reports'

export default function Settings({ app }) {
  return <>
    <Top app={app} back title="Backup and settings" />
    <div className="two-up"><div><Save app={app} /><Restore app={app} /></div><div><Names app={app} /><Look /><Login app={app} /></div></div>
  </>
}

function Save({ app }) {
  const { rows, book, toast, session } = app, n = rows.transactions.length, mark = 'backup-' + session?.user.id
  const [last, setLast] = useState(memo.get(mark)), days = last && Math.floor((Date.now() - last.at) / 864e5), due = n > 0 && (!last || (n > last.n && days >= 7))
  const save = async () => {
    if (!await saveFile(`Expenses_${fileName(rows.name)}_backup_${C.today()}.json`, new Blob([JSON.stringify(makeBackup(rows), null, 1)], { type: 'application/json' }))) return
    const b = { at: Date.now(), n }; memo.set(mark, b); setLast(b); toast('Backup sent to this phone’s files')
  }
  return (
    <section className="panel stack"><div className="head"><h2>Save a backup</h2></div>
      <p className={'verdict ' + (due ? 'bad' : 'good')}><Icon n={due ? 'warning-circle' : 'seal-check'} size={28} /><span><b>{last ? `Last backup ${when(last.at)}` : 'No backup from this phone yet'}</b><small>{last ? (n > last.n ? `${n - last.n} ${n - last.n === 1 ? 'entry' : 'entries'} added since` : `All ${n} entries are in it`) : `${n} ${n === 1 ? 'entry' : 'entries'} to save`}</small></span></p>
      <p className="soft">One file with every entry, head, budget and closed month of yours. The database keeps no automatic backups, so save one every week or two.</p>
      <button className="btn main" id="b-save" onClick={save}><Icon n="device-mobile" size={20} />Save backup to this phone</button>
      <button className="btn" id="b-xls" onClick={() => fullExcel(book, rows.name).catch(() => toast('Could not make the Excel file. Check the connection and try again.'))}><Icon n="file-xls" size={20} />Save a full Excel copy</button>
      <small className="soft">A copy from {when(rows.savedAt)} is also kept on this phone by itself, so you can read the books without internet.</small></section>
  )
}

function Restore({ app }) {
  const { rows, live, refresh, toast, session } = app
  const [plan, setPlan] = useState(null), [msg, setMsg] = useState(null), [busy, setBusy] = useState(false)
  const read = async (e) => {
    const file = e.target.files[0]; e.target.value = ''
    if (!file) return
    const p = readBackup(await file.text(), rows, session.user.id)
    setPlan(p); setMsg(p ? null : 'This is not a readable backup file, so nothing was changed.')
  }
  const run = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('restore_backup', { b: plan.data })
    setBusy(false)
    if (error) return setMsg(explain(error))
    setPlan(null); setMsg(null); await refresh(); toast(`${data} entries brought in`)
  }
  return (
    <section className="panel stack"><div className="head"><h2>Bring in a backup</h2></div>
      <p className="soft">Works with this app's backup and with a backup from the Expense Ledger in Claude. You see what it holds first. Nothing is deleted or overwritten.</p>
      <label className={'btn file' + (live ? '' : ' off')}><Icon n="upload-simple" size={18} />Choose a backup file<input id="b-file" type="file" accept=".json,application/json" disabled={!live} onChange={read} /></label>
      {plan && <div id="b-plan" className="stack"><p>Backup of {when(plan.data.savedAt)} with {plan.data.entries.length} entries. <b>{plan.missing}</b> are not in your books yet.</p>
        <button className="btn main" id="b-go" disabled={busy} onClick={run}>{busy ? 'Bringing in' : plan.missing ? `Bring in ${plan.missing} entries` : 'Bring in missing heads and balances'}</button></div>}
      {msg && <p className="err" role="alert">{msg}</p>}</section>
  )
}

function Names({ app }) {
  const { session, rows, live, refresh, toast } = app
  const [name, setName] = useState(rows.name), [err, setErr] = useState(null)
  const save = async (e) => {
    e.preventDefault()
    if (!name.trim()) return setErr('Enter your name.')
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', session.user.id)
    if (error) return setErr(explain(error))
    setErr(null); await refresh(); toast('Name saved')
  }
  return (
    <form className="panel stack" onSubmit={save}><div className="head"><h2>Your name</h2></div>
      <label>Shown at the top and in your file names<input id="n-me" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      {err && <p className="err" role="alert">{err}</p>}<button className="btn" disabled={!live || name.trim() === rows.name}>Save name</button></form>
  )
}

function Look() {
  const [look, setLook] = useState(memo.get('look') || 'auto')
  const pick = (x) => { setLook(x); memo.set('look', x); applyTheme() }
  return <section className="panel stack"><div className="head"><h2>Appearance</h2></div><Segments id="s-look" label="Appearance" value={look} options={[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]} onChange={pick} /></section>
}

function Login({ app }) {
  return (
    <section className="panel stack"><div className="head"><h2>Your login</h2></div><p>{app.session?.user.email}<br /><span className="soft">These books are yours alone. Nobody else in the family can see them in the app.</span></p>
      <button className="btn" onClick={async () => { await phoneCopy.clear(); await supabase.auth.signOut({ scope: 'local' }) }}><Icon n="sign-out" size={18} />Sign out of this phone</button><small className="soft">Signing out also removes the copy kept on this phone.</small></section>
  )
}
