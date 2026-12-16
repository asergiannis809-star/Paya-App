import { useEffect, useRef } from 'react'
import { doc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'
import { isDeletingAccount } from '../utils/account'
import useSubscriptions from './useSubscriptions'
import useTransactions from './useTransactions'
import useUserSettings from './useUserSettings'
import { isoDate, toDate } from '../utils/dates'
import { periodContaining } from '../utils/period'
import { leftoverOf, savingId } from '../utils/savings'
import { startOfDay } from '../utils/subscriptions'

// Fills the savings jar: each time a budget period has ended, saves what was left of its
// budget (see utils/savings) as a 'saving' transaction. Mounted once while signed in.
//
// Savings start with the period that's running the first time this runs (saved as
// settings.savingsFrom), so nothing is guessed for months before the jar existed. If the app
// wasn't opened for a while, every period that ended since is saved, oldest first.
export default function useSavingsSync() {
  const { user } = useAuth()
  const { subscriptions, loading: subsLoading } = useSubscriptions()
  const { transactions, loading: txLoading } = useTransactions()
  const { settings, loaded, updateSettings } = useUserSettings()
  const pending = useRef(new Set())

  useEffect(() => {
    if (isDeletingAccount()) return // the account is being deleted: write nothing
    if (!user || !loaded || subsLoading || txLoading) return
    const startDay = settings.periodStartDay
    const today = startOfDay(new Date())
    const current = periodContaining(today, startDay)

    const from = toDate(settings.savingsFrom)
    if (!from) {
      updateSettings({ savingsFrom: Timestamp.fromDate(current.start) }).catch((err) =>
        console.warn('Failed to start the savings jar', err?.code, err?.message)
      )
      return
    }

    const saved = new Set(transactions.filter((tx) => tx.type === 'saving').map((tx) => tx.id))
    let period = periodContaining(from, startDay)
    for (let n = 0; period.end < current.start && n < 120; n += 1) {
      const id = savingId(isoDate(period.start))
      if (!saved.has(id) && !pending.current.has(id)) {
        pending.current.add(id)
        const left = leftoverOf(period, { subscriptions, transactions, settings })
        setDoc(doc(db, 'users', user.uid, 'transactions', id), {
          type: 'saving',
          amount: left.amount,
          currency: left.currency,
          date: Timestamp.fromDate(period.end),
          periodStart: Timestamp.fromDate(period.start),
          budget: left.budget,
          spent: left.spent,
          note: '',
          createdAt: serverTimestamp(),
        })
          .catch((err) => console.warn('Failed to save leftover money', err?.code, err?.message))
          .finally(() => pending.current.delete(id))
      }
      // The next period starts the day after this one ends.
      period = periodContaining(
        new Date(period.end.getFullYear(), period.end.getMonth(), period.end.getDate() + 1),
        startDay
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loaded, subsLoading, txLoading, subscriptions, transactions, settings])
}
