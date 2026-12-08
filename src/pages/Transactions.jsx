import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { currentMonth, monthRange, formatMoney, sumBy, dateLabel, toCSV, downloadFile } from '../lib/format'
import MonthPicker from './MonthPicker'
import TxRow from './TxRow'
import { TX_SELECT } from './Dashboard'

export default function Transactions({ ctx, onEdit }) {
  const [month, setMonth] = useState(currentMonth())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [kind, setKind] = useState('')
  const [cat, setCat] = useState('')
  const [member, setMember] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      const { from, to } = monthRange(month)
      const { data, error } = await supabase
        .from('transactions').select(TX_SELECT)
        .gte('tx_date', from).lte('tx_date', to)
        .order('tx_date', { ascending: false }).order('id', { ascending: false })
        .limit(5000)
      if (cancelled) return
      setError(error?.message || null)
      setRows(data || [])
      setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [month, ctx.refreshKey])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return rows.filter((r) =>
      (!kind || r.kind === kind) &&
      (!cat || String(r.category_id) === cat) &&
      (!member || r.created_by === member) &&
      (!needle || (r.note || '').toLowerCase().includes(needle) ||
        (r.categories?.name || '').toLowerCase().includes(needle))
    )
  }, [rows, kind, cat, member, q])

  const groups = useMemo(() => {
    const g = []
    filtered.forEach((r) => {
      const last = g[g.length - 1]
      if (last && last.date === r.tx_date) last.items.push(r)
      else g.push({ date: r.tx_date, items: [r] })
    })
    return g
  }, [filtered])

  const inflow = sumBy(filtered, 'inflow')
  const outflow = sumBy(filtered, 'outflow')

  const exportCSV = () => downloadFile(`expenses-${month}.csv`, toCSV(filtered))

  return (
    <div className="page">
      <MonthPicker value={month} onChange={setMonth} />

      <div className="filters">
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All types</option>
          <option value="outflow">Outflow</option>
          <option value="inflow">Inflow</option>
        </select>
        <select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {ctx.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={member} onChange={(e) => setMember(e.target.value)}>
          <option value="">Everyone</option>
          {ctx.profiles.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
        </select>
        <input type="search" placeholder="Search notes…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="summarybar">
        <span className="pos">+{formatMoney(inflow, ctx.currency)}</span>
        <span className="neg">−{formatMoney(outflow, ctx.currency)}</span>
        <button className="small secondary" onClick={exportCSV} disabled={!filtered.length}>⬇ CSV</button>
      </div>

      {error && <p className="error">{error}</p>}
      {loading ? <p className="muted">Loading…</p>
        : groups.length === 0 ? <p className="muted">No entries match.</p>
          : groups.map((g) => (
            <section key={g.date} className="card daygroup">
              <div className="dayhead">
                <span>{dateLabel(g.date)}</span>
                <span className="muted small">
                  {formatMoney(sumBy(g.items, 'inflow') - sumBy(g.items, 'outflow'), ctx.currency)}
                </span>
              </div>
              {g.items.map((tx) => <TxRow key={tx.id} tx={tx} currency={ctx.currency} onClick={onEdit} />)}
            </section>
          ))}
    </div>
  )
}
