import { useEffect, useState } from 'react'
import { supabase, isConfigured, arrivedFromEmailLink, configInfo } from './supabaseClient'
import { phoneCopy } from './lib/books'
import Login from './pages/Login'
import SetPassword from './pages/SetPassword'
import Books from './pages/Books'

export default function App() {
  const [session, setSession] = useState(null)
  const [loadingAuth, setLoadingAuth] = useState(true)
  const [needsPassword, setNeedsPassword] = useState(arrivedFromEmailLink)
  const [offline, setOffline] = useState(false) // no internet to renew the login, but a copy is on this phone

  useEffect(() => {
    if (!isConfigured) return
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      if (!data.session && !navigator.onLine) setOffline(Boolean(await phoneCopy.get()))
      setLoadingAuth(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (s) setOffline(false)
      if (event === 'PASSWORD_RECOVERY') setNeedsPassword(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  if (!isConfigured) {
    return (
      <div className="center-screen">
        <div className="card narrow">
          <h2>Setup needed</h2>
          <p>
            The app is not connected to Supabase yet. Add <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> as environment variables (in Vercel: Settings →
            Environment Variables), then go to Deployments → ⋯ → <b>Redeploy</b>.
          </p>
          <p className="muted small">
            Detected URL: <code>{configInfo.url || '(missing)'}</code> · key: {configInfo.hasKey ? 'present' : '(missing)'}
          </p>
        </div>
      </div>
    )
  }

  if (loadingAuth) return <div className="center-screen muted">Loading…</div>
  if (!session) return offline ? <Books session={null} /> : <Login />
  if (needsPassword) return <SetPassword onDone={() => setNeedsPassword(false)} />

  return <Books key={session.user.id} session={session} />
}
