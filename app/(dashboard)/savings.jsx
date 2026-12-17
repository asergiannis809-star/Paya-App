import { useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import Animated from 'react-native-reanimated'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useAuth } from '../../context/AuthContext'
import { useT } from '../../context/LanguageContext'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import useSubscriptions from '../../hooks/useSubscriptions'
import useTransactions, { updateTransactionAmount } from '../../hooks/useTransactions'
import AmountSheet from '../../components/AmountSheet'
import { enterUp } from '../../constants/motion'
import { confirmAsync, firestoreErrorMessage } from '../../utils/feedback'
import { formatPeriod } from '../../utils/period'
import { formatMoney, formatShortDate, formatTotals } from '../../utils/subscriptions'

// The savings jar (Home → piggy bank): what was left of the budget at the end of each budget
// period (saved by useSavingsSync), the total, and what cancelled subscriptions no longer
// cost. Tap a period to change its amount or remove it.
export default function SavingsScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const { user } = useAuth()
  const { subscriptions, loading: subsLoading } = useSubscriptions()
  const { transactions, loading: txLoading } = useTransactions()
  const loading = subsLoading || txLoading
  const [editing, setEditing] = useState(null) // the saving open in the sheet

  const savings = useMemo(
    () =>
      transactions
        .filter((tx) => tx.type === 'saving' && tx.date)
        .sort((a, b) => b.date - a.date),
    [transactions]
  )
  const toEntries = (list) => list.map((x) => ({ amount: x.amount, currency: x.currency }))
  const total = formatTotals(toEntries(savings))
  const last = savings[0] ?? null

  // What the cancelled subscriptions no longer cost each month.
  const cancelled = subscriptions.filter((s) => s.status === 'cancelled')
  const cancelledMonthly = formatTotals(
    cancelled.map((s) => ({ amount: s.monthly, currency: s.currency }))
  )

  const periodOf = (tx) =>
    tx.periodStart ? formatPeriod({ start: tx.periodStart, end: tx.date }) : formatShortDate(tx.date)

  // ----- The sheet: change the amount, or remove the saving -----

  const saveAmount = (amount) =>
    updateTransactionAmount(user.uid, editing.id, amount).catch((err) => {
      throw new Error(firestoreErrorMessage(err, 'save'))
    })

  // Removing sets the period's saving to 0 rather than deleting it: useSavingsSync saves
  // every finished period that has no saving yet, so a deleted one would just come back.
  const remove = async () => {
    const ok = await confirmAsync(t('savings.removeTitle'), t('savings.removeMessage'))
    if (!ok) return false // keep the sheet open
    return updateTransactionAmount(user.uid, editing.id, 0).catch((err) => {
      throw new Error(firestoreErrorMessage(err, 'save'))
    })
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.titleRow}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t('common.goBack')}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
          <Text style={styles.title}>{t('savings.title')}</Text>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.ink} style={styles.loading} />
        ) : (
          <>
            {/* Total saved */}
            <Animated.View entering={enterUp(0)} style={styles.hero}>
              <View style={styles.heroIcon}>
                <MaterialCommunityIcons name="piggy-bank-outline" size={34} color={colors.hero} />
              </View>
              <Text style={styles.heroLabel}>{t('savings.totalLabel')}</Text>
              <Text style={styles.heroAmount} adjustsFontSizeToFit numberOfLines={1}>
                {total}
              </Text>
              <Text style={styles.heroText}>
                {last && last.amount > 0
                  ? t('savings.lastPeriod', { amount: formatMoney(last.amount, last.currency) })
                  : t('savings.hint')}
              </Text>
            </Animated.View>

            {/* Cancelled subscriptions */}
            {cancelled.length > 0 && (
              <Animated.View entering={enterUp(1)} style={styles.infoCard}>
                <Ionicons name="cut-outline" size={20} color={colors.ink} />
                <Text style={styles.infoText}>
                  {t('savings.cancelled', { count: cancelled.length, amount: cancelledMonthly })}
                </Text>
              </Animated.View>
            )}

            {/* Every period */}
            <Text style={styles.sectionTitle}>{t('savings.periodsTitle')}</Text>
            {savings.length === 0 ? (
              <Text style={styles.empty}>{t('savings.empty')}</Text>
            ) : (
              savings.map((tx, i) => (
                <Animated.View key={tx.id} entering={enterUp(i + 2)}>
                  <Pressable
                    onPress={() => setEditing(tx)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    <View style={styles.rowIcon}>
                      <MaterialCommunityIcons name="piggy-bank-outline" size={20} color={colors.accent} />
                    </View>
                    <View style={styles.rowBody}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {periodOf(tx)}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {tx.budget > 0
                          ? t('savings.budgetLine', {
                              budget: formatMoney(tx.budget, tx.currency),
                              spent: formatMoney(tx.spent ?? 0, tx.currency),
                            })
                          : t('savings.leftOver')}
                      </Text>
                    </View>
                    <Text style={[styles.rowAmount, tx.amount > 0 && styles.rowAmountPlus]}>
                      {tx.amount > 0 ? '+' : ''}
                      {formatMoney(tx.amount, tx.currency)}
                    </Text>
                  </Pressable>
                </Animated.View>
              ))
            )}
          </>
        )}
      </ScrollView>

      {/* One period's saving: change the amount, or remove it */}
      <AmountSheet
        visible={!!editing}
        title={t('savings.entry')}
        text={editing ? periodOf(editing) : ''}
        currency={editing?.currency ?? 'EUR'}
        initialAmount={editing?.amount ?? null}
        saveLabel={t('form.editSubmit')}
        onSave={saveAmount}
        // Already 0: nothing to remove.
        removeLabel={editing?.amount > 0 ? t('savings.remove') : undefined}
        onRemove={editing?.amount > 0 ? remove : undefined}
        onClose={() => setEditing(null)}
      />
    </SafeAreaView>
  )
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.ivory,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  pressed: {
    opacity: 0.7,
  },
  loading: {
    marginTop: 60,
  },

  // Header (same as History)
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 32,
    height: 32,
    justifyContent: 'center',
    marginLeft: -6,
  },
  title: {
    color: c.ink,
    fontSize: 26,
    fontWeight: '700',
  },

  // Total
  hero: {
    alignItems: 'center',
    backgroundColor: c.accentSoft,
    borderWidth: 1,
    borderColor: c.accent,
    borderRadius: 24,
    paddingVertical: 24,
    paddingHorizontal: 20,
    marginTop: 18,
  },
  heroIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLabel: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 14,
  },
  heroAmount: {
    color: c.ink,
    fontSize: 40,
    fontWeight: '800',
    marginTop: 2,
  },
  heroText: {
    color: c.stone,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
  },

  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginTop: 12,
  },
  infoText: {
    flex: 1,
    color: c.ink,
    fontSize: 14,
    lineHeight: 20,
  },

  // Periods
  sectionTitle: {
    color: c.ink,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 28,
    marginBottom: 10,
  },
  empty: {
    color: c.stone,
    fontSize: 14,
    lineHeight: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rowBody: {
    flex: 1,
  },
  rowTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    color: c.stone,
    fontSize: 12,
    marginTop: 2,
  },
  rowAmount: {
    color: c.stone,
    fontSize: 16,
    fontWeight: '700',
    marginLeft: 10,
  },
  rowAmountPlus: {
    color: c.ink,
  },
}))
