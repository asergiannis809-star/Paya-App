import { useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import ExpenseForm from '../../components/ExpenseForm'
import { useAuth } from '../../context/AuthContext'
import { useT } from '../../context/LanguageContext'
import { addExpense } from '../../hooks/useTransactions'
import { parseIsoDate } from '../../utils/dates'

// Add a one-off expense (from the + in the tab bar).
export default function AddExpense() {
  const { t } = useT()
  const { user } = useAuth()
  // Opened with ?date=2026-12-16: start on that day.
  const { date } = useLocalSearchParams()
  const [initial] = useState(() => {
    const day = parseIsoDate(date)
    return day ? { date: day } : {}
  })
  return (
    <ExpenseForm
      title={t('expense.addTitle')}
      subtitle={t('expense.addSubtitle')}
      submitLabel={t('expense.addSubmit')}
      initial={initial}
      onSubmit={(data) => addExpense(user.uid, data)}
    />
  )
}
