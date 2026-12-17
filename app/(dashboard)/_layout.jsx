import { Stack } from 'expo-router'
import { useTheme } from '../../context/ThemeContext'
import useReminderSync from '../../hooks/useReminderSync'
import useSubscriptionPaymentSync from '../../hooks/useSubscriptionPaymentSync'
import useSavingsSync from '../../hooks/useSavingsSync'

export default function DashboardLayout() {
  const { colors } = useTheme()
  useReminderSync()
  useSubscriptionPaymentSync() // records subscription payments as their dates arrive
  useSavingsSync() // moves what's left of each finished period into the savings jar
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.ivory } }}
    >
      <Stack.Screen name="(tabs)" />
      {/* History of everything (Home → clock icon, or Upcoming → View all) */}
      <Stack.Screen name="history" options={{ animation: 'slide_from_right' }} />
      {/* Savings jar (Home → piggy bank) */}
      <Stack.Screen name="savings" options={{ animation: 'slide_from_right' }} />
      {/* Add slides up like a sheet; edit slides in from the side. */}
      <Stack.Screen name="add-subscription" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="add-expense" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="edit-subscription/[id]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="edit-expense/[id]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="delete-account" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="account" options={{ animation: 'slide_from_right' }} />
      {/* Ask Paya, the AI assistant (Home → Ask Paya card) */}
      <Stack.Screen name="ask-paya" options={{ animation: 'slide_from_bottom' }} />
      {/* Paya Pro: the plans, then the checkout (Settings, or Ask Paya's badge / limit) */}
      <Stack.Screen name="pro" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="pro-checkout" options={{ animation: 'slide_from_right' }} />
    </Stack>
  )
}
