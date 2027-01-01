import C from '../lib/core'
import { rs } from '../lib/books'
import { position } from '../lib/view'

const LEFT = [['money', 'Money', 'asset'], ['receivable', 'Receivable', 'other'], ['prepaid', 'Prepaid', 'other'], ['other', 'Other', 'other']]
const RIGHT = [['outstanding', 'Outstanding', 'liability'], ['loans', 'Loans, cards', 'liability'], ['worth', 'Net worth', 'equity']]

/* Assets on the left, liabilities and net worth on the right, both sides equal. The stem of the T is the same
   balance drawn to scale; a figure below zero is drawn on the other side, so the two halves always match. */
export function Position({ app }) {
  const { book, go } = app, p = position(book, C.today())
  const rows = (side) => side.filter(([k]) => p[k] || k === 'money' || k === 'worth')
  const part = (k) => <i key={k} className={'s-' + k} style={{ flexGrow: Math.abs(p[k]) }} />
  const drawn = (own, other) => [...own.filter(([k]) => p[k] > 0), ...other.filter(([k]) => p[k] < 0)].map(([k]) => part(k))
  const list = (side) => (
    <div className="t-side">{rows(side).map(([k, name, to]) => (
      <button key={k} onClick={() => go('accounts', { part: to })}><span><i className={'key s-' + k} />{name}</span><span className={'num' + (p[k] < 0 ? ' red' : '')}>{rs(p[k])}</span></button>))}</div>)
  return (
    <section className="t" id="d-position" aria-label="Where you stand">
      <div className="t-head"><h3>Assets</h3><h3>Liabilities and net worth</h3></div>
      <div className="t-body">{list(LEFT)}<div className="stem" aria-hidden="true"><div>{drawn(LEFT, RIGHT)}</div><div>{drawn(RIGHT, LEFT)}</div></div>{list(RIGHT)}</div>
      <div className="t-foot"><b className="num">{rs(p.assets)}</b><b className="num">{rs(p.owed + p.worth)}</b></div>
    </section>
  )
}
