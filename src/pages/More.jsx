import { useState } from 'react'
import { supabase } from '../supabaseClient'
import { explain, fileName, makeBackup, memo, phoneCopy, readBackup, saveFile, when } from '../lib/books'
import C from '../lib/core'
import { fullExcel } from './Reports'

export default function More({ app }) {
  return <section className="stack"><h2>Backup and settings</h2><Save app={app} /><Restore app={app} /><Names app={app} />
    <div className="card stack"><h3>Your login</h3><p className="soft">These books are yours alone. Nobody else in the family can see them in the app.</p><p>{app.session?.user.email}</p>
      <button onClick={async () => { await phoneCopy.clear(); await supabase.auth.signOut({ scope: 'local' }) }}>Sign out of this phone</button><small>Signing out also removes the automatic copy kept on this phone.</small></div></section>
}

function Save({ app }) {
  const { rows, book, toast, session } = app, n = rows.transactions.length, mark = 'backup-' + session?.user.id
  const [last, setLast] = useState(memo.get(mark))
  const save = async () => {
    if (!await saveFile(`Expenses_${fileName(rows.name)}_backup_${C.today()}.json`, new Blob([JSON.stringify(makeBackup(rows), null, 1)], { type: 'application/json' }))) return
    const b = { at: Date.now(), n }; memo.set(mark, b); setLast(b); toast('Backup sent to this phone’s files.')
  }
  return (
    <div className="card stack"><h3>Save a backup on this phone</h3>
      <p>{last ? `Last backup from this phone: ${when(last.at)}, ${last.n} entries.${n > last.n ? ` ${n - last.n} added since.` : ''}` : `No backup saved from this phone yet. There are ${n} entries.`}</p>
      <p className="soft">One file with every entry, head, budget and closed month of yours. The database plan has no automatic backups, so save one every week or two.</p>
      <button className="main" id="b-save" onClick={save}>Save backup to phone</button>
      <button id="b-xls" onClick={() => fullExcel(book, rows.name).catch(() => toast('Could not make the Excel file. Check the connection and try again.'))}>Save full Excel copy</button>
      <small>An automatic copy from {when(rows.savedAt)} is also kept on this phone, so you can read the books without internet.</small></div>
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
    <div className="card stack"><h3>Bring in a backup</h3>
      <p className="soft">Works with this app's backup and with a backup from the Expense Ledger in Claude. You see what it holds first. Nothing is deleted or overwritten.</p>
      <label>Backup file<input id="b-file" type="file" accept=".json,application/json" disabled={!live} onChange={read} /></label>
      {plan && <div id="b-plan"><p>Backup of {when(plan.data.savedAt)} with {plan.data.entries.length} entries. <b>{plan.missing}</b> are not in your books yet.</p>
        <button className="main" id="b-go" disabled={busy} onClick={run} style={{ marginTop: 10 }}>{busy ? 'Bringing in…' : plan.missing ? `Bring in ${plan.missing} entries` : 'Bring in missing heads and balances'}</button></div>}
      {msg && <p className="err" role="alert">{msg}</p>}</div>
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
    setErr(null); await refresh(); toast('Saved')
  }
  return (
    <form className="card stack" onSubmit={save}><h3>My name</h3>
      <label>Shown at the top and in your file names<input id="n-me" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      {err && <p className="err" role="alert">{err}</p>}<button disabled={!live}>Save name</button></form>
  )
}
