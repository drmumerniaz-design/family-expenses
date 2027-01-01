import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import C from '../lib/core'
import { explain, loadRows, openBooks, phoneCopy, rs } from '../lib/books'
import Dashboard from './Dashboard'
import Month from './Month'
import Entries from './Entries'
import EntryForm from './EntryForm'
import Accounts, { AccountForm } from './Accounts'
import Reports from './Reports'
import More from './More'
import { Sheet } from './ui'

const TABS = { home: 'Home', month: 'Month', entries: 'Entries', accounts: 'Accounts', reports: 'Reports', more: 'Backup' }

export default function Books({ session }) {
  const [rows, setRows] = useState(null), [live, setLive] = useState(false), [error, setError] = useState(null)
  const [view, setView] = useState('home'), [month, setMonth] = useState(C.today().slice(0, 7))
  const [entry, setEntry] = useState(undefined), [account, setAccount] = useState(undefined), [report, setReport] = useState(null)
  const [checking, setChecking] = useState(false), [note, setNote] = useState(null), turn = useRef(0)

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
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 3500); return () => clearTimeout(t) }, [note])

  const book = useMemo(() => rows && openBooks(rows), [rows])

  if (error && ['PGRST205', 'PGRST202', '42501', '42P01', '42703'].includes(error.code)) return (
    <div className="center-screen"><div className="card narrow"><h2>One setup step is left</h2>
      <p>The database is not set up yet. In Supabase, open <b>SQL Editor</b>, paste the file <code>supabase/setup.sql</code> and tap <b>Run</b>.</p>
      <button className="main" onClick={refresh}>I have done it, try again</button></div></div>)
  if (!book) return <div className="center-screen">{error ? <div className="card narrow"><p className="err">{explain(error)}</p><button className="main" onClick={refresh}>Try again</button></div> : <p className="muted">Opening your books…</p>}</div>

  const go = (v) => { setReport(null); setView(v); window.scrollTo(0, 0) }
  const app = {
    book, rows, live, month, setMonth, view, session, refresh, go, toast: setNote,
    openEntry: (e) => live ? setEntry(e || null) : setNote('Read-only until the connection is back.'),
    openAccount: (a, kind) => setAccount(a || (kind ? { kind } : null)), // kind: open the form for a new one of that kind
    openLedger: (id, dates) => { setReport({ account: id, dates, n: Date.now() }); setView('reports'); window.scrollTo(0, 0) },
  }
  const review = C.review(book, C.today()), tb = C.report(book, 'trial', { from: '', to: '9999-12-31' })[0].rows.at(-1)[0]

  return (
    <>
      {!live && <div id="notice" role="status">{error || !session ? 'Not connected. Showing the copy saved on this phone, read-only.' : 'Connecting… showing the copy saved on this phone.'}</div>}
      <header><h1>{rows.name}: expenses</h1><button id="check" className="link" onClick={() => setChecking(true)}>{review.length ? `Check: ${review.length} to review` : 'Check: all clear'}</button></header>
      <main>
        {view === 'home' && <Dashboard app={app} />}
        {view === 'month' && <Month app={app} />}
        {view === 'entries' && <Entries app={app} />}
        {view === 'accounts' && <Accounts app={app} />}
        {view === 'reports' && <Reports key={report?.n} app={app} start={report} />}
        {view === 'more' && <More app={app} />}
      </main>
      {['home', 'month', 'entries'].includes(view) && <button id="add" disabled={!live} onClick={() => app.openEntry()}>+ Add entry</button>}
      <nav aria-label="Sections">{Object.entries(TABS).map(([v, n]) => <button key={v} aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}>{n}</button>)}</nav>
      {entry !== undefined && <EntryForm key={entry ? entry.id || 'copy' : 'new'} app={app} entry={entry} onClose={() => setEntry(undefined)} onCopy={(e) => setEntry({ ...e, id: null, void: false })} />}
      {account !== undefined && <AccountForm app={app} account={account} onClose={() => setAccount(undefined)} />}
      {checking && <Sheet title="Books check" onClose={() => setChecking(false)}>
        <p>Debits Rs {rs(tb[2].p)}, credits Rs {rs(tb[3].p)}. {tb[2].p === tb[3].p ? 'They agree.' : <b className="red">They differ.</b>}</p>
        {review.map((q, i) => <div key={i} style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}><p>{q.t}</p>
          {live && <button type="button" className="link" onClick={() => { setChecking(false); q.e ? app.openEntry(q.e) : app.openAccount(q.a) }}>{q.e ? 'Open entry' : 'Set opening balance'}</button>}</div>)}
        {!review.length && <p>Nothing needs your attention.</p>}</Sheet>}
      {note && <div id="toast" role="status">{note}</div>}
    </>
  )
}
