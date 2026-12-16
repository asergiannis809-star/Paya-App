import { useRef } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import ExpenseForm from '../../../components/ExpenseForm'
import { useAuth } from '../../../context/AuthContext'
import { useT } from '../../../context/LanguageContext'
import { makeStyles, useTheme } from '../../../context/ThemeContext'
import useTransactions, { deleteTransaction, updateExpense } from '../../../hooks/useTransactions'

// Edit or delete an expense (opened from History or the Calendar). The expense comes from
// the live list that's already loaded, so the form opens straight away.
export default function EditExpense() {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t } = useT()
  const { id } = useLocalSearchParams()
  const { user } = useAuth()
  const { transactions, loading } = useTransactions()
  const found = transactions.find((x) => x.id === String(id) && x.type === 'expense')
  // Keep showing the form while a delete goes through (the live list drops it first).
  const last = useRef(null)
  if (found) last.current = found
  const tx = found ?? last.current

  if (!tx) {
    return (
      <View style={styles.center}>
        {loading ? (
          <ActivityIndicator color={colors.ink} />
        ) : (
          <>
            <Text style={styles.error}>{t('expense.notFound')}</Text>
            <Pressable onPress={() => router.back()} style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <Text style={styles.back}>{t('common.goBack')}</Text>
            </Pressable>
          </>
        )}
      </View>
    )
  }

  return (
    <ExpenseForm
      // Remount if another expense is opened in the same screen.
      key={tx.id}
      title={t('expense.editTitle')}
      subtitle={t('expense.editSubtitle')}
      submitLabel={t('expense.editSubmit')}
      initial={tx}
      onSubmit={(data) => updateExpense(user.uid, tx.id, data)}
      onDelete={() => deleteTransaction(user.uid, tx.id)}
    />
  )
}

const useStyles = makeStyles((c) => ({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.ivory,
    padding: 24,
  },
  error: {
    color: c.error,
    fontSize: 15,
    textAlign: 'center',
  },
  back: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 16,
  },
}))
