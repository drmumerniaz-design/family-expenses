import { useState } from 'react'
import { supabase, linkFailed } from '../supabaseClient'

function explain(m) {
  if (/fetch|network/i.test(m)) return `${m} — the app cannot reach Supabase. Check VITE_SUPABASE_URL in Vercel and redeploy.`
  if (/invalid login/i.test(m)) return `${m}. If you were just invited, open the invite email link first to set your password, or use "Forgot password".`
  if (/api key/i.test(m)) return `${m} — check VITE_SUPABASE_ANON_KEY in Vercel and redeploy.`
  return m
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(linkFailed ? { type: 'error', text: 'That email link has expired or was already used. Type your email and tap "Forgot password" to get a new one.' } : null)

  const signIn = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setMsg({ type: 'error', text: explain(error.message) })
    setBusy(false)
  }

  const forgot = async () => {
    if (!email) return setMsg({ type: 'error', text: 'Type your email first, then tap "Forgot password".' })
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })
    setMsg(error
      ? { type: 'error', text: error.message }
      : { type: 'ok', text: 'Check your email for a link to set a new password.' })
    setBusy(false)
  }

  return (
    <div className="center-screen">
      <form className="card narrow" onSubmit={signIn}>
        <div className="logo">💰</div>
        <h2>Family Expenses</h2>
        <p className="muted">Sign in with the email you were invited with.</p>
        <label>Email
          <input type="email" autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>Password
          <input type="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {msg && <p className={msg.type === 'error' ? 'error' : 'success'}>{msg.text}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Please wait…' : 'Sign in'}</button>
        <button type="button" className="link" onClick={forgot} disabled={busy}>Forgot password?</button>
      </form>
    </div>
  )
}
