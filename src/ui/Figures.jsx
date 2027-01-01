import C from '../lib/core'
import { rs } from '../lib/books'
import { Tile } from './Icon'

/* received, spent and what is left of it */
export function Three({ received, spent }) {
  const left = received - spent
  return (
    <dl className="three">
      <div><dt><i className="dot income" />Received</dt><dd className="num">{rs(received)}</dd></div>
      <div><dt><i className="dot expense" />Spent</dt><dd className="num">{rs(spent)}</dd></div>
      <div><dt>{left < 0 ? 'Overspent' : 'Saved'}</dt><dd className={'num' + (left < 0 ? ' red' : '')}>{rs(left)}</dd></div>
    </dl>
  )
}

/* Expense heads from the largest down, each with its budget where there is one */
export function Heads({ app, from, to, max = 99 }) {
  const { book, openLedger } = app, t = C.totals(book, from, to)
  const all = C.byType(book, 'expense').map((a) => ({ a, v: C.net(t, a) })).filter((x) => x.v || (x.a.budget && !x.a.archived)).sort((x, y) => y.v - x.v), list = all.slice(0, max)
  const top = Math.max(1, ...list.map((x) => Math.max(x.v, x.a.budget)))
  return list.length > 0 && (
    <div className="heads">
      {list.map(({ a, v }) => (
        <button key={a.id} onClick={() => openLedger(a.id, { from, to })}>
          <Tile book={book} a={a} size={36} /><span className="name">{a.name}</span><span className="num">{rs(v)}</span>
          <i className="track"><b className={a.budget && v > a.budget ? 'over' : ''} style={{ width: `${(Math.max(0, v) / top) * 100}%` }} />{a.budget > 0 && <u style={{ left: `min(${(a.budget / top) * 100}%, calc(100% - 3px))` }} />}</i>
          {a.budget > 0 && <small>{v > a.budget ? `Rs ${rs(v - a.budget)} over the budget of ${rs(a.budget)}` : `Rs ${rs(a.budget - v)} left of ${rs(a.budget)}`}</small>}
        </button>))}
      {all.length > list.length && <p className="soft">and {all.length - list.length} more, Rs {rs(all.slice(max).reduce((s, x) => s + x.v, 0))}</p>}
    </div>
  )
}
