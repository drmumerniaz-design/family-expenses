export function formatMoney(value, currency = 'PKR') {
  const n = Number(value) || 0
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }).format(n)
  } catch {
    return `${currency} ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
  }
}

const pad = (n) => String(n).padStart(2, '0')

export function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function currentMonth() {
  return todayISO().slice(0, 7) // "YYYY-MM"
}

export function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return { from: `${ym}-01`, to: `${ym}-${pad(last)}` }
}

export function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

export function monthLabel(ym, short = false) {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: short ? 'short' : 'long',
    year: short ? '2-digit' : 'numeric',
  })
}

export function dateLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short',
  })
}

export function sumBy(rows, kind) {
  return rows.filter((r) => r.kind === kind).reduce((s, r) => s + Number(r.amount), 0)
}

export function toCSV(rows) {
  const header = ['Date', 'Type', 'Category', 'Amount', 'Method', 'Note', 'Entered by']
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = rows.map((r) =>
    [r.tx_date, r.kind, r.categories?.name, r.amount, r.method, r.note, r.profiles?.display_name]
      .map(esc).join(',')
  )
  return [header.join(','), ...lines].join('\n')
}

export function downloadFile(name, content, type = 'text/csv') {
  const blob = new Blob(['﻿' + content], { type: `${type};charset=utf-8` })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
