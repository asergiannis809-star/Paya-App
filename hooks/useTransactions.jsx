import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'
import { firestoreErrorMessage } from '../utils/feedback'
import { startOfDay } from '../utils/subscriptions'
import { toDate } from '../utils/dates'

// One-off money movements, saved at users/{uid}/transactions/{id}:
//   { type: 'expense', amount, currency, category, date (Timestamp), note, createdAt }
// `type` is 'expense'; 'income' for money added to this month's budget (Home → Edit your
// money); or 'subscription' for a subscription payment, recorded when its date arrives
// (see useSubscriptionPaymentSync), with: subscriptionId, name, presetId, color, tint, and
// status 'paid' | 'skipped' ('skipped' = the user said it didn't go out; left out of totals);
// or 'saving': what was left of a finished budget period, in the savings jar (useSavingsSync),
// with periodStart, budget and spent; shown on the Savings screen (Home → piggy bank).
// Subscriptions stay in their own collection; screens combine the two when needed.

// Firestore doc → item used by the UI.
const toTransaction = (snap) => {
  const data = snap.data()
  const date = toDate(data.date)
  return {
    id: snap.id,
    type: ['income', 'subscription', 'saving'].includes(data.type) ? data.type : 'expense',
    amount: Number(data.amount) || 0,
    currency: data.currency ?? 'EUR',
    category: data.category ?? 'Other',
    date: date ? startOfDay(date) : null,
    note: data.note ?? '',
    // Subscription payments only
    subscriptionId: data.subscriptionId ?? null,
    name: data.name ?? '',
    presetId: data.presetId ?? null,
    color: data.color ?? null,
    tint: data.tint ?? null,
    status: data.status === 'skipped' ? 'skipped' : 'paid',
    // Subscription payments: what the user decided on its card on Home ('paid', 'kept' or
    // 'cancelled'; null = not yet), and "Later" (the card comes back from this time).
    decision: ['paid', 'kept', 'cancelled'].includes(data.decision) ? data.decision : null,
    decidedAt: toDate(data.decidedAt),
    snoozedUntil: toDate(data.snoozedUntil),
    // Savings only: the budget period it's what was left of, and that period's budget and
    // spending (null on other entries).
    periodStart: toDate(data.periodStart),
    budget: data.budget ?? null,
    spent: data.spent ?? null,
    // Null briefly while a new doc is saving.
    createdAt: toDate(data.createdAt),
  }
}

// Newest first; same day → most recently added first.
const byNewest = (a, b) =>
  (b.date ?? 0) - (a.date ?? 0) || (b.createdAt ?? Infinity) - (a.createdAt ?? Infinity)

const TransactionsContext = createContext(null)
const NONE = [] // stable empty list while nothing is loaded

// Live list of the signed-in user's transactions, loaded once for the whole app
// (same pattern as SubscriptionsProvider).
export function TransactionsProvider({ children }) {
  const { user } = useAuth()
  const uid = user?.uid ?? null
  // Tagged with the account it was loaded for, so another account's list is never shown.
  const [loaded, setLoaded] = useState({ uid: null, transactions: [], error: null })

  useEffect(() => {
    if (!uid) return
    return onSnapshot(
      collection(db, 'users', uid, 'transactions'),
      (snapshot) => {
        setLoaded({ uid, transactions: snapshot.docs.map(toTransaction).sort(byNewest), error: null })
      },
      (err) => {
        console.warn('Failed to load transactions', err?.code, err?.message)
        setLoaded((prev) => ({
          uid,
          transactions: prev.uid === uid ? prev.transactions : [],
          error: err,
        }))
      }
    )
  }, [uid])

  const current = loaded.uid === uid
  const value = useMemo(
    () => ({
      transactions: current ? loaded.transactions : NONE,
      loading: !current,
      error: current ? loaded.error : null,
    }),
    [current, loaded]
  )
  return <TransactionsContext.Provider value={value}>{children}</TransactionsContext.Provider>
}

export default function useTransactions() {
  const ctx = useContext(TransactionsContext)
  if (!ctx) throw new Error('useTransactions must be used inside <TransactionsProvider>')
  const { transactions, loading, error } = ctx
  // Message built at render time so it follows the current language.
  return { transactions, loading, error: error ? firestoreErrorMessage(error, 'loadExpenses') : '' }
}

