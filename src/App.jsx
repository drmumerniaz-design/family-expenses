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

  if (!isConfigured) return (
    <main className="gate"><div className="panel"><h2>Setup needed</h2>
      <p>The app is not connected to Supabase yet. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> as environment variables (in Vercel: Settings, Environment Variables), then open Deployments and choose <b>Redeploy</b>.</p>
      <p className="soft">Address found: <code>{configInfo.url || '(missing)'}</code>. Key: {configInfo.hasKey ? 'present' : '(missing)'}.</p></div></main>
  )
  if (loadingAuth) return <main className="gate late"><p className="soft">Opening…</p></main> // shown only when it takes longer than a moment
  if (!session) return offline ? <Books session={null} /> : <Login />
  if (needsPassword) return <SetPassword onDone={() => setNeedsPassword(false)} />

  return <Books key={session.user.id} session={session} />
}
