import { useState } from 'react'
import { supabase } from '../supabaseClient'
import { Cover, Secret } from './Login'

export default function SetPassword({ onDone }) {
  const [pw, setPw] = useState(''), [again, setAgain] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(null)

  const save = async (e) => {
    e.preventDefault()
    if (pw.length < 8) return setErr('Use at least 8 characters.')
    if (pw !== again) return setErr('The two passwords do not match. Tap the eye to compare them.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) return setErr(error.message)
    onDone()
  }

  return (
    <Cover title="Set your password" about="You will use it to sign in from now on." onSubmit={save}>
      <Secret fresh label="New password" value={pw} onChange={setPw} />
      <Secret fresh label="The same again" value={again} onChange={setAgain} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn main" disabled={busy}>{busy ? 'Saving' : 'Save password'}</button>
    </Cover>
  )
}
