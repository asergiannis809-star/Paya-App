import { locale } from '../i18n'

// Mon…Sun in the current language (1 Jan 2024 was a Monday).
export const weekdayNames = () =>
  Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' })
  )

export const capitalize = (text = '') => text.charAt(0).toUpperCase() + text.slice(1)

export const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
export const sameDay = (a, b) => a && b && dayKey(a) === dayKey(b)
export const sameMonth = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()

// Calendar entries (see useMonthSummary) → entries for formatTotals.
export const toEntries = (payments) =>
  payments.map((p) => ({ amount: p.amount, currency: p.currency }))

// Monday-first grid for the month; days outside the month are null. Always 6 weeks, so
// every page of the calendar has the same height.
export const buildWeeks = (year, month) => {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = [
    ...Array(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1)),
  ]
  while (cells.length < 42) cells.push(null)
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}
