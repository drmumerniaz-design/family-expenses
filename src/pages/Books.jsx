import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import C from '../lib/core'
import { Layers, useBack, useLayers } from '../lib/back'
import { explain, loadRows, openBooks, phoneCopy, rs, when } from '../lib/books'
import { Mark, Rosette } from '../ui/Engraving'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Sheet'
import { CheckButton, SettingsButton } from '../ui/Top'
import Home from './Home'
import Month from './Month'
import Entries from './Entries'
import EntryForm from './EntryForm'
import Accounts, { AccountForm } from './Accounts'
import Account from './Account'
import Reports, { Report } from './Reports'
import Settings from './Settings'

const TABS = [['home', 'Home', 'house-simple'], ['month', 'Month', 'calendar-blank'], ['entries', 'Entries', 'receipt'], ['accounts', 'Accounts', 'wallet'], ['reports', 'Reports', 'chart-bar']]
const SCREENS = { home: Home, month: Month, entries: Entries, accounts: Accounts, reports: Reports, account: Account, report: Report, settings: Settings }
const HOME = { view: 'home' }

export default function Books({ session }) {
  const [rows, setRows] = useState(null), [live, setLive] = useState(false), [error, setError] = useState(null)
  const [path, setPath] = useState([HOME]), [month, setMonth] = useState(C.today().slice(0, 7)) // path: the screens gone through, the last one is showing
  const [entry, setEntry] = useState(undefined), [account, setAccount] = useState(undefined)
  const [checking, setChecking] = useState(false), [note, setNote] = useState(null)
  const turn = useRef(0), kept = useRef({}), scroll = useRef(0), layers = useLayers()

  const me = session?.user.id // the session object changes whenever the login is renewed; the person does not

  const refresh = useCallback(async () => {
    if (!me) return
    const mine = ++turn.current
    try {
      const r = await loadRows()
      if (mine !== turn.current) return // a newer load has started
      setRows(r); setLive(true); setError(null); phoneCopy.set({ ...r, user: me })
    } catch (e) {
      if (mine !== turn.current) return
      setLive(false); setError(e)
    }
  }, [me])

  useEffect(() => {
    phoneCopy.get().then((c) => { if (c && (!me || c.user === me)) setRows((r) => r || c) })
    refresh()
    const back = () => { if (document.visibilityState === 'visible') refresh() } // pick up what was added on another phone
    document.addEventListener('visibilitychange', back); window.addEventListener('online', back)
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('online', back) }
  }, [refresh, me])
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), note.act ? 6000 : 3500); return () => clearTimeout(t) }, [note])

  const show = (next, y = 0) => { scroll.current = y; setPath(next) }
  const back = () => setPath((p) => { scroll.current = p.at(-2)?.y || 0; return p.length > 1 ? p.slice(0, -1) : p })
  useBack(path.length - 1 + layers.open, () => (layers.top() || back)())
  useEffect(() => { window.history.scrollRestoration = 'manual' }, [])
  useLayoutEffect(() => { window.scrollTo(0, scroll.current) }, [path])

  const book = useMemo(() => rows && openBooks(rows), [rows])
  const review = useMemo(() => (book ? C.review(book, C.today()) : []), [book])

  /* on a computer, the N key starts a new entry */
  const add = useRef()
  useEffect(() => {
    const on = (e) => { if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('dialog') && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); add.current?.click() } }
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on)
  }, [])

  if (error && ['PGRST205', 'PGRST202', '42501', '42P01', '42703'].includes(error.code)) return (
    <main className="gate"><div className="panel"><h2>One setup step is left</h2>
      <p>The database is not set up yet. In Supabase, open <b>SQL Editor</b>, paste the file <code>supabase/setup.sql</code> and tap <b>Run</b>.</p>
      <button className="btn main" onClick={refresh}>I have done it, try again</button></div></main>)
  if (!book) return error
    ? <main className="gate"><div className="panel"><p className="err">{explain(error)}</p><button className="btn main" onClick={refresh}>Try again</button></div></main>
    : <Opening />

  const say = (text, act) => setNote({ text, act, n: Date.now() })
  const write = (fn) => (...a) => (live ? fn(...a) : say('Read-only until the connection is back.'))
  const app = {
    book, rows, live, month, setMonth, session, refresh, review, kept: kept.current, toast: say, back, view: path.at(-1).view,
    go: (view, keep) => { if (keep) kept.current[view] = { ...kept.current[view], ...keep }; show(view === 'home' ? [HOME] : [HOME, { view, n: Date.now() }]) },
    open: (view, params) => show([...path.slice(0, -1), { ...path.at(-1), y: window.scrollY }, { view, ...params, n: Date.now() }]),
    openLedger: (id, dates) => app.open('account', { id, dates }),
    openEntry: write((e) => setEntry(e || null)), // an entry to change, a { kind, dr, cr, how } to begin from, or nothing
    openAccount: write((a, kind) => setAccount(a || (kind ? { kind } : null))), // kind: open the form for a new one of that kind
    openCheck: () => setChecking(true),
  }
  const { view, n, ...params } = path.at(-1), Screen = SCREENS[view], tab = path.findLast((p) => TABS.some(([k]) => k === p.view)).view
  const press = (k) => (k === tab && path.at(-1).view === k ? window.scrollTo({ top: 0, behavior: 'smooth' }) : app.go(k))

  return (
    <Layers.Provider value={layers.add}>
      <div className="app">
        <nav className="bar" aria-label="Sections">
          <div className="brand"><Rosette seed={rows.name} /><Mark size={36} /><p><b>{rows.name}</b><span>Family Expenses</span></p></div>
          <div className="tabs">{TABS.map(([k, name, icon]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => press(k)}><Icon n={icon} size={24} /><span>{name}</span></button>)}</div>
          <button id="add" ref={add} className="add" aria-keyshortcuts="n" disabled={!live} onClick={() => app.openEntry()}><Icon n="plus" size={24} /><span>Add entry</span><kbd aria-hidden="true">N</kbd></button>
          <div className="foot"><CheckButton app={app} wide /><SettingsButton app={app} wide /></div>
        </nav>
        <main className={'screen ' + view}>
          {!live && <p id="notice" role="status"><Icon n="cloud-slash" size={18} />{error || !session ? 'Not connected. Showing the copy saved on this phone, read-only.' : 'Connecting. Showing the copy saved on this phone.'}</p>}
          <Screen key={view + (n || '')} app={app} {...params} />
        </main>
        {entry !== undefined && <EntryForm key={entry ? entry.id || 'from' + entry.n : 'new'} app={app} entry={entry} onClose={() => setEntry(undefined)} onCopy={(e) => setEntry({ ...e, id: null, void: false, n: Date.now() })} />}
        {account !== undefined && <AccountForm app={app} account={account} onClose={() => setAccount(undefined)} />}
        {checking && <Check app={app} onClose={() => setChecking(false)} />}
        {note && <div id="toast" key={note.n} role="status"><span>{note.text}</span>{note.act && <button onClick={() => { setNote(null); note.act.run() }}>{note.act.label}</button>}</div>}
      </div>
    </Layers.Provider>
  )
}

