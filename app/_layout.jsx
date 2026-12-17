import { ActivityIndicator, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { Stack } from 'expo-router'
import { AuthProvider, useAuth } from '../context/AuthContext'
import { ThemeProvider, useTheme } from '../context/ThemeContext'
import { LanguageProvider, useT } from '../context/LanguageContext'
import { useRef } from 'react'
import useUserSettings, { SettingsProvider } from '../hooks/useUserSettings'
import { SubscriptionsProvider } from '../hooks/useSubscriptions'
import { TransactionsProvider } from '../hooks/useTransactions'

// The root layout wraps every screen in the app folder. GestureHandlerRootView lets
// gestures (e.g. swiping between months on the Calendar) work anywhere in the app.
export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <SettingsProvider>
          <SubscriptionsProvider>
            <TransactionsProvider>
              <ThemeProvider>
                <LanguageProvider>
                  <RootNavigator />
                </LanguageProvider>
              </ThemeProvider>
            </TransactionsProvider>
          </SubscriptionsProvider>
        </SettingsProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  )
}

function RootNavigator() {
  const { user, initializing } = useAuth()
  const { colors, ready: themeReady } = useTheme()
  const { ready: languageReady } = useT()
  const { loaded: profileLoaded, needsOnboarding } = useUserSettings()
  // Signed in, but the profile isn't loaded yet, so it isn't known whether onboarding comes first.
  const profilePending = !!user && !profileLoaded
  const started = useRef(false)

  // Wait until Firebase has restored the saved session (and the saved theme/language are known).
  // On launch with a saved session, also wait for the profile. After that the navigator stays
  // mounted: right after sign-in/sign-up, the sign-in screen stays up (busy) until it loads.
  if (initializing || !themeReady || !languageReady || (!started.current && profilePending)) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ivory }}>
        <ActivityIndicator color={colors.ink} />
      </View>
    )
  }

  started.current = true
  const home = needsOnboarding ? '/onboarding' : '/home'

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ivory } }}>
      {/* Transitions: start → sign-in rises from the bottom; entering the app
          (after sign-in, or from the start screen) cross-fades. */}
      {/* Start screen and login/register: only when signed out. */}
      {/* Signed in (also when the app opens with a saved session), these are off-limits: go
          straight to Home (not the first tab in file order), or to onboarding for a new account. */}
      <Stack.Protected guard={!user || profilePending} redirectTo={home}>
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="(auth)" options={{ animation: 'fade_from_bottom' }} />
      </Stack.Protected>

      {/* Onboarding: once, for a new account, before the app screens. */}
      <Stack.Protected guard={!!user && !profilePending && needsOnboarding} redirectTo={user ? '/home' : '/'}>
        <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
      </Stack.Protected>

      {/* App screens: only when signed in (and onboarded) */}
      {/* Signing out: back to the start screen. */}
      <Stack.Protected
        guard={!!user && !profilePending && !needsOnboarding}
        redirectTo={user ? home : '/'}
      >
        <Stack.Screen name="(dashboard)" options={{ animation: 'fade' }} />
      </Stack.Protected>
    </Stack>
  )
}
