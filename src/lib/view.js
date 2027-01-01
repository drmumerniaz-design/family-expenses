/* How the books are shown: wording, icons, favourites and groupings.
   Reads the accounting engine only. It never works out a balance in its own way. */
import C from './core'
import { nice } from './books'

/* ---------- accounts ---------- */

/* the five classes, each with one colour everywhere in the app (see styles.css) */
export const toneOf = (a) => a.type

/* an asset that is not money is a kind of its own in forms and lists */
export const sortOf = (a) => (a.type === 'asset' && !a.money ? 'other' : a.type)

/* what a linked account is: the payable, prepaid or receivable of a head */
export function roleOf(book, a) {
  const head = book.acc[a.head]
  if (!head) return null
  return { word: a.type === 'liability' ? 'Outstanding' : head.type === 'income' ? 'Receivable' : 'Prepaid', head }
}

/* "Utilities (Electricity, Gas, Water)" is shown as "Utilities" where space is short */
export const short = (name) => name.replace(/\s*\([^)]*\)\s*/g, ' ').trim() || name

/* icon by the words in a name, English and everyday Urdu; the first match wins */
const WORDS = [
  [/zakat|sadq|sadaq|charit|donat|fitra|khairat|ushr/, 'hand-heart'],
  [/\bhelp\b|maid|servant|driver|cook|guard|staff|labou?r/, 'users-three'],
  [/grocer|kirya?na|vegetable|sabzi|fruit|\bmeat\b|milk|doodh|bakery/, 'basket'],
  [/dining|food|restaurant|lunch|dinner|breakfast|\btea\b|coffee|snack/, 'fork-knife'],
  [/utilit|electric|bijli|\bgas\b|water|\bbills?\b/, 'lightning'],
  [/internet|wi-?fi|mobile|phone|easyload|\bdata\b/, 'wifi-high'],
  [/school|educat|colleg|universit|tuition|\bfees?\b|\bbooks?\b|course/, 'graduation-cap'],
  [/fuel|petrol|diesel|cng|transport|\brides?\b|\bcar\b|\bbike\b|taxi|\bbus\b/, 'gas-pump'],
  [/medic|doctor|hospital|health|pharma|dental|clinic/, 'first-aid-kit'],
  [/cloth|shoe|tailor|garment|dress/, 't-shirt'],
  [/gift|\beidi?\b|wedding|shaadi/, 'gift'],
  [/salary|wages?\b|\bpay\b|pension/, 'briefcase'],
  [/business|shop|sales|freelanc|profit/, 'storefront'],
  [/invest|shares?\b|stocks?\b|mutual|\bfunds?\b|broker|dividend|prize bond/, 'chart-line-up'],
  [/rental|rent received/, 'key'],
  [/\brent\b|home|house|repair|furnitur/, 'house-line'],
  [/travel|trip|hotel|flight|ticket|umrah|hajj/, 'airplane-tilt'],
  [/game|sport|cricket|gym|movie|entertain|\bfun\b/, 'game-controller'],
  [/insur|takaful/, 'shield-check'],
  [/\btax|\bfbr\b|\bcgt\b/, 'receipt'],
  [/salon|barber|hair|beauty/, 'scissors'],
  [/\bpets?\b|\bcat\b|\bdog\b/, 'paw-print'],
  [/\bbaby\b|\bkids?\b|child/, 'baby'],
  [/credit card|\bcards?\b/, 'credit-card'],
  [/\bloans?\b|\blent\b|borrow|qarz|committee/, 'handshake'],
  [/bank|meezan|\bhbl\b|\bubl\b|\bmcb\b|alfalah/, 'bank'],
  [/cash|pocket/, 'money'],
  [/wallet|easypaisa|jazzcash/, 'wallet'],
  [/gold|savings?\b/, 'coins'],
  [/\bother\b|misc/, 'tag'],
]
const known = {}
const byWords = (name) => (name in known ? known[name] : (known[name] = WORDS.find(([re]) => re.test(name.toLowerCase()))?.[1] || null))

