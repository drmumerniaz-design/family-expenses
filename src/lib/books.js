/* Everything between the database, the phone and the accounting engine. */
import Core from './core'
import { supabase } from '../supabaseClient'

const TYPE = { inflow: 'income', outflow: 'expense' }
export const KIND = { expense: 'outflow', income: 'inflow', transfer: 'transfer' }

/* Supabase returns at most 1,000 rows a request, so read page by page until all are in. */
async function all(table) {
  const size = 1000
  const page = async (n, count) => {
    const r = await supabase.from(table).select('*', count ? { count: 'exact' } : {})
      .order(table === 'closed_months' ? 'month' : 'id').range(n * size, n * size + size - 1)
    if (r.error) throw r.error
    return r
  }
  const first = await page(0, true)
  if (first.data.length >= first.count) return first.data
  if (first.data.length !== size) throw new Error('The database returned fewer rows than expected.')
  const rest = await Promise.all(Array.from({ length: Math.ceil(first.count / size) - 1 }, (_, i) => page(i + 1)))
  const rows = first.data.concat(...rest.map((r) => r.data))
  if (rows.length < first.count) throw new Error('Some entries did not load.')
  return rows
}

export async function loadRows() {
  const [accounts, categories, transactions, closed_months, profiles] = await Promise.all(
    ['accounts', 'categories', 'transactions', 'closed_months', 'profiles'].map(all)) // the database returns only this person's own rows
  return { savedAt: new Date().toISOString(), accounts, categories, transactions, closed_months, name: profiles[0]?.display_name || 'My' }
}

/* Database rows → double entry: spending debits the category and credits the account it was paid from. */
export function openBooks(rows) {
  const ledgers = {}, expenses = {}, periods = {}
  for (const a of rows.accounts) ledgers['a' + a.id] = { name: a.name, type: a.type, money: a.money, opening: a.opening, openedOn: a.opened_on, archived: a.archived, code: a.code, head: a.head_id ? 'c' + a.head_id : '' }
  for (const c of rows.categories) ledgers['c' + c.id] = { name: c.name, type: TYPE[c.kind], budget: c.budget, archived: c.archived, code: c.code }
  for (const t of rows.transactions) {
    const head = t.category_id ? 'c' + t.category_id : 'missing', acc = 'a' + t.account_id
    let [dr, cr] = t.kind === 'transfer' ? ['a' + t.to_account_id, acc] : t.kind === 'inflow' ? [acc, head] : [head, acc]
    if (t.reversed && t.kind !== 'transfer') [dr, cr] = [cr, dr] // a journal entry that credits an expense head or debits an income head
    expenses[t.id] = { date: t.tx_date, amount: t.amount, description: t.note, dr, cr, void: !!t.voided_at, rev: !!t.reversed, createdAt: t.created_at }
  }
  for (const m of rows.closed_months) periods[m.month] = { status: 'closed' }
  return Core.open({ ledgers, expenses, periods })
}

/* ---------- the copy kept on this phone (IndexedDB) ---------- */
const idb = (mode, fn) => new Promise((done, fail) => {
  const o = indexedDB.open('family-expenses', 1)
  o.onupgradeneeded = () => o.result.createObjectStore('kv')
  o.onerror = () => fail(o.error)
  o.onsuccess = () => {
    const tx = o.result.transaction('kv', mode), r = fn(tx.objectStore('kv'))
    tx.oncomplete = () => { o.result.close(); done(r.result) }
    tx.onerror = () => { o.result.close(); fail(tx.error) }
  }
})
export const phoneCopy = {
  get: () => idb('readonly', (s) => s.get('own')).catch(() => null),
  // 'copy' held everyone's entries while the books were shared, so it is removed
  set: (v) => idb('readwrite', (s) => { s.delete('copy'); return s.put(v, 'own') }).catch(() => null),
  clear: () => idb('readwrite', (s) => s.clear()).catch(() => null),
}
export const memo = {
  get(k) { try { return JSON.parse(localStorage.getItem('fe-' + k)) } catch { return null } },
  set(k, v) { try { localStorage.setItem('fe-' + k, JSON.stringify(v)) } catch { /* private window */ } },
}

