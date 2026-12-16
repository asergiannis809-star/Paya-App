import { createContext, useContext, useEffect, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import useUserSettings from '../hooks/useUserSettings'
import { LANGUAGES, setLanguage, t } from '../i18n'
import { isDeletingAccount } from '../utils/account'

const STORAGE_KEY = 'paya.language'
// Set when the language is picked while signed out (start screen); applied to the
// account at the next sign-in, then cleared.
const PENDING_KEY = 'paya.languagePending'

const isSupported = (lang) => LANGUAGES.some((l) => l.value === lang)

const LanguageContext = createContext({ lang: 'en', t, ready: true, changeLanguage: async () => {} })

// The app language.
// - Signed out (start and sign-in screens): the choice saved on this device.
// - Signed in: the account's Language setting (Settings → Language).
// The most recent choice wins: picking Ελληνικά on the start screen and then signing in
// (or registering) saves Ελληνικά to the account.
export function LanguageProvider({ children }) {
  const { settings, loaded, updateSettings } = useUserSettings()
  const [deviceLang, setDeviceLang] = useState(null) // null = not read yet
  const [pending, setPending] = useState(false)

  useEffect(() => {
    AsyncStorage.multiGet([STORAGE_KEY, PENDING_KEY])
      .then(([[, saved], [, isPending]]) => {
        setDeviceLang(isSupported(saved) ? saved : 'en')
        setPending(isPending === '1')
      })
      .catch(() => setDeviceLang('en'))
  }, [])

  const accountLang = loaded && isSupported(settings.language) ? settings.language : null
  // A pending device choice (or an account with no language yet) uses the device's choice.
  const lang = (pending || !accountLang ? deviceLang : accountLang) ?? 'en'

  // Signed in with a pending or missing choice: save the device's choice to the account.
  useEffect(() => {
    if (!loaded || deviceLang === null) return
    if (isDeletingAccount()) return // don't re-create the profile of an account being deleted
    if (pending || !accountLang) {
      updateSettings({ language: deviceLang })
        .then(() => {
          setPending(false)
          AsyncStorage.removeItem(PENDING_KEY).catch(() => {})
        })
        .catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, pending, accountLang, deviceLang])

  // Keep the device's copy in step with the account (e.g. changed on another phone).
  useEffect(() => {
    if (accountLang && !pending && accountLang !== deviceLang) {
      setDeviceLang(accountLang)
      AsyncStorage.setItem(STORAGE_KEY, accountLang).catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountLang, pending])

  const changeLanguage = async (next) => {
    if (!isSupported(next)) return
    setDeviceLang(next)
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {})
    if (loaded) {
      await updateSettings({ language: next })
    } else {
      setPending(true)
      AsyncStorage.setItem(PENDING_KEY, '1').catch(() => {})
    }
  }

  // Set before children render so plain helpers that call t() use the right language.
  setLanguage(lang)

  // `ready` once the device's saved choice is known (it can override the account's).
  return (
    <LanguageContext.Provider
      value={{ lang, t, ready: deviceLang !== null, changeLanguage }}
    >
      {children}
    </LanguageContext.Provider>
  )
}

// Components call this (instead of importing t directly) so they re-render on a language change.
export const useT = () => useContext(LanguageContext)