function Opening() {
  return <div className="app"><main className="screen home waiting" aria-busy="true"><header className="top"><div className="title"><h1>Opening your books</h1><p>One moment</p></div></header><div className="ghost note" /><div className="ghost" /><div className="ghost" /></main></div>
}

/* What an accountant would query, and whether both sides agree */
function Check({ app, onClose }) {
  const { book, review, live, rows, refresh, openEntry, openAccount } = app, sheet = useRef(), [busy, setBusy] = useState(false)
  const tb = C.report(book, 'trial', { from: '', to: '9999-12-31' })[0].rows.at(-1)[0], level = tb[2].p === tb[3].p
  const fix = (q) => { onClose(); q.e ? openEntry(q.e) : openAccount(q.a) }
  return (
    <Sheet ref={sheet} title="Books check" light onClose={onClose}>
      <p className={'verdict ' + (level ? 'good' : 'bad')}><Icon n={level ? 'seal-check' : 'warning-circle'} size={28} /><span><b>{level ? 'Debits and credits agree' : 'Debits and credits differ'}</b><small>{level ? `Rs ${rs(tb[2].p)} on each side` : `Debits Rs ${rs(tb[2].p)}, credits Rs ${rs(tb[3].p)}`}</small></span></p>
      {review.length > 0 && <div className="asks">{review.map((q, i) => <div key={i}><p>{q.t}</p>{live && <button type="button" className="link" onClick={() => fix(q)}>{q.e ? 'Open entry' : 'Set opening balance'}</button>}</div>)}</div>}
      {!review.length && <p>Nothing needs your attention.</p>}
      <p className="soft">Last updated {when(rows.savedAt)}. <button type="button" className="link" disabled={busy} onClick={async () => { setBusy(true); await refresh(); setBusy(false) }}>{busy ? 'Updating' : 'Update now'}</button></p>
    </Sheet>
  )
}