/* ---------- backup ---------- */
export function makeBackup(rows) {
  const acc = Object.fromEntries(rows.accounts.map((a) => [a.id, a])), cat = Object.fromEntries(rows.categories.map((c) => [c.id, c]))
  return {
    app: 'family-expenses', format: 2, savedAt: new Date().toISOString(),
    accounts: rows.accounts.map(({ name, type, money, opening, opened_on, archived, head_id }) => ({ name, type, money: money !== false, opening, opened_on, archived, head: cat[head_id]?.name ?? null, head_kind: cat[head_id]?.kind ?? null })),
    categories: rows.categories.map(({ name, kind, budget, archived }) => ({ name, kind, budget, archived })),
    entries: rows.transactions.map((t) => ({
      ref: t.ref, date: t.tx_date, kind: t.kind, amount: t.amount, category: cat[t.category_id]?.name ?? null,
      account: acc[t.account_id].name, account_type: acc[t.account_id].type,
      to_account: acc[t.to_account_id]?.name ?? null, to_account_type: acc[t.to_account_id]?.type ?? null,
      note: t.note, reversed: !!t.reversed, created_by: t.created_by, created_at: t.created_at, voided_at: t.voided_at,
    })),
    closed_months: rows.closed_months.map(({ month, closing_balance }) => ({ month, closing_balance })),
  }
}

/* A backup from the personal Expense Ledger app inside Claude, turned into this app's shape */
function fromClaudeLedger(d) {
  const L = {
    cash: { name: 'Cash in hand', type: 'asset' }, bank: { name: 'Bank account', type: 'asset' },
    'inc-salary': { name: 'Salary', type: 'income' }, 'inc-other': { name: 'Other income', type: 'income' }, ...d.ledgers,
  }
  const type = (id) => L[id]?.type || 'expense', money = (id) => ['asset', 'liability'].includes(type(id))
  const entries = Object.entries(d.expenses).map(([id, e]) => {
    const dr = e.dr || e.ledgerId, cr = e.cr || 'cash'
    const kind = type(dr) === 'expense' ? 'outflow' : type(cr) === 'income' ? 'inflow' : 'transfer'
    const head = kind === 'outflow' ? dr : cr, own = kind === 'inflow' ? dr : cr
    if (!money(own) || (kind === 'transfer' && !money(dr))) throw new Error('unreadable')
    return {
      ref: 'claude-' + id, date: e.date, kind, amount: e.amount, category: kind === 'transfer' ? null : L[head]?.name ?? null,
      account: L[own].name, account_type: type(own), to_account: kind === 'transfer' ? L[dr].name : null, to_account_type: kind === 'transfer' ? type(dr) : null,
      note: e.description || null, created_at: /T/.test(e.createdAt || '') ? e.createdAt : null, voided_at: e.void ? new Date().toISOString() : null,
    }
  })
  const list = Object.entries(L)
  return {
    savedAt: d.savedAt, entries, closed_months: [],
    accounts: list.filter(([id]) => money(id)).map(([, a]) => ({ name: a.name, type: a.type, opening: a.opening || 0, opened_on: a.opening ? a.openedOn : null, archived: !!a.archived })),
    categories: list.filter(([id]) => !money(id)).map(([, c]) => ({ name: c.name, kind: c.type === 'income' ? 'inflow' : 'outflow', budget: c.budget || null, archived: !!c.archived })),
  }
}

export const fileName = (s) => s.replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '')

export function readBackup(text, rows, me) {
  try {
    let d = JSON.parse(text)
    if (d.app === 'expense-ledger') d = fromClaudeLedger(d)
    else if (d.app !== 'family-expenses') return null
    const ok = [d.accounts, d.categories, d.entries, d.closed_months].every(Array.isArray) &&
      d.entries.every((e) => e.ref && Core.okDate(e.date) && Core.paisa(e.amount) > 0 && ['inflow', 'outflow', 'transfer'].includes(e.kind) && e.account)
    if (!ok) return null
    // a file saved while the books were shared holds everyone's entries: take only this person's
    if (d.entries.some((e) => e.created_by === me)) d.entries = d.entries.filter((e) => e.created_by === me)
    const have = new Set(rows.transactions.map((t) => t.ref))
    return { data: d, missing: d.entries.filter((e) => !have.has(e.ref)).length }
  } catch { return null }
}

