import { useEffect, useMemo, useState } from 'react'
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend,
} from 'recharts'
import { supabase } from '../supabaseClient'
import {
  currentMonth, monthRange, shiftMonth, monthLabel, formatMoney, sumBy,
} from '../lib/format'
import MonthPicker from './MonthPicker'
import TxRow from './TxRow'

const COLORS = ['#0f766e', '#f59e0b', '#6366f1', '#ef4444', '#10b981', '#ec4899',
  '#3b82f6', '#84cc16', '#a855f7', '#f97316', '#14b8a6', '#64748b']

export const TX_SELECT = '*, categories(name), profiles(display_name)'

export default function Dashboard({ ctx, onEdit }) {
  const [month, setMonth] = useState(currentMonth())
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      const from = monthRange(shiftMonth(month, -5)).from
      const to = monthRange(month).to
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

  const monthRows = useMemo(() => rows.filter((r) => r.tx_date.startsWith(month)), [rows, month])
  const inflow = sumBy(monthRows, 'inflow')
  const outflow = sumBy(monthRows, 'outflow')
  const balance = inflow - outflow

  const byCategory = useMemo(() => {
    const map = {}
    monthRows.filter((r) => r.kind === 'outflow').forEach((r) => {
      const name = r.categories?.name || 'Uncategorised'
      map[name] = (map[name] || 0) + Number(r.amount)
    })
    return Object.entries(map).map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
  }, [monthRows])

  const trend = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5))
    return months.map((m) => {
      const mr = rows.filter((r) => r.tx_date.startsWith(m))
      return { month: monthLabel(m, true), Inflow: sumBy(mr, 'inflow'), Outflow: sumBy(mr, 'outflow') }
    })
  }, [rows, month])

  const byMember = useMemo(() => {
    const map = {}
    monthRows.filter((r) => r.kind === 'outflow').forEach((r) => {
      const n = r.profiles?.display_name || '—'
      map[n] = (map[n] || 0) + Number(r.amount)
    })
    return Object.entries(map).sort((a, b) => b[1] - a[1])
  }, [monthRows])

  const money = (v) => formatMoney(v, ctx.currency)
  const compact = (v) => Intl.NumberFormat(undefined, { notation: 'compact' }).format(v)

  return (
    <div className="page">
      <MonthPicker value={month} onChange={setMonth} />
      {error && <p className="error">{error}</p>}

      <div className="stats">
        <div className="stat pos"><span>Inflow</span><strong>{money(inflow)}</strong></div>
        <div className="stat neg"><span>Outflow</span><strong>{money(outflow)}</strong></div>
        <div className={`stat balance ${balance >= 0 ? 'pos' : 'neg'}`}>
          <span>Balance</span><strong>{money(balance)}</strong>
        </div>
      </div>

      {loading ? <p className="muted">Loading…</p> : (
        <>
          <section className="card">
            <h3>Where the money went</h3>
            {byCategory.length === 0 ? <p className="muted">No expenses this month yet.</p> : (
              <>
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={byCategory} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                      {byCategory.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => money(v)} />
                  </PieChart>
                </ResponsiveContainer>
                <ul className="legend">
                  {byCategory.map((c, i) => (
                    <li key={c.name}>
                      <span className="dot" style={{ background: COLORS[i % COLORS.length] }} />
                      <span className="lname">{c.name}</span>
                      <span className="lval">{money(c.value)}</span>
                      <span className="lpct">{outflow ? Math.round((c.value / outflow) * 100) : 0}%</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="card">
            <h3>Last 6 months</h3>
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={trend} margin={{ top: 5, right: 5, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={11} tickFormatter={compact} />
                <Tooltip formatter={(v) => money(v)} />
                <Legend />
                <Bar dataKey="Inflow" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Outflow" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </section>

          {byMember.length > 0 && (
            <section className="card">
              <h3>Spending by family member</h3>
              <ul className="legend">
                {byMember.map(([name, v]) => (
                  <li key={name}><span className="lname">{name}</span><span className="lval">{money(v)}</span></li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <h3>Recent entries</h3>
            {monthRows.length === 0 ? <p className="muted">Nothing recorded this month.</p>
              : monthRows.slice(0, 8).map((tx) => (
                <TxRow key={tx.id} tx={tx} currency={ctx.currency} onClick={onEdit} />
              ))}
          </section>
        </>
      )}
    </div>
  )
}
