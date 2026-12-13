import { useMemo } from 'react'
import { paymentsBetween } from '../utils/subscriptions'
import { dayKey } from '../utils/calendar'

// Payments ({ sub, date }) from the previous through the next month of `month` (the
// calendar pager shows all three while dragging), grouped by dayKey; plus the payments
// in `month` itself, for the summary line.
export default function useMonthSummary(subscriptions, month) {
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  return useMemo(() => {
    const from = new Date(year, monthIndex - 1, 1)
    const to = new Date(year, monthIndex + 2, 0)
    const byDay = {}
    const monthPayments = []
    subscriptions.forEach((sub) => {
      paymentsBetween(sub.firstDate, sub.cycle, sub.customDays, from, to).forEach((date) => {
        const p = { sub, date }
        ;(byDay[dayKey(date)] ??= []).push(p)
        if (date.getFullYear() === year && date.getMonth() === monthIndex) monthPayments.push(p)
      })
    })
    return { byDay, monthPayments }
  }, [subscriptions, year, monthIndex])
}
