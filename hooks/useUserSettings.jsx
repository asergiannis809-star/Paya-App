import { createContext, useContext, useEffect, useRef, useState } from 'react'
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../context/AuthContext'

export const DEFAULT_SETTINGS = {
  defaultCurrency: 'EUR',
  language: null, // null = not chosen yet on this account; LanguageProvider uses the device's choice
  remindersEnabled: true,
  darkMode: false,
  soundsEnabled: true, // coin clinks on the Home jar
  addButtonSide: 'right', // the + in the tab bar: 'right' of Home (Home · +) or 'left' (+ · Home)
  monthlyBudget: null, // { amount, currency } or null; the Home jar fills against it
  budgetMode: 'fixed', // 'fixed': monthlyBudget + income; 'income': only the income logged
  periodStartDay: 1, // budget periods start on this day of the month (1–28)
  savingsFrom: null, // start of the first period whose leftover goes to savings (set once)
}

const SettingsContext = createContext(null)

// Loads the signed-in user's preferences (users/{uid}.settings) once for the whole app.
export function SettingsProvider({ children }) {
  const { user } = useAuth()
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [loaded, setLoaded] = useState(false)
  // True for a new account until onboarding is finished (or skipped).
  const [needsOnboarding, setNeedsOnboarding] = useState(false)
  // Once an account is known to need onboarding, it keeps needing it until `onboarded: true`
  // arrives. Right after sign-up the profile doc is written in steps (the language, then
  // the profile), and a doc without the flag must not count as "already onboarded".
  const pendingOnboarding = useRef(false)

  useEffect(() => {
    pendingOnboarding.current = false
    setNeedsOnboarding(false)
    if (!user) {
      // Signed out: forget the previous account's settings.
      setSettings(DEFAULT_SETTINGS)
      setLoaded(false)
      return
    }
    return onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        const data = snap.data()
        // No profile in the offline cache says nothing yet: wait for the server.
        if (!snap.exists() && snap.metadata.fromCache) return
        // Accounts made before onboarding existed have no flag: they count as onboarded.
        if (!snap.exists() || data?.onboarded === false) pendingOnboarding.current = true
        if (data?.onboarded === true) pendingOnboarding.current = false
        setNeedsOnboarding(pendingOnboarding.current)
        setSettings({ ...DEFAULT_SETTINGS, ...(data?.settings ?? {}) })
        setLoaded(true)
      },
      (err) => {
        console.warn('Failed to load settings', err?.code, err?.message)
        setLoaded(true)
      }
    )
  }, [user])

  // Saves only the changed keys; the snapshot listener updates `settings`.
  const updateSettings = (changes) => {
    setSettings((s) => ({ ...s, ...changes })) // optimistic
    return setDoc(doc(db, 'users', user.uid), { settings: changes }, { merge: true })
  }

  // Finishes onboarding in one write: the chosen settings, the subscriptions picked
  // (Firestore payloads, as the Add subscription form saves them) and the onboarded flag.
  // The root layout then opens Home.
  // `answers`: replies to onboarding questions, kept on the profile (users/{uid}.onboarding).
  const completeOnboarding = ({ settings: changes = {}, subscriptions = [], answers = {} } = {}) => {
    const batch = writeBatch(db)
    const subs = collection(db, 'users', user.uid, 'subscriptions')
    subscriptions.forEach((data) =>
      batch.set(doc(subs), { ...data, createdAt: serverTimestamp() })
    )
    batch.set(
      doc(db, 'users', user.uid),
      { settings: changes, onboarding: answers, onboarded: true, onboardedAt: serverTimestamp() },
      { merge: true }
    )
    return batch.commit()
  }

  return (
    <SettingsContext.Provider
      value={{ settings, loaded, updateSettings, needsOnboarding, completeOnboarding }}
    >
      {children}
    </SettingsContext.Provider>
  )
}

export default function useUserSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useUserSettings must be used inside <SettingsProvider>')
  return ctx
}
