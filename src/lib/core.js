/* Accounting engine. Pure functions, no screen code and no database code.
   Money is held in whole paisa (integers), so totals never drift.
   Every entry is double entry: one account is debited, one is credited.
   It reads the shape that books.js prepares from the database rows. */
const Core = (() => {
  const TYPES = {
    asset: { one: 'Asset', many: 'Assets', side: 1 },
    liability: { one: 'Liability', many: 'Liabilities', side: -1 },
    income: { one: 'Income head', many: 'Income heads', side: -1 },
    expense: { one: 'Expense head', many: 'Expense heads', side: 1 },
    equity: { one: 'Capital', many: 'Capital and surplus', side: -1 }
  };
  const EQUITY = 'opening-equity', SURPLUS = 'surplus', SUSPENSE = 'suspense';
  const YEAR_STARTS = 1; // first month of the accounting year: 1 = January
  const nominal = a => a.type === 'income' || a.type === 'expense'; // closed every period; all other accounts carry forward

  const paisa = n => Math.round((Number(n) || 0) * 100);
  const isDate = s => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
    const [y, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  };
  const okDate = s => isDate(s) && s >= '2000-01-01'; // half-typed years such as 0002 are refused
  const pad = n => String(n).padStart(2, '0');
  const today = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const addMonth = (ym, n) => {
    const [y, m] = ym.split('-').map(Number), i = y * 12 + m - 1 + n;
    return Math.floor(i / 12) + '-' + pad(i % 12 + 1);
  };
  const monthEnd = ym => { const [y, m] = ym.split('-').map(Number); return ym + '-' + pad(new Date(Date.UTC(y, m, 0)).getUTCDate()); };
  const dayBefore = s => new Date(Date.parse(s + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  const monthsIn = (from, to) => { const r = []; for (let m = from.slice(0, 7); m <= to.slice(0, 7) && r.length < 600; m = addMonth(m, 1)) r.push(m); return r; };

  /* raw = {ledgers:{id:data}, expenses:{id:data}, periods:{id:data}} exactly as stored */
  function open(raw) {
    const acc = {};
    for (const [id, d] of Object.entries(raw.ledgers)) {
      acc[id] = {
        id, name: String(d.name || 'Unnamed'), type: TYPES[d.type] ? d.type : 'expense',
        money: d.type === 'asset' && d.money !== false, // cash, bank, wallet: counted as money in hand; other assets are not
        budget: Math.max(0, paisa(d.budget)), opening: paisa(d.opening),
        openedOn: isDate(d.openedOn) ? d.openedOn : '', archived: !!d.archived,
        code: Number(d.code) || 0, head: d.head || '' // head: the expense head this is the payable or the prepaid account of
      };
    }
    for (const a of Object.values(acc)) if (a.head && !((a.type === 'liability' && acc[a.head]?.type === 'expense') || (a.type === 'asset' && !a.money && nominal(acc[a.head] || {})))) a.head = '';
    acc[EQUITY] = { id: EQUITY, name: 'Capital (own funds)', type: 'equity', budget: 0, opening: 0, system: true, code: 3000 };
    /* income less expenses of closed periods. No entry is posted to it: the figure is worked out, so it can never disagree with the entries. */
    acc[SURPLUS] = { id: SURPLUS, name: 'Accumulated surplus', type: 'equity', budget: 0, opening: 0, system: true, code: 3100 };

    const all = [], bad = [];
    for (const [id, d] of Object.entries(raw.expenses)) {
      const e = {
        id, date: d.date, description: String(d.description || ''), p: paisa(d.amount),
        dr: d.dr, cr: d.cr, void: !!d.void, rev: !!d.rev, createdAt: String(d.createdAt || '')
      };
      if (!isDate(e.date) || !(e.p > 0) || e.dr === e.cr) { if (!e.void) bad.push(e); e.broken = true; }
      for (const k of ['dr', 'cr']) if (!acc[e[k]]) {
        acc[SUSPENSE] = { id: SUSPENSE, name: 'Suspense (head missing)', type: 'expense', budget: 0, opening: 0, system: true, code: 5999 };
        e[k] = SUSPENSE; e.orphan = true;
      }
      e.kind = kindOf(acc[e.dr], acc[e.cr]);
      all.push(e);
    }
    const posted = all.filter(e => !e.void && !e.broken);
    for (const a of Object.values(acc)) if (a.opening && a.openedOn) {
      const up = (a.opening > 0) === (TYPES[a.type].side > 0);
      posted.push({ id: 'open-' + a.id, date: a.openedOn, description: 'Opening balance', p: Math.abs(a.opening), dr: up ? a.id : EQUITY, cr: up ? EQUITY : a.id, kind: 'opening', createdAt: '', opening: true });
    }
    const order = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (b.opening ? 1 : 0) - (a.opening ? 1 : 0) || (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1);
    posted.sort(order);
    all.sort((a, b) => a.date === b.date ? order(b, a) : String(a.date) < String(b.date) ? 1 : -1);
    /* closing a month locks it and everything before it, or a late entry would alter a closed month's opening money */
    const through = Object.entries(raw.periods).filter(([, d]) => d.status === 'closed').map(([m]) => m).sort().pop() || '';
    return { acc, all, posted, bad, through };
  }
  const kindOf = (dr, cr) => dr.type === 'expense' ? 'expense' : cr.type === 'income' ? 'income' : 'transfer';

  /* debit and credit totals per account, for dates from..to inclusive ('' = no limit) */
  function totals(b, from, to) {
    const t = {};
    const at = id => t[id] || (t[id] = { dr: 0, cr: 0 });
    for (const e of b.posted) if ((!from || e.date >= from) && (!to || e.date <= to)) { at(e.dr).dr += e.p; at(e.cr).cr += e.p; }
    return t;
  }
  const net = (t, a) => t[a.id] ? (t[a.id].dr - t[a.id].cr) * TYPES[a.type].side : 0;
  const byType = (b, type) => Object.values(b.acc).filter(a => a.type === type).sort((x, y) => (x.code || 9999) - (y.code || 9999) || x.name.localeCompare(y.name));
  const tag = a => (a.code ? a.code + ' ' : '') + a.name; // how an account is written in lists and reports
  /* the payable (type liability) or prepaid (type asset) account linked to an expense head */
  const linked = (b, head, type) => Object.values(b.acc).find(a => a.head === head && a.type === type);
  const sumType = (b, t, type) => byType(b, type).reduce((s, a) => s + net(t, a), 0);

  const cash = b => byType(b, 'asset').filter(a => a.money);
  const sumMoney = (b, t) => cash(b).reduce((s, a) => s + net(t, a), 0);

  /* Opening money + in - out = closing money, for any dates. Money is cash, bank and wallets only. */
  function money(b, from, to) {
    const r = { opening: sumMoney(b, totals(b, '', dayBefore(from))), brought: 0, received: 0, paid: 0, loans: 0, assets: 0 };
    for (const e of b.posted) if (e.date >= from && e.date <= to) {
      const d = b.acc[e.dr], c = b.acc[e.cr], ch = (d.money ? e.p : 0) - (c.money ? e.p : 0);
      if (!ch) continue;
      const other = d.money ? c : d;
      if (other.type === 'equity') r.brought += ch;
      else if (other.type === 'income') r.received += ch;
      else if (other.type === 'expense') r.paid -= ch;
      else if (other.type === 'asset') r.assets += ch;
      else r.loans += ch;
    }
    r.closing = r.opening + r.brought + r.received - r.paid + r.loans + r.assets;
    return r;
  }

  /* first day of the month, quarter or accounting year that a date falls in */
  function periodStart(d, span) {
    const y = +d.slice(0, 4), m = +d.slice(5, 7), back = (m - YEAR_STARTS + 12) % 12;
    return span === 'month' ? d.slice(0, 7) + '-01' : addMonth(y + '-' + pad(m), -(span === 'quarter' ? back % 3 : back)) + '-01';
  }
  const surplus = (b, from, to) => { const t = totals(b, from, to); return sumType(b, t, 'income') - sumType(b, t, 'expense'); };
  /* Balances as on a date, as a trial balance: real accounts carry forward from the start; income and expense
     heads show the current month only, the earlier months being closed to accumulated surplus. v = debit less credit. */
  function position(b, to) {
    const open = periodStart(to, 'month'), all = totals(b, '', to), mon = totals(b, open, to), rows = [];
    for (const type of ['asset', 'liability', 'equity', 'income', 'expense']) for (const a of byType(b, type)) {
      const t = nominal(a) ? mon : all, v = a.id === SURPLUS ? -surplus(b, '', dayBefore(open)) : t[a.id] ? t[a.id].dr - t[a.id].cr : 0;
      if (v) rows.push({ a, v });
    }
    return rows;
  }

  function statement(b, id, from, to) {
    const a = b.acc[id], s = TYPES[a.type].side;
    let opening = net(totals(b, nominal(a) ? periodStart(from, 'month') : '', dayBefore(from)), a); // a nominal account starts each month at nil
    const list = b.posted.filter(e => (e.dr === id || e.cr === id) && e.date >= from && e.date <= to);
    /* an opening balance set on the first day shown is this account's own opening balance, not a movement */
    if (list[0]?.opening && id !== EQUITY) { const e = list.shift(); opening += (e.dr === id ? e.p : -e.p) * s; }
    let run = opening, dr = 0, cr = 0;
    const lines = list.map(e => {
      const D = e.dr === id ? e.p : 0, C = e.cr === id ? e.p : 0;
      dr += D; cr += C; run += (D - C) * s;
      return { e, other: b.acc[e.dr === id ? e.cr : e.dr], dr: D, cr: C, run };
    });
    return { a, opening, lines, dr, cr, closing: run };
  }

  /* Each report is one description used for the screen and for Excel, so both show the same figures.
     Cells: text, {p: paisa}, {pct: ratio}. Rows: [cells, 'total' | 'group' | undefined] */
  const P = p => ({ p });
  function report(b, kind, o) {
    const { from, to } = o, t = totals(b, from, to), T = [];
    if (kind === 'summary') {
      const m = money(b, from, to), inc = sumType(b, t, 'income'), exp = sumType(b, t, 'expense');
      T.push({ name: 'Money in and out', head: ['', 'Rs'], rows: [
        [['Opening money', P(m.opening)]],
        ...(m.brought ? [[['Opening balances brought in', P(m.brought)]]] : []),
        [['Received', P(m.received)]],
        [['Paid for expenses', P(-m.paid)]],
        ...(m.loans ? [[['Liabilities, net', P(m.loans)]]] : []),
        ...(m.assets ? [[['Other assets, net', P(m.assets)]]] : []),
        [['Closing money', P(m.closing)], 'total']] });
      T.push({ name: 'Income', head: ['Head', 'Rs'], rows: [...byType(b, 'income').filter(a => net(t, a)).map(a => [[tag(a), P(net(t, a))]]), [['Total income', P(inc)], 'total']] });
      const n = monthsIn(from, to).length;
      const heads = byType(b, 'expense').filter(a => net(t, a) || (a.budget && !a.archived)).sort((x, y) => net(t, y) - net(t, x));
      const bud = heads.reduce((s, a) => s + a.budget * n, 0);
      T.push({ name: 'Expenses', head: ['Head', 'Rs', 'Share', 'Budget', 'Left'], rows: [
        ...heads.map(a => [[tag(a), P(net(t, a)), exp ? { pct: net(t, a) / exp } : '', a.budget ? P(a.budget * n) : '', a.budget ? P(a.budget * n - net(t, a)) : '']]),
        [['Total expenses', P(exp), exp ? { pct: 1 } : '', bud ? P(bud) : '', ''], 'total']] });
      T.push({ name: 'Result', head: ['', 'Rs'], rows: [[[inc >= exp ? 'Saved (income less expenses)' : 'Overspent (income less expenses)', P(inc - exp)], 'total']] });
      const open = totals(b, '', dayBefore(from)), end = totals(b, '', to);
      const accs = cash(b).filter(a => net(open, a) || t[a.id] || net(end, a));
      if (accs.length) T.push({ name: 'Money accounts', head: ['Account', 'Opening', 'In', 'Out', 'Closing'], rows: [
        ...accs.map(a => [[tag(a), P(net(open, a)), P((t[a.id] || {}).dr || 0), P((t[a.id] || {}).cr || 0), P(net(end, a))]]),
        [['Total', P(sumMoney(b, open)), P(accs.reduce((s, a) => s + ((t[a.id] || {}).dr || 0), 0)), P(accs.reduce((s, a) => s + ((t[a.id] || {}).cr || 0), 0)), P(sumMoney(b, end))], 'total']] });
    }
    if (kind === 'ledger') {
      const s = statement(b, o.account, from, to);
      T.push({ name: tag(s.a), head: ['Date', 'Details', 'Other account', 'Debit', 'Credit', 'Balance'], rows: [
        [[from, 'Opening balance', '', '', '', P(s.opening)], 'group'],
        ...s.lines.map(l => [[l.e.date, l.e.description, tag(l.other), l.dr ? P(l.dr) : '', l.cr ? P(l.cr) : '', P(l.run)]]),
        [[to, 'Closing balance', '', P(s.dr), P(s.cr), P(s.closing)], 'total']] });
    }
    if (kind === 'trial') {
      let D = 0, C = 0; const rows = [];
      for (const { a, v } of position(b, to)) {
        if (v > 0) D += v; else C -= v;
        rows.push([[tag(a), a.id === SURPLUS ? 'Surplus' : TYPES[a.type].one, v > 0 ? P(v) : '', v < 0 ? P(-v) : '']]);
      }
      T.push({ name: 'Trial balance: income and expense heads for ' + monthName(to.slice(0, 7)) + ', earlier months closed to 3100', head: ['Account', 'Type', 'Debit', 'Credit'], rows: [...rows, [['Total', D === C ? 'Balanced' : 'NOT BALANCED', P(D), P(C)], 'total']] });
    }
    if (kind === 'sheet') {
      const end = totals(b, '', to), part = type => byType(b, type).filter(a => net(end, a)).map(a => [[tag(a), P(net(end, a))]]);
      const A = sumType(b, end, 'asset'), L = sumType(b, end, 'liability'), E = sumType(b, end, 'equity'), ms = periodStart(to, 'month'), B = surplus(b, '', dayBefore(ms)), M = surplus(b, ms, to), S = B + M;
      T.push({ name: 'Assets', head: ['Account', 'Rs'], rows: [...part('asset'), [['Total assets', P(A)], 'total']] });
      T.push({ name: 'Liabilities', head: ['Account', 'Rs'], rows: [...part('liability'), [['Total liabilities', P(L)], 'total']] });
      T.push({ name: 'Capital and surplus', head: ['', 'Rs'], rows: [[['3000 Capital (own funds)', P(E)]], [['3100 Accumulated surplus brought forward', P(B)]], [['Surplus for ' + monthName(to.slice(0, 7)), P(M)]], [['Net worth', P(E + S)], 'total']] });
      T.push({ name: 'Proof', head: ['', 'Rs'], rows: [[['Assets less liabilities', P(A - L)]], [['Net worth', P(E + S)]], [['Difference', P(A - L - E - S)], 'total']] });
    }
    if (kind === 'months') {
      const ms = monthsIn(from, to), per = ms.map(m => totals(b, m + '-01' < from ? from : m + '-01', monthEnd(m) > to ? to : monthEnd(m)));
      const block = type => { const hs = byType(b, type).filter(a => t[a.id]);
        return [[[TYPES[type].many, ...ms.map(() => ''), ''], 'group'], ...hs.map(a => [[tag(a), ...per.map(x => P(net(x, a))), P(net(t, a))]]),
          [['Total ' + (type === 'income' ? 'income' : 'expenses'), ...per.map(x => P(sumType(b, x, type))), P(sumType(b, t, type))], 'total']]; };
      T.push({ name: 'Month by month', head: ['Head', ...ms.map(m => monthName(m, 'short')), 'Total'], rows: [...block('income'), ...block('expense'),
        [['Saved', ...per.map(x => P(sumType(b, x, 'income') - sumType(b, x, 'expense'))), P(sumType(b, t, 'income') - sumType(b, t, 'expense'))], 'total']] });
    }
    if (kind === 'dues') {
      /* accrual view: what is owed and what is paid ahead, and for each linked head what was charged against what was paid */
      const open = totals(b, '', dayBefore(from)), end = totals(b, '', to), mv = (a, k) => (t[a.id] || {})[k] || 0;
      /* an opening balance dated inside the period is shown as opening, not as a movement */
      const ob = {}; for (const e of b.posted) if (e.opening && e.date >= from && e.date <= to) { const id = e.dr === EQUITY ? e.cr : e.dr; ob[id] = (ob[id] || 0) + (e.dr === id ? e.p : -e.p); }
      const table = (name, list, up, down, add, less) => { const rows = list.filter(a => net(open, a) || t[a.id] || net(end, a)).map(a => {
          const o = ob[a.id] || 0, U = mv(a, up) - (up === 'dr' ? Math.max(o, 0) : Math.max(-o, 0)), D = mv(a, down) - (down === 'dr' ? Math.max(o, 0) : Math.max(-o, 0));
          return { a, O: net(open, a) + o * TYPES[a.type].side, U, D, C: net(end, a) }; });
        const sum = k => P(rows.reduce((s, r) => s + r[k], 0));
        T.push({ name, head: ['Account', 'Opening', add, less, 'Closing'], rows: [...rows.map(r => [[tag(r.a), P(r.O), P(r.U), P(r.D), P(r.C)]]), [['Total', sum('O'), sum('U'), sum('D'), sum('C')], 'total']] }); };
      table('Liabilities: outstanding expenses, loans and cards', byType(b, 'liability'), 'cr', 'dr', 'Added', 'Paid');
      table('Receivables, prepaid expenses and other assets', byType(b, 'asset').filter(a => !a.money), 'dr', 'cr', 'Added', 'Used or received');
      const heads = byType(b, 'expense').filter(h => linked(b, h.id, 'liability') || linked(b, h.id, 'asset'));
      const paid = {}; for (const e of b.posted) if (e.date >= from && e.date <= to && b.acc[e.cr].money) { const d = b.acc[e.dr], h = d.type === 'expense' ? d.id : b.acc[d.head]?.type === 'expense' ? d.head : ''; if (h) paid[h] = (paid[h] || 0) + e.p; }
      const bal = (h, type) => { const a = linked(b, h.id, type); return a ? net(end, a) : 0; };
      if (heads.length) T.push({ name: 'Linked expense heads: charged against paid', head: ['Head', 'Charged as expense', 'Paid in money', 'Outstanding at end', 'Prepaid at end'], rows: [
        ...heads.map(h => [[tag(h), P(net(t, h)), P(paid[h.id] || 0), P(bal(h, 'liability')), P(bal(h, 'asset'))]]),
        [['Total', P(heads.reduce((s, h) => s + net(t, h), 0)), P(heads.reduce((s, h) => s + (paid[h.id] || 0), 0)), P(heads.reduce((s, h) => s + bal(h, 'liability'), 0)), P(heads.reduce((s, h) => s + bal(h, 'asset'), 0))], 'total']] });
      const inc = byType(b, 'income').filter(h => linked(b, h.id, 'asset')), got = {};
      for (const e of b.posted) if (e.date >= from && e.date <= to && b.acc[e.dr].money) { const c = b.acc[e.cr], h = c.type === 'income' ? c.id : c.type === 'asset' && b.acc[c.head]?.type === 'income' ? c.head : ''; if (h) got[h] = (got[h] || 0) + e.p; }
      if (inc.length) T.push({ name: 'Linked income heads: earned against received', head: ['Head', 'Earned as income', 'Received in money', 'Receivable at end'], rows: [
        ...inc.map(h => [[tag(h), P(net(t, h)), P(got[h.id] || 0), P(bal(h, 'asset'))]]),
        [['Total', P(inc.reduce((s, h) => s + net(t, h), 0)), P(inc.reduce((s, h) => s + (got[h.id] || 0), 0)), P(inc.reduce((s, h) => s + bal(h, 'asset'), 0))], 'total']] });
    }
    if (kind === 'ie') {
      /* accrual basis. Each column is a period that closes: the month, then the quarter, then the year, all ending on the To date */
      const spans = ['month', 'quarter', 'year'].map(s => totals(b, periodStart(to, s), to)), yr = spans[2];
      const block = (type, label) => { const hs = byType(b, type).filter(a => yr[a.id]);
        return [[[TYPES[type].many, '', '', ''], 'group'], ...hs.map(a => [[tag(a), ...spans.map(x => P(net(x, a)))]]), [[label, ...spans.map(x => P(sumType(b, x, type)))], 'total']]; };
      T.push({ name: 'Income and expenditure, closed to ' + to, head: ['Head', monthName(to.slice(0, 7), 'short'), 'Qtr from ' + monthName(periodStart(to, 'quarter').slice(0, 7), 'short'), 'Year from ' + monthName(periodStart(to, 'year').slice(0, 7), 'short')], rows: [
        ...block('income', 'Total income'), ...block('expense', 'Total expenditure'),
        [['Surplus or (deficit), transferred to 3100', ...spans.map(x => P(sumType(b, x, 'income') - sumType(b, x, 'expense')))], 'total']] });
      const ys = periodStart(to, 'year'), bf = surplus(b, '', dayBefore(ys)), cap = sumType(b, totals(b, '', to), 'equity');
      T.push({ name: 'Capital and accumulated surplus', head: ['', 'Rs'], rows: [[['3000 Capital (own funds)', P(cap)]], [['3100 Accumulated surplus at the start of the year', P(bf)]], [['Surplus or (deficit) for the year to date', P(surplus(b, ys, to))]], [['Own funds carried forward', P(cap + surplus(b, '', to))], 'total']] });
    }
    if (kind === 'journal') {
      const es = b.posted.filter(e => e.date >= from && e.date <= to), s = es.reduce((x, e) => x + e.p, 0);
      T.push({ name: 'Journal', head: ['Date', 'Details', 'Debit', 'Credit', 'Rs'], rows: [...es.map(e => [[e.date, e.description, tag(b.acc[e.dr]), tag(b.acc[e.cr]), P(e.p)]]), [['', es.length + ' entries', '', '', P(s)], 'total']] });
    }
    return T;
  }
  const monthName = (ym, m = 'long') => { const [y, n] = ym.split('-').map(Number); return new Date(y, n - 1, 1).toLocaleDateString('en-GB', { month: m, year: 'numeric' }); };

  /* Things an accountant would query */
  function review(b, now) {
    const q = [], live = b.all.filter(e => !e.void);
    const end = totals(b, '', now);
    let D = 0, C = 0; for (const x of Object.values(totals(b, '', ''))) { D += x.dr; C += x.cr; }
    if (D !== C) q.push({ t: 'Debits and credits differ', hard: true });
    for (const e of b.bad) q.push({ t: `“${e.description || 'Entry'}” has a missing date or amount, so it is left out of the totals`, e, hard: true });
    for (const e of live) {
      if (e.orphan) q.push({ t: `“${e.description}” points to a head that no longer exists`, e, hard: true });
      if (e.kind === 'expense' && /\bopening\s+bal/i.test(e.description)) q.push({ t: `“${e.description}” is counted as spending under ${b.acc[e.dr].name}. If it is money you already held, void it and set it as an opening balance.`, e });
      if (e.date > now) q.push({ t: `“${e.description}” is dated in the future`, e });
    }
    const seen = {};
    for (const e of [...live].reverse()) { const k = [e.date, e.dr, e.cr, e.p, e.description.trim().toLowerCase()].join('|'); if (seen[k]) q.push({ t: `“${e.description}” appears twice on the same day for the same amount`, e }); seen[k] = 1; }
    for (const a of byType(b, 'asset')) if (net(end, a) < 0) q.push({ t: `${a.name} is below zero. Its opening balance or ${a.money ? 'some money received' : 'an entry'} has not been recorded.`, a });
    return q;
  }

  return { TYPES, EQUITY, SURPLUS, nominal, periodStart, position, surplus, paisa, isDate, okDate, today, addMonth, monthEnd, dayBefore, monthsIn, monthName, open, totals, net, byType, tag, linked, sumType, cash, sumMoney, money, statement, report, review };
})();
export default Core;
