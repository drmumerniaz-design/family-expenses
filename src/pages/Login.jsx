import { useState } from 'react'
import { supabase, linkFailed } from '../supabaseClient'
import { Braid, Mark, Rosette } from '../ui/Engraving'
import { Icon } from '../ui/Icon'

function explain(m) {
  if (/fetch|network|load failed/i.test(m)) return 'No connection. Check the internet and try again.'
  if (/invalid login/i.test(m)) return 'That email and password do not match. Tap the eye to see what you typed, and check for capital letters.'
  if (/rate limit|too many|security purposes/i.test(m)) return 'Too many tries. Wait a few minutes, then try again.'
  if (/not authorized/i.test(m)) return 'The app can send email only to its owner. Ask the person who set it up to give you a new password.'
  if (/api key/i.test(m)) return 'The app is not connected properly: its database key was refused. Tell the person who set it up.'
  return m
}

/* A password one can look at before sending it */
export function Secret({ label, value, onChange, fresh, id }) {
  const [seen, setSeen] = useState(false)
  return (
    <label>{label}<span className="secret"><input id={id} type={seen ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck="false" value={value} onChange={(e) => onChange(e.target.value)} required />
      <button type="button" aria-label={seen ? 'Hide password' : 'Show password'} aria-pressed={seen} onClick={() => setSeen(!seen)}><Icon n={seen ? 'eye-slash' : 'eye'} size={20} /></button></span></label>
  )
}

/* The page before the books: the cover, then the form */
export function Cover({ title, about, onSubmit, children }) {
  return (
    <main className="cover">
      <div className="front"><Rosette seed="family" /><Mark size={56} /><h1>Family Expenses</h1><p>Your own account books, kept to proper double entry.</p><Braid /></div>
      <form className="inside" onSubmit={onSubmit}><h2>{title}</h2><p className="soft">{about}</p>{children}</form>
    </main>
  )
}

export default function Login() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(linkFailed ? { bad: true, text: 'That email link has expired or was already used. Type your email and tap “Forgot password” for a new one.' } : null)

  const signIn = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setMsg({ bad: true, text: explain(error.message) })
    setBusy(false)
  }
  const forgot = async () => {
    if (!email.trim()) return setMsg({ bad: true, text: 'Type your email first, then tap “Forgot password”.' })
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin })
    setMsg(error ? { bad: true, text: explain(error.message) } : { text: 'Check your email for a link to set a new password. If nothing comes in a few minutes, ask the person who set up the app.' })
    setBusy(false)
  }

  return (
    <Cover title="Sign in" about="Each person has separate books. Use your own email." onSubmit={signIn}>
      <label>Email<input type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <Secret label="Password" value={password} onChange={setPassword} />
      {msg && <p className={msg.bad ? 'err' : 'ok'} role="alert">{msg.text}</p>}
      <button className="btn main" disabled={busy}>{busy ? 'One moment' : 'Sign in'}</button>
      <button type="button" className="link" onClick={forgot} disabled={busy}>Forgot password?</button>
    </Cover>
  )
}
