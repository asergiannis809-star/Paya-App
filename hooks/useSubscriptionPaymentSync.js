import { useEffect, useRef } from 'react'
import { doc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'
import { isDeletingAccount } from '../utils/account'
import useSubscriptions from './useSubscriptions'
import useTransactions from './useTransactions'
import { paymentId } from '../utils/spending'
import { paymentsBetween, startOfDay } from '../utils/subscriptions'

const BACKFILL_MONTHS = 12 // a subscription's first record goes back at most this far

// Records each subscription payment as a transaction once its date has arrived, with the
// price, name and logo it had then, so History and past months never change afterwards
// (not when the price changes, not when the subscription is deleted).
//
// For each subscription it records the payment dates after its latest recorded payment, up
// to today. A subscription with nothing recorded yet starts from its first payment date
// (at most BACKFILL_MONTHS back). A paused or cancelled one only up to the day before it was
// stopped; a resumed one only from the day it was resumed (nothing while it was paused). Each payment has a fixed id (subscription + day), so it is
// never written twice, and one the user marked as "didn't happen" is not brought back.
// Mounted once while signed in; runs whenever the lists change (and so on each app start).
export default function useSubscriptionPaymentSync() {
  const { user } = useAuth()
  const { subscriptions, loading: subsLoading } = useSubscriptions()
  const { transactions, loading: txLoading } = useTransactions()
  const pending = useRef(new Set()) // ids being written right now

  useEffect(() => {
    if (isDeletingAccount()) return // the account is being deleted: write nothing
    if (!user || subsLoading || txLoading) return
    const today = startOfDay(new Date())
    const earliest = new Date(today.getFullYear(), today.getMonth() - BACKFILL_MONTHS, 1)

    // Latest recorded payment, and every recorded id, per subscription.
    const latest = new Map()
    const ids = new Set()
    transactions.forEach((tx) => {
      if (tx.type !== 'subscription' || !tx.date) return
      ids.add(tx.id)
      const prev = latest.get(tx.subscriptionId)
      if (!prev || tx.date > prev) latest.set(tx.subscriptionId, tx.date)
    })

    subscriptions.forEach((sub) => {
      if (!sub.firstDate) return
      const last = latest.get(sub.id)
      const from = last
        ? new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)
        : sub.firstDate > earliest
          ? sub.firstDate
          : earliest
      const changed = sub.statusChangedAt ? startOfDay(sub.statusChangedAt) : null
      const stopped = sub.status === 'paused' || sub.status === 'cancelled'
      const start = !stopped && changed && changed > from ? changed : from
      const end = stopped && changed ? new Date(changed.getFullYear(), changed.getMonth(), changed.getDate() - 1) : today
      if (end < start) return
      paymentsBetween(sub.firstDate, sub.cycle, sub.customDays, start, end > today ? today : end).forEach((date) => {
        const id = paymentId(sub.id, date)
        if (ids.has(id) || pending.current.has(id)) return
        pending.current.add(id)
        setDoc(doc(db, 'users', user.uid, 'transactions', id), {
          type: 'subscription',
          subscriptionId: sub.id,
          name: sub.name,
          presetId: sub.presetId ?? null,
          color: sub.color ?? null,
          tint: sub.tint ?? null,
          category: sub.category,
          amount: sub.price,
          currency: sub.currency,
          date: Timestamp.fromDate(startOfDay(date)),
          status: 'paid',
          note: '',
          createdAt: serverTimestamp(),
        })
          .catch((err) => console.warn('Failed to record subscription payment', err?.code, err?.message))
          .finally(() => pending.current.delete(id))
      })
    })
  }, [user, subscriptions, transactions, subsLoading, txLoading])
}
