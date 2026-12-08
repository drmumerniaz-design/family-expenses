import { formatMoney } from '../lib/format'

const METHOD_ICON = { cash: '💵', bank: '🏦', card: '💳', other: '•' }

export default function TxRow({ tx, currency, onClick }) {
  const out = tx.kind === 'outflow'
  return (
    <button className="txrow" onClick={() => onClick?.(tx)}>
      <div className="txmain">
        <div className="txcat">{tx.categories?.name || 'Uncategorised'}</div>
        <div className="txmeta">
          {METHOD_ICON[tx.method]} {tx.profiles?.display_name || '—'}
          {tx.note ? ` · ${tx.note}` : ''}
        </div>
      </div>
      <div className={`txamt ${out ? 'neg' : 'pos'}`}>
        {out ? '−' : '+'}{formatMoney(tx.amount, currency)}
      </div>
    </button>
  )
}
