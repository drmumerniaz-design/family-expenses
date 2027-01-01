import C from '../lib/core'
import { nice, rs } from '../lib/books'

/* Where things stand today: money, this month so far, and every ledger's balance. Reads only. */
export default function Dashboard({ app }) {
  const { book, go, openLedger } = app, now = C.today(), ym = now.slice(0, 7)
  const end = C.totals(book, '', now), mon = C.totals(book, ym + '-01', now)
  const have = C.cash(book).filter((a) => !a.archived || C.net(end, a)), other = C.byType(book, 'asset').filter((a) => !a.money && C.net(end, a)), owe = C.byType(book, 'liability').filter((a) => C.net(end, a))
  const money = C.sumMoney(book, end), assets = C.sumType(book, end, 'asset'), owed = C.sumType(book, end, 'liability')
  const inc = C.sumType(book, mon, 'income'), exp = C.sumType(book, mon, 'expense'), today = C.sumType(book, C.totals(book, now, now), 'expense')
  const all = C.position(book, now) // real accounts carried forward; income and expense heads for this month only
  const groups = ['asset', 'liability', 'equity', 'income', 'expense'].map((type) => ({ type, rows: all.filter((x) => x.a.type === type) })).filter((g) => g.rows.length)
  const dr = all.reduce((s, x) => s + Math.max(x.v, 0), 0), cr = all.reduce((s, x) => s + Math.max(-x.v, 0), 0)
  const line = (label, v, cls = '') => <div><span>{label}</span><span className={'num ' + cls}>{v}</span></div>

  return (
    <section className="stack">
      <div className="card" id="d-top">
        <p className="soft">Money in hand today, {nice(now)}</p>
        <p className={'big' + (money < 0 ? ' red' : '')}>Rs {rs(money)}</p>
        <div className="sum" style={{ marginTop: 12 }}>
          {have.map((a) => <div key={a.id}><span>{a.name}</span><span className={'num' + (C.net(end, a) < 0 ? ' red' : '')}>{rs(C.net(end, a))}</span></div>)}
          {other.map((a) => <div key={a.id}><span>Asset: {a.name}</span><span className={'num' + (C.net(end, a) < 0 ? ' red' : '')}>{rs(C.net(end, a))}</span></div>)}
          {owe.map((a) => <div key={a.id}><span>Liability: {a.name}</span><span className="num">{rs(-C.net(end, a))}</span></div>)}
          {line(owed || other.length ? 'Net worth (assets less liabilities)' : 'Total', rs(assets - owed), assets - owed < 0 ? 'red' : '')}
        </div>
      </div>
      <div className="card" id="d-month">
        <div className="row between"><h3>{C.monthName(ym)} so far</h3><button className="link" onClick={() => go('month')}>Open month</button></div>
        <div className="sum">
          {line('Received', rs(inc), 'good')}
          {line('Spent', rs(exp))}
          {line(inc >= exp ? 'Saved' : 'Overspent', rs(inc - exp), inc < exp ? 'red' : '')}
        </div>
        <small>Spent today: Rs {rs(today)}</small>
      </div>
      <div className="card" id="d-ledgers">
        <h3>All ledgers, balances today</h3>
        <small>Assets, liabilities and capital carry forward. Income and expense heads show {C.monthName(ym)} only: earlier months are closed to 3100.</small>
        {all.length === 0 ? <p className="soft">No entries yet. Tap “+ Add entry” to start.</p> : <>
          <div className="scroll"><table>
            <thead><tr><th>Ledger</th><th className="r">Debit</th><th className="r">Credit</th></tr></thead>
            <tbody>
              {groups.map((g) => [
                <tr key={g.type} className="group"><td colSpan={3}>{C.TYPES[g.type].many}</td></tr>,
                ...g.rows.map(({ a, v }) => (
                  <tr key={a.id}>
                    <td>{a.system ? C.tag(a) : <button className="link ledger" onClick={() => openLedger(a.id)}>{C.tag(a)}</button>}</td>
                    <td className="r">{v > 0 ? rs(v) : ''}</td><td className="r">{v < 0 ? rs(-v) : ''}</td>
                  </tr>)),
              ])}
              <tr className="total"><td>Total</td><td className="r">{rs(dr)}</td><td className="r">{rs(cr)}</td></tr>
            </tbody>
          </table></div>
          <p className={dr === cr ? 'good' : 'err'} id="d-check">{dr === cr ? 'Balanced: debits equal credits.' : 'Not balanced. Open Check at the top.'}</p>
        </>}
      </div>
    </section>
  )
}