/* ---------- saving files on the phone ---------- */
export async function saveFile(name, blob) {
  const file = new File([blob], name, { type: blob.type })
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (apple && navigator.canShare?.({ files: [file] })) { // iPhone home-screen apps save through the share sheet
    try { await navigator.share({ files: [file] }); return true } catch (e) { if (e.name === 'AbortError') return false }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return true
}

/* ---------- Excel ---------- */
const isNum = (c) => c && typeof c === 'object'
function toSheet(XLSX, { title, sub, tables }) {
  const rows = [[title], [sub]], sums = [], fmt = []
  for (const t of tables) {
    rows.push([], [t.name], t.head)
    const start = rows.length
    for (const [c] of t.rows) rows.push(c.map((x, i) => {
      if (!isNum(x)) return x
      fmt.push([rows.length, i, 'p' in x ? '#,##0.00;[Red]-#,##0.00' : '0.00%'])
      return 'p' in x ? x.p / 100 : x.pct
    }))
    // totals become live formulas wherever the rows above really add up to them
    const end = rows.length - 1, last = t.rows.at(-1), body = t.rows.slice(0, -1)
    if (last?.[1] === 'total' && body.length && !body.some((r) => r[1] === 'total')) {
      last[0].forEach((x, i) => { if (isNum(x) && 'p' in x && body.reduce((s, r) => s + (r[0][i]?.p || 0), 0) === x.p) sums.push([end, i, start]) })
    }
  }
  const ws = XLSX.utils.aoa_to_sheet(rows), at = (r, c) => XLSX.utils.encode_cell({ r, c })
  for (const [r, c, z] of fmt) ws[at(r, c)].z = z
  for (const [r, c, s] of sums) ws[at(r, c)].f = `SUM(${at(s, c)}:${at(r - 1, c)})`
  ws['!cols'] = Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => ({ wch: i === 0 ? 30 : i === 1 && rows.some((r) => typeof r[1] === 'string' && r[1].length > 12) ? 34 : 16 }))
  return ws
}
export async function saveExcel(name, sheets) {
  const XLSX = await import('xlsx'), wb = XLSX.utils.book_new(), used = new Set()
  for (const s of sheets) {
    const base = s.tab.replace(/[\\/?*[\]:]/g, ' ').slice(0, 27).trim() || 'Sheet'
    let n = base, i = 2
    while (used.has(n.toLowerCase())) n = `${base} ${i++}`
    used.add(n.toLowerCase())
    XLSX.utils.book_append_sheet(wb, toSheet(XLSX, s), n)
  }
  return saveFile(name, new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
}

/* ---------- words ---------- */
export function explain(e) {
  const m = e?.message || String(e)
  if (/MONTH_CLOSED/.test(m)) return `${Core.monthName(m.match(/\d{4}-\d{2}/)[0])} is closed. Reopen it under Month first.`
  if (/WRONG_CATEGORY/.test(m)) return 'That head does not match the kind of entry.'
  if (/BAD_CODE/.test(m)) { const [, lo, hi] = m.match(/BAD_CODE (\d+) (\d+)/) || []; return `For this kind the code must be from ${lo} to ${hi}.` }
  if (/BAD_LINK/.test(m)) return 'A liability links to an expense head. A non-money asset links to an expense head (prepaid) or an income head (receivable).'
  if (e?.code === '23505') return /code_key/.test(m) ? 'Another account or head already has this code.' : /head_key/.test(m) ? 'That expense head already has a linked account of this kind.' : 'You already have one with this name.'
  if (/fetch|network|load failed/i.test(m)) return 'No connection. Please check the internet and try again.'
  if (/JWT/i.test(m)) return 'Your login has expired. Sign out and sign in again.'
  return m
}
export const readAmount = (s) => {
  const t = String(s).replace(/[,\s]|rs\.?/gi, '')
  return /^\d{1,11}(\.\d{1,2})?$|^\.\d{1,2}$/.test(t) ? Core.paisa(t) : NaN
}
export const rs = (p) => {
  const n = Math.abs(p)
  return (p < 0 ? '−' : '') + (n / 100).toLocaleString('en-US', { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 })
}
export const nice = (d) => {
  if (!Core.isDate(d)) return 'No date'
  const [y, m, x] = d.split('-').map(Number)
  return new Date(y, m - 1, x).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}
export const when = (t) => new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
