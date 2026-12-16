import { dayKey } from './calendar'
import { isoDate } from './dates'
import { paymentsBetween, startOfDay } from './subscriptions'

// What was spent, and what's still due, in a stretch of days.
//
// The past comes from what was *recorded*: one-off expenses, and subscription payments,
// which are saved as transactions (type 'subscription') when their date arrives (see
// useSubscriptionPaymentSync). Changing or deleting a subscription later never rewrites them.
// Only dates from today on are *projected* from the subscriptions as they are now, and only
// where no payment has been recorded for that subscription and day yet.

// Firestore id of a subscription's recorded payment on a day: one per subscription per day.
export const paymentId = (subscriptionId, date) => `sub_${subscriptionId}_${isoDate(date)}`

// The subscription a recorded payment belongs to. If it has since been deleted, a stand-in
// built from what the payment saved (name, logo, colour), so it still shows properly.
export const subscriptionOf = (tx, subsById) =>
  subsById.get(tx.subscriptionId) ?? {
    id: tx.subscriptionId,
    name: tx.name,
    presetId: tx.presetId,
    color: tx.color,
    tint: tx.tint,
    category: tx.category,
    price: tx.amount,
    currency: tx.currency,
    deleted: true,
  }

/**
 * Spending entries dated in [from, to] (whole days):
 *   { key, kind: 'expense' | 'subscription', date, amount, currency, tx?, sub?, projected? }
 * - kind 'expense': a one-off expense (`tx`)
 * - kind 'subscription': a recorded payment (`tx`, and its `sub`), or a projected one
 *   (`projected: true`, `sub` only) for today or later
 * Payments marked as not having happened (status 'skipped') are left out.
 */
export function spendingBetween(subscriptions, transactions, from, to, today = new Date()) {
  const lo = startOfDay(from)
  const hi = startOfDay(to)
  const now = startOfDay(today)
  const subsById = new Map(subscriptions.map((s) => [s.id, s]))
  const recorded = new Set() // `${subscriptionId}|${dayKey}` of every recorded payment
  const out = []

  transactions.forEach((tx) => {
    if (!tx.date) return
    if (tx.type === 'subscription') recorded.add(`${tx.subscriptionId}|${dayKey(tx.date)}`)
    if (tx.date < lo || tx.date > hi) return
    if (tx.type === 'expense') {
      out.push({ key: `tx-${tx.id}`, kind: 'expense', date: tx.date, amount: tx.amount, currency: tx.currency, tx })
    } else if (tx.type === 'subscription' && tx.status !== 'skipped') {
      out.push({
        key: `tx-${tx.id}`,
        kind: 'subscription',
        date: tx.date,
        amount: tx.amount,
        currency: tx.currency,
        tx,
        sub: subscriptionOf(tx, subsById),
      })
    }
  })

  // Still to come: today (until it's recorded) and later.
  const start = lo > now ? lo : now
  if (start <= hi) {
    subscriptions.forEach((sub) =>
      // Paused and cancelled subscriptions have nothing more to come.
      sub.status !== 'paused' &&
      sub.status !== 'cancelled' &&
      paymentsBetween(sub.firstDate, sub.cycle, sub.customDays, start, hi).forEach((date) => {
        if (recorded.has(`${sub.id}|${dayKey(date)}`)) return
        out.push({
          key: `sub-${sub.id}-${dayKey(date)}`,
          kind: 'subscription',
          projected: true,
          date,
          amount: sub.price,
          currency: sub.currency,
          sub,
        })
      })
    )
  }
  return out
}

// Spending entries in a calendar month (`month` may be -1 for December of the year before).
export const spendingInMonth = (subscriptions, transactions, year, month, today) =>
  spendingBetween(subscriptions, transactions, new Date(year, month, 1), new Date(year, month + 1, 0), today)
