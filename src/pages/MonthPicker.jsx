import { monthLabel, shiftMonth } from '../lib/format'

export default function MonthPicker({ value, onChange }) {
  return (
    <div className="monthpicker">
      <button onClick={() => onChange(shiftMonth(value, -1))} aria-label="Previous month">‹</button>
      <input type="month" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />
      <span className="monthname">{monthLabel(value)}</span>
      <button onClick={() => onChange(shiftMonth(value, 1))} aria-label="Next month">›</button>
    </div>
  )
}
