import { spendingBetween } from './spending'
import { sumByCurrency } from './subscriptions'

// The savings jar. When a budget period ends, what was left of its budget is saved as a
// transaction of type 'saving' (amount ≥ 0, dated the period's last day), once, and never
// worked out again, so changing the budget later doesn't rewrite past savings.
//
// Budget for a period: the fixed monthly budget plus the income logged in it, or (budget
// based on income) only the income logged in it. Going over the budget saves nothing; it
// doesn't take anything back out of the jar.

// Firestore id of the saving for the period starting on `isoStart` ("2026-11-25").
export const savingId = (isoStart) => `save_${isoStart}`

/**
 * What was left at the end of a (finished) period:
 *   { amount, currency, budget, spent } — amount 0 when there was no budget or it was used up.
 */
export function leftoverOf(period, { subscriptions, transactions, settings }) {
  const incomeMode = settings.budgetMode === 'income'
  const fixed = settings.monthlyBudget?.amount > 0 ? settings.monthlyBudget : null
  const currency = incomeMode ? settings.defaultCurrency : fixed?.currency ?? settings.defaultCurrency
  const income =
    sumByCurrency(
      transactions.filter(
        (tx) => tx.type === 'income' && tx.date >= period.start && tx.date <= period.end
      )
    )[currency] ?? 0
  const budget = incomeMode ? income : fixed ? fixed.amount + income : 0
  // Spending as if seen from the period's first day: recorded payments, plus any
  // subscription payment in it that hasn't been recorded yet (so nothing is missed when the
  // period closes before the payments of its last days are recorded).
  const spent =
    sumByCurrency(
      spendingBetween(subscriptions, transactions, period.start, period.end, period.start)
    )[currency] ?? 0
  return {
    amount: budget > 0 ? Math.max(0, Math.round((budget - spent) * 100) / 100) : 0,
    currency,
    budget,
    spent,
  }
}
