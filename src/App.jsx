import { useCallback, useEffect, useState } from 'react'
import { supabase, isConfigured, arrivedFromEmailLink, configInfo } from './supabaseClient'
import Login from './pages/Login'
import SetPassword from './pages/SetPassword'
import Dashboard from './pages/Dashboard'
import TxForm from './pages/TxForm'
import Transactions from './pages/Transactions'
import More from './pages/More'

const TABS = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'add', label: 'Add', icon: '➕' },
  { id: 'list', label: 'Entries', icon: '📋' },
  { id: 'more', label: 'More', icon: '⚙️' },
]

export default function App() {
  const [session, setSession] = useState(null)
  const [loadingAuth, setLoadingAuth] = useState(true)
  const [needsPassword, setNeedsPassword] = useState(arrivedFromEmailLink)
  const [tab, setTab] = useState('home')
  const [editing, setEditing] = useState(null) // transaction being edited
  const [lookups, setLookups] = useState({ categories: [], profiles: [], settings: null })
  const [loadError, setLoadError] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (!isConfigured) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoadingAuth(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setNeedsPassword(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const loadLookups = useCallback(async () => {
    const [cats, profs, sets] = await Promise.all([
      supabase.from('categories').select('*').order('kind').order('name'),
      supabase.from('profiles').select('*').order('display_name'),
      supabase.from('app_settings').select('*').eq('id', 1).single(),
    ])
    const firstError = [cats, profs, sets].find((r) => r.error)?.error
    setLoadError(firstError ? `${firstError.message}${firstError.hint ? ' — ' + firstError.hint : ''}` : null)
    setLookups({
      categories: cats.data || [],
      profiles: profs.data || [],
      settings: sets.data || { currency: 'PKR', family_name: 'Our Family' },
    })
  }, [])

  useEffect(() => {
    if (session) loadLookups()
  }, [session, loadLookups])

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
  if (!session) return <Login />
  if (needsPassword) return <SetPassword onDone={() => setNeedsPassword(false)} />

  const ctx = {
    session,
    ...lookups,
    currency: lookups.settings?.currency || 'PKR',
    reloadLookups: loadLookups,
    refreshKey,
  }

  const startEdit = (tx) => {
    setEditing(tx)
    setTab('add')
  }

  const afterSave = () => {
    setEditing(null)
    setRefreshKey((k) => k + 1)
    setTab('list')
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">{lookups.settings?.family_name || 'Family'} · Expenses</span>
      </header>

      <main className="content">
        {loadError && (
          <p className="error">
            Could not load data from the database: {loadError}. Check that <code>supabase/schema.sql</code> was
            run in the Supabase SQL Editor.{' '}
            <button className="link" onClick={loadLookups}>Retry</button>
          </p>
        )}
        {tab === 'home' && <Dashboard ctx={ctx} onEdit={startEdit} />}
        {tab === 'add' && (
          <TxForm
            key={editing?.id || 'new'}
            ctx={ctx}
            tx={editing}
            onSaved={afterSave}
            onCancel={() => { setEditing(null); setTab('list') }}
          />
        )}
        {tab === 'list' && <Transactions ctx={ctx} onEdit={startEdit} />}
        {tab === 'more' && <More ctx={ctx} />}
      </main>

      <nav className="bottomnav">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'active' : ''}
            onClick={() => { if (t.id === 'add') setEditing(null); setTab(t.id) }}
          >
            <span className="icon">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
