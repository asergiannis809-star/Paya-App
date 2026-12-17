import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { useMemo, useState } from 'react'
import { router } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import { SafeAreaView } from 'react-native-safe-area-context'
import Animated from 'react-native-reanimated'
import useSubscriptions from '../../../hooks/useSubscriptions'
import useTransactions from '../../../hooks/useTransactions'
import useMonthSummary from '../../../hooks/useMonthSummary'
import {
  formatShortDate,
  formatTotals,
  nextPaymentDate,
  startOfDay,
  sumByCurrency,
} from '../../../utils/subscriptions'
import { isoDate } from '../../../utils/dates'
import { dayKey, sameMonth, toEntries } from '../../../utils/calendar'
import { makeStyles, useTheme } from '../../../context/ThemeContext'
import { useTabBarSpace } from '../../../constants/layout'
import { enterUp } from '../../../constants/motion'
import { useT } from '../../../context/LanguageContext'
import { locale, upper } from '../../../i18n'
import CalendarGrid from '../../../components/calendar/CalendarGrid'
import PaymentRow, { TrialRow } from '../../../components/calendar/PaymentRow'
import MonthPicker from '../../../components/calendar/MonthPicker'

// The month at a glance: what's been paid and what's still to pay, every payment and expense
// on its day, and free trials ending (hourglass). Pick a day to see its list, or add an
// expense on it.
export default function Calendar() {
  const { colors } = useTheme()
  const styles = useStyles()
  const tabSpace = useTabBarSpace() // room for the floating tab bar
  const { t } = useT()
  const { subscriptions, loading: subsLoading, error: subsError } = useSubscriptions()
  const { transactions, loading: txLoading, error: txError } = useTransactions()
  const loading = subsLoading || txLoading
  const error = subsError || txError
  const today = startOfDay(new Date())
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selected, setSelected] = useState(today)
  // 1 / -1 when the month was changed by a jump rather than a page turn (the new month
  // slides in that way); null after a turn, which animates itself.
  const [jump, setJump] = useState(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const { byDay, monthPayments } = useMonthSummary(subscriptions, transactions, month)

  // Free trials ending, by day: active subscriptions only (a paused or cancelled one won't
  // charge after its trial).
  const trialsByDay = useMemo(() => {
    const out = {}
    subscriptions.forEach((sub) => {
      if (sub.status !== 'active' || !sub.trialEndsAt) return
      ;(out[dayKey(sub.trialEndsAt)] ??= []).push(sub)
    })
    return out
  }, [subscriptions])
  const monthTrials = Object.values(trialsByDay)
    .flat()
    .filter((sub) => sameMonth(sub.trialEndsAt, month))

  // Already paid (recorded payments and expenses) vs still to pay (subscriptions due from
  // today on). The bar shows the paid share when everything is in one currency.
  const paid = monthPayments.filter((p) => !p.projected)
  const due = monthPayments.filter((p) => p.projected)
  const totals = sumByCurrency(toEntries(monthPayments))
  const paidTotals = sumByCurrency(toEntries(paid))
  const currencies = Object.keys(totals)
  const paidShare =
    currencies.length === 1 && totals[currencies[0]] > 0
      ? Math.min(1, (paidTotals[currencies[0]] ?? 0) / totals[currencies[0]])
      : null

  // A sensible selection in a month: today if it's in that month, else the 1st.
  const defaultDay = (first) => (sameMonth(first, today) ? today : first)

  const changeMonth = (delta) => {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1)
    setJump(null)
    setMonth(next)
    setSelected(defaultDay(next))
  }

  // Jump to any day (today, a picked month, the next payment), sliding from the right side.
  const goTo = (day) => {
    const first = new Date(day.getFullYear(), day.getMonth(), 1)
    if (!sameMonth(first, month)) {
      setJump(first > month ? 1 : -1)
      setMonth(first)
    }
    setSelected(day)
  }

  const goToday = () => goTo(today)

  const pickMonth = (first) => {
    setPickerOpen(false)
    goTo(defaultDay(first))
  }

  const selectedPayments = (selected && byDay[dayKey(selected)]) ?? []
  const selectedTrials = (selected && trialsByDay[dayKey(selected)]) ?? []
  // On an empty day: the next subscription payment after it, with a link to jump there.
  const nextAfterSelected = useMemo(() => {
    if (!selected) return null
    const from = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate() + 1)
    let best = null
    subscriptions.forEach((sub) => {
      if (sub.status !== 'active' || !sub.firstDate) return
      const date = nextPaymentDate(sub.firstDate, sub.cycle, sub.customDays, from)
      if (date && (!best || date < best.date)) best = { sub, date }
    })
    return best
  }, [selected, subscriptions])

  const selectedTitle = selected?.toLocaleDateString(locale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  // "Thursday, 17 December" / "Πέμπτη, 17 Δεκεμβρίου"
  const headerDate = `${today.toLocaleDateString(locale(), { weekday: 'long' })}, ${today.toLocaleDateString(
    locale(),
    { day: 'numeric', month: 'long' }
  )}`

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabSpace }]}>
        {/* Today's date as the page title */}
        <Text style={styles.dateLabel}>{upper(t('calendar.todayIs'))}</Text>
        <Text style={styles.title}>{headerDate}</Text>

        {/* This month: paid so far and still to pay */}
        {!loading && monthPayments.length > 0 && (
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryCol}>
                <Text style={styles.summaryLabel}>{t('calendar.paidSoFar')}</Text>
                <Text style={styles.summaryAmount}>{formatTotals(toEntries(paid))}</Text>
              </View>
              <View style={[styles.summaryCol, styles.summaryColRight]}>
                <Text style={styles.summaryLabel}>{t('calendar.stillToPay')}</Text>
                <Text style={styles.summaryAmount}>{formatTotals(toEntries(due))}</Text>
              </View>
            </View>
            {paidShare !== null && (
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${paidShare * 100}%` }]} />
              </View>
            )}
            {monthTrials.length > 0 && (
              <View style={styles.trialLine}>
                <Ionicons name="hourglass" size={12} color={colors.accent} />
                <Text style={styles.trialText}>
                  {t('calendar.trialsThisMonth', { count: monthTrials.length })}
                </Text>
              </View>
            )}
          </View>
        )}

        <CalendarGrid
          month={month}
          jump={jump}
          selected={selected}
          today={today}
          byDay={byDay}
          trialsByDay={trialsByDay}
          onSelect={setSelected}
          onChangeMonth={changeMonth}
          onToday={goToday}
          onOpenPicker={() => setPickerOpen(true)}
        />

        <View style={styles.sectionRow}>
          <Text style={styles.sectionLabel}>{upper(selectedTitle)}</Text>
          {selectedPayments.length > 0 && (
            <Text style={styles.sectionTotal}>{formatTotals(toEntries(selectedPayments))}</Text>
          )}
        </View>

        {loading ? (
          <ActivityIndicator style={styles.empty} color={colors.ink} />
        ) : error ? (
          <Text style={styles.empty}>{error}</Text>
        ) : selectedPayments.length === 0 && selectedTrials.length === 0 ? (
          <View>
            <Text style={styles.empty}>
              {subscriptions.length === 0 && transactions.length === 0
                ? t('calendar.noSubs')
                : t('calendar.noPaymentsDay')}
            </Text>
            {nextAfterSelected && (
              <Pressable
                onPress={() => goTo(nextAfterSelected.date)}
                accessibilityRole="button"
                hitSlop={8}
                style={({ pressed }) => [styles.nextPayment, pressed && styles.pressed]}
              >
                <Text style={styles.nextPaymentText}>
                  {t('calendar.nextPayment', {
                    name: nextAfterSelected.sub.name,
                    date: formatShortDate(nextAfterSelected.date),
                  })}
                </Text>
                <Text style={styles.nextPaymentLink}>{t('calendar.goToDay')}</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View style={styles.list}>
            {/* Free trials ending first: they're what to act on. */}
            {selectedTrials.map((sub, i) => (
              <Animated.View key={`${dayKey(selected)}-trial-${sub.id}`} entering={enterUp(i)}>
                <TrialRow sub={sub} />
              </Animated.View>
            ))}
            {selectedPayments.map((p, i) => (
              // Keyed by day too, so the rows animate again when another day is picked.
              <Animated.View
                key={`${dayKey(selected)}-${p.key}`}
                entering={enterUp(selectedTrials.length + i)}
              >
                <PaymentRow payment={p} isPast={p.date < today} />
              </Animated.View>
            ))}
          </View>
        )}

        {/* Add an expense on the selected day (the form starts on that date). */}
        {!loading && selected && (
          <Pressable
            onPress={() =>
              router.push({ pathname: '/add-expense', params: { date: isoDate(selected) } })
            }
            accessibilityRole="button"
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={18} color={colors.ink} />
            <Text style={styles.addText}>
              {t('calendar.addExpenseOn', { date: formatShortDate(selected) })}
            </Text>
          </Pressable>
        )}
      </ScrollView>

      <MonthPicker
        visible={pickerOpen}
        month={month}
        today={today}
        onPick={pickMonth}
        onClose={() => setPickerOpen(false)}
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
    paddingBottom: 32,
  },
  dateLabel: {
    color: c.stone,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  title: {
    color: c.ink,
    fontSize: 30,
    fontWeight: '700',
    marginTop: 4,
  },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 10,
  },
  sectionLabel: {
    color: c.stone,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  sectionTotal: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  list: {
    gap: 10,
  },
  // This month: paid / still to pay
  summaryCard: {
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  summaryRow: {
    flexDirection: 'row',
  },
  summaryCol: {
    flex: 1,
  },
  summaryColRight: {
    alignItems: 'flex-end',
  },
  summaryLabel: {
    color: c.stone,
    fontSize: 12,
    fontWeight: '600',
  },
  summaryAmount: {
    color: c.ink,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 2,
  },
  bar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: c.border,
    marginTop: 12,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: c.accent,
  },
  trialLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  trialText: {
    color: c.ink,
    fontSize: 13,
  },
  // + Add an expense on this day
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.stone,
    paddingVertical: 14,
    marginTop: 12,
  },
  addText: {
    color: c.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  empty: {
    color: c.stone,
    textAlign: 'center',
    marginTop: 24,
  },
  // "Next payment: Netflix on 3 Jan · Go there"
  nextPayment: {
    alignItems: 'center',
    marginTop: 8,
    gap: 2,
  },
  nextPaymentText: {
    color: c.ink,
    fontSize: 13,
    textAlign: 'center',
  },
  nextPaymentLink: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.7,
  },
}))