// Save money added to this month's budget (Home → Add money): an 'income' transaction.
// `data`: { amount, currency, date (Date), note }. Throws on failure.
export const addIncome = (uid, { amount, currency, date, note }) =>
  addDoc(collection(db, 'users', uid, 'transactions'), {
    type: 'income',
    amount: Math.round(amount * 100) / 100,
    currency,
    category: 'Income',
    date: Timestamp.fromDate(startOfDay(date)),
    note: note?.trim() ?? '',
    createdAt: serverTimestamp(),
  })

// Save a new expense. `data`: { amount, currency, category, date (Date), note }.
// Throws on failure (the caller shows the error).
export const addExpense = (uid, { amount, currency, category, date, note }) =>
  addDoc(collection(db, 'users', uid, 'transactions'), {
    type: 'expense',
    amount: Math.round(amount * 100) / 100,
    currency,
    category,
    date: Timestamp.fromDate(startOfDay(date)),
    note: note?.trim() ?? '',
    createdAt: serverTimestamp(),
  })

// Change an existing expense (Edit expense). Same fields as addExpense. Throws on failure.
export const updateExpense = (uid, id, { amount, currency, category, date, note }) =>
  updateDoc(doc(db, 'users', uid, 'transactions', id), {
    amount: Math.round(amount * 100) / 100,
    currency,
    category,
    date: Timestamp.fromDate(startOfDay(date)),
    note: note?.trim() ?? '',
    updatedAt: serverTimestamp(),
  })

// Change the amount of added money or of a recorded subscription payment (History).
export const updateTransactionAmount = (uid, id, amount) =>
  updateDoc(doc(db, 'users', uid, 'transactions', id), {
    amount: Math.round(amount * 100) / 100,
    updatedAt: serverTimestamp(),
  })

// Delete an expense or added money. Throws on failure.
export const deleteTransaction = (uid, id) => deleteDoc(doc(db, 'users', uid, 'transactions', id))

// Mark a recorded subscription payment as not having gone out ('skipped') or back as 'paid'.
// It stays recorded, so it isn't recorded again, but a skipped one counts for nothing.
export const setPaymentStatus = (uid, id, status) =>
  updateDoc(doc(db, 'users', uid, 'transactions', id), { status, updatedAt: serverTimestamp() })

// Delete a subscription's recorded payments dated on or after `from` (used when its payment
// dates change, so this month's payments are recorded again on the new dates).
export const clearRecordedPayments = (uid, transactions, subscriptionId, from) =>
  Promise.all(
    transactions
      .filter((tx) => tx.type === 'subscription' && tx.subscriptionId === subscriptionId && tx.date >= from)
      .map((tx) => deleteDoc(doc(db, 'users', uid, 'transactions', tx.id)))
  )

// Home → Clear all: refills the budget jar by clearing spending dated on or before today,
// from `from` (a Date; null = all time). One-off expenses are deleted. Subscription payments
// are marked 'skipped' rather than deleted, so they aren't recorded again (they're recorded
// automatically when their date arrives). Income and the savings jar are left alone.
// Returns how many entries were cleared. Throws on failure (some may be cleared by then).
export async function clearSpending(uid, transactions, from) {
  const today = startOfDay(new Date())
  const inRange = (tx) => tx.date && tx.date <= today && (!from || tx.date >= startOfDay(from))
  const expenses = transactions.filter((tx) => tx.type === 'expense' && inRange(tx))
  const payments = transactions.filter(
    (tx) => tx.type === 'subscription' && tx.status !== 'skipped' && inRange(tx)
  )
  const writes = [
    ...expenses.map((tx) => (batch) => batch.delete(doc(db, 'users', uid, 'transactions', tx.id))),
    ...payments.map((tx) => (batch) =>
      batch.update(doc(db, 'users', uid, 'transactions', tx.id), {
        status: 'skipped',
        updatedAt: serverTimestamp(),
      })
    ),
  ]
  // A Firestore batch holds up to 500 writes.
  for (let i = 0; i < writes.length; i += 400) {
    const batch = writeBatch(db)
    writes.slice(i, i + 400).forEach((write) => write(batch))
    await batch.commit()
  }
  return writes.length
}
