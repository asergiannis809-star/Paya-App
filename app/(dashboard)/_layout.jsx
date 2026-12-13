import { Stack } from 'expo-router'
import { useTheme } from '../../context/ThemeContext'
import useReminderSync from '../../hooks/useReminderSync'

export default function DashboardLayout() {
  const { colors } = useTheme()
  useReminderSync()
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ivory } }}
    >
      <Stack.Screen name="(tabs)" />
      {/* Full list, opened from Home → View all */}
      <Stack.Screen name="subscriptions" options={{ animation: 'slide_from_right' }} />
      {/* Add slides up like a sheet; edit slides in from the side. */}
      <Stack.Screen name="add-subscription" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="edit-subscription/[id]" options={{ animation: 'slide_from_right' }} />
    </Stack>
  )
}