/* { icon } or, when no word is known, { letter }: a person's name, say */
export function faceOf(book, a) {
  if (a.type === 'equity') return { icon: 'scales' }
  const icon = byWords(a.name) || (a.head && book.acc[a.head] ? byWords(book.acc[a.head].name) : null)
  if (icon) return { icon }
  if (!a.head && a.type === 'asset') return a.money ? { letter: a.name.trim()[0] } : { icon: 'package' }
  if (!a.head && a.type === 'liability') return { icon: 'scroll' }
  return { letter: (book.acc[a.head]?.name || a.name).trim()[0] }
}

/* ---------- the position today, as a T-account ---------- */
export function position(book, on) {
  const t = C.totals(book, '', on), of = (type) => C.byType(book, type), sum = (list) => list.reduce((s, a) => s + C.net(t, a), 0)
  const other = of('asset').filter((a) => !a.money), owed = of('liability'), linked = (type) => (a) => book.acc[a.head]?.type === type
  const p = {
    money: C.sumMoney(book, t),
    receivable: sum(other.filter(linked('income'))),
    prepaid: sum(other.filter(linked('expense'))),
    other: sum(other.filter((a) => !a.head)),
    outstanding: sum(owed.filter((a) => a.head)),
    loans: sum(owed.filter((a) => !a.head)),
  }
  p.assets = C.sumType(book, t, 'asset'); p.owed = C.sumType(book, t, 'liability'); p.worth = p.assets - p.owed
  return p
}

/* ---------- entries ---------- */

/* which form an entry belongs to, read from the two accounts it uses */
export function shape(book, e) {
  const d = book.acc[e.dr], c = book.acc[e.cr], r = { kind: e.kind, dr: e.dr, cr: e.cr, how: 'now' }
  if (e.rev) r.kind = 'journal'
  else if (e.kind === 'expense' && c.head === d.id) r.how = c.type === 'liability' ? 'later' : 'advance'
  else if (e.kind === 'income' && d.head === c.id) r.how = 'later'
  else if (e.kind === 'transfer' && d.type === 'liability' && c.money) r.kind = 'due'
  else if (e.kind === 'transfer' && d.type === 'asset' && book.acc[d.head]?.type === 'expense' && c.money) { r.kind = 'advance'; r.dr = d.head }
  else if (e.kind === 'transfer' && d.money && c.type === 'asset' && !c.money) r.kind = 'receive'
  else if (e.kind === 'transfer' && !(d.type !== 'equity' && c.type !== 'equity' && !C.nominal(d) && !C.nominal(c))) r.kind = 'journal'
  return r
}

/* one entry in a list: title, second line, a word under the amount, and the face and colour of its tile */
export function describe(book, e) {
  const d = book.acc[e.dr], c = book.acc[e.cr], s = shape(book, e), face = (a) => ({ ...faceOf(book, a), tone: toneOf(a) })
  /* the head or account leads the second line, unless it is already the title */
  const row = (title, name, rest, word, look, plus) => ({ title: e.description || title, line: e.description ? `${name}, ${rest}` : rest[0].toUpperCase() + rest.slice(1), word, plus, ...look })
  switch (s.kind) {
    case 'expense': return row(d.name, d.name, (s.how === 'later' ? 'added to ' : 'from ') + c.name, { later: 'not paid yet', advance: 'from advance' }[s.how], face(d))
    case 'income': return row(c.name, c.name, (s.how === 'later' ? 'added to ' : 'into ') + d.name, s.how === 'later' ? 'not received yet' : '', face(c), true)
    case 'due': return row(`${d.name} paid`, d.name, 'from ' + c.name, 'due paid', { icon: 'hand-coins', tone: 'liability' })
    case 'receive': return row(`${c.name} received`, c.name, 'into ' + d.name, 'due received', { icon: 'hand-arrow-down', tone: 'asset' })
    case 'advance': return row(`Advance for ${book.acc[s.dr].name}`, d.name, 'from ' + c.name, 'paid in advance', { icon: 'hourglass-medium', tone: 'asset' })
    case 'journal': return { title: e.description || 'Journal entry', line: `Debit ${d.name}, credit ${c.name}`, word: 'journal', icon: 'notebook', tone: 'equity' }
    default: return { title: e.description || 'Moved', line: `${c.name} to ${d.name}`, word: 'moved', icon: 'arrows-left-right', tone: 'equity' }
  }
}

