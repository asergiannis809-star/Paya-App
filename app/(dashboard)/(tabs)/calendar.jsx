import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import Animated from 'react-native-reanimated'
import useSubscriptions from '../../../hooks/useSubscriptions'
import useMonthSummary from '../../../hooks/useMonthSummary'
import { formatTotals, startOfDay } from '../../../utils/subscriptions'
import { dayKey, sameMonth, toEntries } from '../../../utils/calendar'
import { isoDate } from '../../../utils/dates'
import { makeStyles, useTheme } from '../../../context/ThemeContext'
import { useTabBarSpace } from '../../../constants/layout'
import { enterUp } from '../../../constants/motion'
import { useT } from '../../../context/LanguageContext'
import { locale, upper } from '../../../i18n'
import CalendarGrid from '../../../components/calendar/CalendarGrid'
import PaymentRow from '../../../components/calendar/PaymentRow'

export default function Calendar() {
  const { colors } = useTheme()
  const styles = useStyles()
  const tabSpace = useTabBarSpace() // room for the floating tab bar
  const { t } = useT()
  const { subscriptions, loading, error } = useSubscriptions()
  const today = startOfDay(new Date())
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selected, setSelected] = useState(today)
  const { byDay, monthPayments } = useMonthSummary(subscriptions, month)

  const changeMonth = (delta) => {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1)
    setMonth(next)
    // Keep a sensible selection: today if it's in that month, else the 1st.
    setSelected(sameMonth(next, today) ? today : next)
  }

  const goToday = () => {
    setMonth(new Date(today.getFullYear(), today.getMonth(), 1))
    setSelected(today)
  }

  const selectedPayments = (selected && byDay[dayKey(selected)]) ?? []
  const selectedTitle = selected?.toLocaleDateString(locale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabSpace }]}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{t('calendar.title')}</Text>
          {/* Add a subscription whose first payment is the selected day. */}
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/add-subscription',
                params: selected ? { date: isoDate(selected) } : {},
              })
            }
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('common.addSubscription')}
            style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={18} color={colors.ivory} />
            <Text style={styles.addButtonText} numberOfLines={1}>
              {t('common.addSubscription')}
            </Text>
          </Pressable>
        </View>
        <Text style={styles.subtitle}>
          {t('calendar.summary', {
            count: monthPayments.length,
            total: formatTotals(toEntries(monthPayments)),
          })}
        </Text>

        <CalendarGrid
          month={month}
          selected={selected}
          today={today}
          byDay={byDay}
          onSelect={setSelected}
          onChangeMonth={changeMonth}
          onToday={goToday}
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
        ) : selectedPayments.length === 0 ? (
          <Text style={styles.empty}>
            {subscriptions.length === 0 ? t('calendar.noSubs') : t('calendar.noPaymentsDay')}
          </Text>
        ) : (
          <View style={styles.list}>
            {selectedPayments.map((p, i) => (
              // Keyed by day too, so the rows animate again when another day is picked.
              <Animated.View key={`${dayKey(selected)}-${p.sub.id}`} entering={enterUp(i)}>
                <PaymentRow payment={p} isPast={p.date < today} />
              </Animated.View>
            ))}
          </View>
        )}
      </ScrollView>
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
  // Wraps on narrow screens (e.g. the longer Greek label), so the button drops below.
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    rowGap: 8,
    columnGap: 12,
  },
  title: {
    color: c.ink,
    fontWeight: '700',
    fontSize: 32,
  },
  // "+ Add subscription" pill
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 18,
    backgroundColor: c.ink,
  },
  addButtonText: {
    color: c.ivory,
    fontSize: 13,
    fontWeight: '700',
  },
  subtitle: {
    color: c.stone,
    fontSize: 14,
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
  empty: {
    color: c.stone,
    textAlign: 'center',
    marginTop: 24,
  },
  pressed: {
    opacity: 0.7,
  },
}))
