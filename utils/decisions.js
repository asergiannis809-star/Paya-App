import { doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore'
import { db } from '../firebase/config'
import { startOfDay } from './subscriptions'

// The core loop: a subscription payment appears on Home as a card, and the user decides.
//   Paid   — yes, it went out. Asked again next time.
//   Keep   — it went out, and they're happy with it: no cards for it for KEEP_MONTHS.
//   Later  — the card comes back tomorrow.
//   Cancel — the subscription is cancelled in Paya. A payment due today is skipped (it's
//            taken as not charged yet), so its money is back in the budget.
// Stored on the payment (users/{uid}/transactions/sub_…): decision, decidedAt, snoozedUntil;
// and on the subscription: keptUntil.

export const KEEP_MONTHS = 3
const LOOKBACK_DAYS = 7 // payments older than this without a decision are left alone

/**
 * Payments waiting for a decision, oldest first: recorded subscription payments from the
 * last week (today included) with no decision, not snoozed, whose subscription is still
 * active and not kept for now. → [{ tx, sub }]
 */
export function pendingDecisions(subscriptions, transactions, now = new Date()) {
  const today = startOfDay(now)
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - LOOKBACK_DAYS + 1)
  const subsById = new Map(subscriptions.map((s) => [s.id, s]))
  return transactions
    .filter(
      (tx) =>
        tx.type === 'subscription' &&
        tx.status !== 'skipped' &&
        !tx.decision &&
        tx.date &&
        tx.date >= from &&
        tx.date <= today &&
        !(tx.snoozedUntil && tx.snoozedUntil > now)
    )
    .map((tx) => ({ tx, sub: subsById.get(tx.subscriptionId) }))
    .filter(({ sub }) => sub && sub.status === 'active' && !(sub.keptUntil && sub.keptUntil > today))
    .sort((a, b) => a.tx.date - b.tx.date)
}

// How many payments were decided (paid, kept or cancelled) since `from`.
export const decisionsSince = (transactions, from) =>
  transactions.filter((tx) => tx.type === 'subscription' && tx.decision && tx.decidedAt && tx.decidedAt >= from).length

const ts = (date) => (date ? Timestamp.fromDate(date) : null)

/**
 * Saves a decision. Returns a function that undoes it (puts everything back as it was).
 * `choice`: 'paid' | 'kept' | 'later' | 'cancelled'.
 */
export async function decidePayment(uid, { tx, sub }, choice, now = new Date()) {
  const txRef = doc(db, 'users', uid, 'transactions', tx.id)
  const subRef = doc(db, 'users', uid, 'subscriptions', sub.id)
  const today = startOfDay(now)
  const batch = writeBatch(db)
  // What to put back on undo.
  const txBefore = { decision: tx.decision ?? null, decidedAt: ts(tx.decidedAt), snoozedUntil: ts(tx.snoozedUntil), status: tx.status }
  const subBefore = { keptUntil: ts(sub.keptUntil), status: sub.status, statusChangedAt: ts(sub.statusChangedAt) }

  if (choice === 'later') {
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    batch.update(txRef, { snoozedUntil: Timestamp.fromDate(tomorrow), updatedAt: serverTimestamp() })
  } else {
    const txChanges = { decision: choice, decidedAt: serverTimestamp(), snoozedUntil: null, updatedAt: serverTimestamp() }
    // Cancelled on the day it's due: taken as not charged, so it doesn't count.
    if (choice === 'cancelled' && tx.date >= today) txChanges.status = 'skipped'
    batch.update(txRef, txChanges)
    if (choice === 'kept') {
      const until = new Date(today.getFullYear(), today.getMonth() + KEEP_MONTHS, today.getDate())
      batch.update(subRef, { keptUntil: Timestamp.fromDate(until), updatedAt: serverTimestamp() })
    }
    if (choice === 'cancelled') {
      batch.update(subRef, { status: 'cancelled', statusChangedAt: serverTimestamp(), updatedAt: serverTimestamp() })
    }
  }
  await batch.commit()

  return async () => {
    const undo = writeBatch(db)
    undo.update(txRef, { ...txBefore, updatedAt: serverTimestamp() })
    if (choice === 'kept') undo.update(subRef, { keptUntil: subBefore.keptUntil, updatedAt: serverTimestamp() })
    if (choice === 'cancelled') {
      undo.update(subRef, { status: subBefore.status, statusChangedAt: subBefore.statusChangedAt, updatedAt: serverTimestamp() })
    }
    await undo.commit()
  }
}

