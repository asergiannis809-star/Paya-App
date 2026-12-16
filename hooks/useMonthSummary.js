import { useMemo } from 'react'
import { dayKey } from '../utils/calendar'
import { spendingBetween } from '../utils/spending'
import { startOfDay } from '../utils/subscriptions'

// Everything paid (or due) from the previous through the next month of `month` (the
// calendar pager shows all three while dragging), grouped by dayKey; plus the entries in
// `month` itself, for the summary line.
//
// Entries come from spendingBetween: recorded expenses and subscription payments for the
// past, subscriptions projected from today on. Each entry:
//   { key, kind: 'expense' | 'subscription', date, amount, currency, tx?, sub?, projected? }
// On a day, subscriptions come first, then expenses.
export default function useMonthSummary(subscriptions, transactions, month) {
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const today = startOfDay(new Date())
  return useMemo(() => {
    const from = new Date(year, monthIndex - 1, 1)
    const to = new Date(year, monthIndex + 2, 0)
    const byDay = {}
    const monthPayments = []
    spendingBetween(subscriptions, transactions, from, to, today)
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'subscription' ? -1 : 1))
      .forEach((entry) => {
        ;(byDay[dayKey(entry.date)] ??= []).push(entry)
        if (entry.date.getFullYear() === year && entry.date.getMonth() === monthIndex) {
          monthPayments.push(entry)
        }
      })
    return { byDay, monthPayments }
    // `today` only changes with the date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscriptions, transactions, year, monthIndex, today.getDate()])
}