/* the accounts this person uses most on one side of one kind of entry, recent habits first */
export function favourites(book, kind, side) {
  const n = {}; let k = 0
  for (const e of book.all) {
    if (e.void || e.broken) continue
    if (++k > 600) break
    const s = shape(book, e)
    if (s.kind === kind) n[s[side]] = (n[s[side]] || 0) + 1 / (1 + k / 80)
  }
  return Object.keys(n).sort((a, b) => n[b] - n[a])
}

/* details written before for the same head or account, the most used first */
export function pastDetails(book, id) {
  const n = {}
  if (id) for (const e of book.all) if (!e.void && e.description && (e.dr === id || e.cr === id)) n[e.description] = (n[e.description] || 0) + 1
  return Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 8)
}

/* ---------- months ---------- */

/* received and spent for each of the n months ending with the given one */
export function monthly(book, last, n, only) {
  return Array.from({ length: n }, (_, i) => C.addMonth(last, i - n + 1)).map((ym) => {
    const t = C.totals(book, ym + '-01', C.monthEnd(ym))
    return only ? { ym, spent: C.net(t, only) } : { ym, received: C.sumType(book, t, 'income'), spent: C.sumType(book, t, 'expense') }
  })
}

/* spending added up day by day; stops at today in the current month */
export function pace(book, ym) {
  const end = +C.monthEnd(ym).slice(8), now = C.today(), stop = now.slice(0, 7) === ym ? +now.slice(8) : now.slice(0, 7) < ym ? 0 : end, day = Array(end + 1).fill(0)
  for (const e of book.posted) if (e.date.startsWith(ym)) {
    const p = (book.acc[e.dr].type === 'expense' ? e.p : 0) - (book.acc[e.cr].type === 'expense' ? e.p : 0)
    day[+e.date.slice(8)] += p
  }
  const run = []; let s = 0
  for (let i = 1; i <= stop; i++) run.push(s += day[i])
  return run
}

/* ---------- words ---------- */

/* 2314049200 paisa is "about 2.31 crore"; nothing below one lakh */
export function inWords(p) {
  const r = Math.abs(p) / 100, sign = p < 0 ? '−' : '', [unit, name] = r >= 1e7 ? [1e7, 'crore'] : r >= 1e5 ? [1e5, 'lakh'] : []
  if (!unit) return ''
  const n = Math.round(r / unit * 100) / 100
  if (name === 'lakh' && n >= 100) return `about ${sign}1 crore`
  return (Math.abs(n * unit - r) < 0.005 ? '' : 'about ') + sign + n + ' ' + name
}

/* 1234567.8 is shown as 1,234,567.8 while it is being typed */
export function grouped(s) {
  const [whole, ...rest] = String(s).replace(/[^\d.]/g, '').split('.')
  return whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (rest.length ? '.' + rest.join('').slice(0, 2) : '')
}

export const dayName = (d) => {
  const now = C.today()
  return d === now ? 'Today' : d === C.dayBefore(now) ? 'Yesterday' : nice(d)
}
export const shortDay = (d) => { const now = C.today(), [y, m, x] = d.split('-').map(Number); return d === now ? 'today' : d === C.dayBefore(now) ? 'yesterday' : new Date(y, m - 1, x).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...((d > now || d <= C.addMonth(now.slice(0, 7), -11)) && { year: 'numeric' }) }) } // the year only when the month alone would mislead
export const longDay = (d) => { const [y, m, x] = d.split('-').map(Number); return new Date(y, m - 1, x).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }
export const monthOnly = (ym, m = 'long') => { const [y, n] = ym.split('-').map(Number); return new Date(y, n - 1, 1).toLocaleDateString('en-GB', { month: m }) }
