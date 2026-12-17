import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'
import { firestoreErrorMessage } from '../utils/feedback'
import { t } from '../i18n'
import { presetById } from '../constants/presets'
import { monthlyAmount, nextPaymentDate, startOfDay } from '../utils/subscriptions'
import { toDate } from '../utils/dates'

// Avatar colours, picked by name when a document has no colour of its own.
const PALETTE = [
  { color: '#1DB954', tint: '#E6F7EC' },
  { color: '#E50914', tint: '#FDE8E8' },
  { color: '#141414', tint: '#EAEAEA' },
  { color: '#F59E0B', tint: '#FEF3E2' },
  { color: '#8B5CF6', tint: '#EFE9FE' },
  { color: '#0EA5E9', tint: '#E0F2FE' },
]

const paletteFor = (name = '') => {
  const sum = [...name].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return PALETTE[sum % PALETTE.length]
}

// Firestore doc (users/{uid}/subscriptions/{id}) → item used by the UI.
// Saved by the Add subscription screen: name, price, currency, cycle, customDays,
// firstPaymentDate, category, ... The next payment date is worked out from firstPaymentDate.
const toSubscription = (snap) => {
  const data = snap.data()
  const preset = presetById(data.presetId)
  // Brand colour for services added from Popular; otherwise a colour picked by name.
  const fallback = preset ? { color: preset.color, tint: `${preset.color}22` } : paletteFor(data.name)
  // Older/hand-made docs may use "Monthly" etc. instead of "monthly".
  const cycle = String(data.cycle ?? 'monthly').toLowerCase()
  const customDays = data.customDays ?? 30
  const first = toDate(data.firstPaymentDate)
  const nextDate = first ? nextPaymentDate(first, cycle, customDays) : toDate(data.nextDate)
  const price = Number(data.price) || 0
  return {
    id: snap.id,
    presetId: preset ? preset.id : null,
    name: data.name || t('common.untitled'),
    category: data.category ?? 'Other',
    price,
    currency: data.currency ?? 'EUR',
    cycle,
    customDays,
    monthly: monthlyAmount(price, cycle, customDays),
    // Anchor for working out every payment date (calendar).
    firstDate: first ? startOfDay(first) : nextDate ? startOfDay(nextDate) : null,
    nextDate,
    // When it was added (null on hand-made docs, or briefly while a new doc is saving).
    createdAt: toDate(data.createdAt),
    // 'active', 'paused' (stopped for now) or 'cancelled' (stopped for good, but kept, with
    // its history). Paused and cancelled ones make no payments and send no reminders.
    // `statusChangedAt`: when it was last paused, cancelled or resumed (null if never).
    status: ['paused', 'cancelled'].includes(data.status) ? data.status : 'active',
    statusChangedAt: toDate(data.statusChangedAt),
    // "Keep" on a payment card: happy with it, so no payment cards for it until this day.
    keptUntil: toDate(data.keptUntil),
    // Last day of the free trial (null if none); shown on the calendar.
    trialEndsAt: data.trialEndsAt ? startOfDay(toDate(data.trialEndsAt)) : null,
    // Missing on older docs → no reminder.
    reminder: data.reminder?.enabled
      ? { enabled: true, daysBefore: Number(data.reminder.daysBefore) || 0 }
      : { enabled: false },
    color: preset ? fallback.color : data.color ?? fallback.color,
    tint: preset ? fallback.tint : data.tint ?? fallback.tint,
  }
}

const SubscriptionsContext = createContext(null)
const NONE = [] // stable empty list while nothing is loaded

// Live list of the signed-in user's subscriptions from Firestore, loaded once for the
// whole app (one listener, shared by Home, Calendar, Settings, reminders, ...).
export function SubscriptionsProvider({ children }) {
  const { user } = useAuth()
  const uid = user?.uid ?? null
  // Tagged with the account it was loaded for, so after signing out or switching
  // accounts the previous account's list is never shown.
  const [loaded, setLoaded] = useState({ uid: null, subscriptions: [], error: null })

  useEffect(() => {
    if (!uid) return
    return onSnapshot(
      collection(db, 'users', uid, 'subscriptions'),
      (snapshot) => {
        setLoaded({ uid, subscriptions: snapshot.docs.map(toSubscription), error: null })
      },
      (err) => {
        console.warn('Failed to load subscriptions', err?.code, err?.message)
        setLoaded((prev) => ({
          uid,
          subscriptions: prev.uid === uid ? prev.subscriptions : [],
          error: err,
        }))
      }
    )
  }, [uid])

  const current = loaded.uid === uid
  const value = useMemo(
    () => ({
      subscriptions: current ? loaded.subscriptions : NONE,
      active: current ? loaded.subscriptions.filter((s) => s.status === 'active') : NONE,
      loading: !current,
      error: current ? loaded.error : null,
    }),
    [current, loaded]
  )
  return <SubscriptionsContext.Provider value={value}>{children}</SubscriptionsContext.Provider>
}

export default function useSubscriptions() {
  const ctx = useContext(SubscriptionsContext)
  if (!ctx) throw new Error('useSubscriptions must be used inside <SubscriptionsProvider>')
  const { subscriptions, active, loading, error } = ctx
  // `subscriptions`: all of them; `active`: without the paused and cancelled ones.
  // Message built at render time so it follows the current language.
  return {
    subscriptions,
    active,
    loading,
    error: error ? firestoreErrorMessage(error, 'loadSubscriptions') : '',
  }
}
