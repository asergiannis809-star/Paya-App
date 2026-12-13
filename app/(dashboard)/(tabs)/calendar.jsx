import { ActivityIndicator, PanResponder, Pressable, ScrollView, Text, View } from 'react-native'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import useSubscriptions from '../../../hooks/useSubscriptions'
import {
  cycleLabel,
  formatMoney,
  formatTotals,
  paymentsBetween,
  startOfDay,
} from '../../../utils/subscriptions'
import { makeStyles, useTheme } from '../../../context/ThemeContext'
import { useTabBarSpace } from '../../../constants/layout'
import SubscriptionAvatar from '../../../components/SubscriptionAvatar'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { enterUp, pageEnter } from '../../../constants/motion'
import { useT } from '../../../context/LanguageContext'
import { categoryLabel, locale, upper } from '../../../i18n'

// Mon…Sun in the current language (1 Jan 2024 was a Monday).
const weekdayNames = () =>
  Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' })
  )

const capitalize = (text = '') => text.charAt(0).toUpperCase() + text.slice(1)
const MAX_ICONS = 2 // subscription icons per day box; the rest show as "+N"
const ICON_SIZE = 20

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
const sameDay = (a, b) => a && b && dayKey(a) === dayKey(b)
// "2026-11-24" (local date), for passing a day to the Add subscription screen.
const isoDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const toEntries = (payments) =>
  payments.map((p) => ({ amount: p.sub.price, currency: p.sub.currency }))

// Monday-first grid for the month; days outside the month are null. Always 6 weeks, so
// every page of the calendar has the same height.
const buildWeeks = (year, month) => {
  const offset = (new Date(year, month, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = [
    ...Array(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1)),
  ]
  while (cells.length < 42) cells.push(null)
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

const PAGE_MS = 280 // page-turn duration

// One page of the pager: a month's 6 weeks of day boxes.
const MonthPage = ({ year, month, width, byDay, today, selected, onSelect, style, entering }) => {
  const styles = useStyles()
  const weeks = useMemo(() => buildWeeks(year, month), [year, month])
  return (
    <Animated.View entering={entering} style={[{ width }, style]}>
      {weeks.map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((date, j) => (
            <DayCell
              key={date ? dayKey(date) : `empty-${i}-${j}`}
              date={date}
              payments={date ? byDay[dayKey(date)] ?? [] : []}
              isToday={sameDay(date, today)}
              isSelected={sameDay(date, selected)}
              isPast={!!date && date < today}
              onPress={() => onSelect(date)}
            />
          ))}
        </View>
      ))}
    </Animated.View>
  )
}

// One day of the month as a rounded box: the number at the top, payment dots at the bottom.
const DayCell = ({ date, payments, isToday, isSelected, isPast, onPress }) => {
  const styles = useStyles()
  const { t } = useT()
  if (!date) return <View style={[styles.cell, styles.cellEmpty]} />
  const shown = payments.slice(0, MAX_ICONS)
  const extra = payments.length - shown.length
  const hasPayments = payments.length > 0
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={t('calendar.dayA11y', { day: date.getDate(), count: payments.length })}
      style={({ pressed }) => [
        styles.cell,
        hasPayments && styles.cellPayments,
        isToday && styles.cellToday,
        isSelected && styles.cellSelected,
        pressed && styles.pressed,
      ]}
    >
      <Text
        style={[
          styles.dayText,
          isPast && styles.dayTextPast,
          isToday && styles.dayTextToday,
          isSelected && styles.dayTextSelected,
        ]}
      >
        {date.getDate()}
      </Text>
      {/* Round icons of the subscriptions due that day, overlapping like avatars. */}
      <View style={styles.icons}>
        {shown.map((p, i) => (
          <View
            key={p.sub.id}
            style={[
              styles.iconRing,
              i > 0 && styles.iconOverlap,
              hasPayments && styles.iconRingPayments,
              isSelected && styles.iconRingSelected,
            ]}
          >
            <SubscriptionAvatar sub={p.sub} size={ICON_SIZE} radius={ICON_SIZE / 2} />
          </View>
        ))}
        {extra > 0 && (
          <Text style={[styles.moreIcons, isSelected && styles.moreIconsSelected]}>+{extra}</Text>
        )}
      </View>
    </Pressable>
  )
}

const PaymentRow = ({ payment, isPast }) => {
  const styles = useStyles()
  const { sub } = payment
  const { t } = useT()
  return (
    <Pressable
      onPress={() => router.push(`/edit-subscription/${sub.id}`)}
      accessibilityRole="button"
      accessibilityHint={t('common.openSubscription')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <SubscriptionAvatar sub={sub} size={40} radius={20} />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>{sub.name}</Text>
        <Text style={styles.cardSubtitle}>
          {cycleLabel(sub.cycle, sub.customDays)} • {categoryLabel(sub.category)}
        </Text>
      </View>
      <View style={styles.cardPrice}>
        <Text style={styles.priceText}>{formatMoney(sub.price, sub.currency)}</Text>
        <Text style={styles.priceSub}>{isPast ? t('calendar.paid') : t('calendar.due')}</Text>
      </View>
    </Pressable>
  )
}

export default function Calendar() {
  const { colors } = useTheme()
  const styles = useStyles()
  const tabSpace = useTabBarSpace() // room for the floating tab bar
  const { t, lang } = useT()
  const { subscriptions, loading, error } = useSubscriptions()
  const today = startOfDay(new Date())
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selected, setSelected] = useState(today)

  const year = month.getFullYear()
  const monthIndex = month.getMonth()

  // Payments from the previous through the next month (the pager shows all three while
  // dragging), grouped by day; plus the visible month's payments for the summary.
  const { byDay, monthPayments } = useMemo(() => {
    const from = new Date(year, monthIndex - 1, 1)
    const to = new Date(year, monthIndex + 2, 0)
    const map = {}
    const all = []
    subscriptions.forEach((sub) => {
      paymentsBetween(sub.firstDate, sub.cycle, sub.customDays, from, to).forEach((date) => {
        const p = { sub, date }
        ;(map[dayKey(date)] ??= []).push(p)
        if (date.getFullYear() === year && date.getMonth() === monthIndex) all.push(p)
      })
    })
    return { byDay: map, monthPayments: all }
  }, [subscriptions, year, monthIndex])

  // Which way the last month change went (1 = forward, -1 = back): the month name slides
  // that way. null until the first change, so nothing animates when the tab opens.
  const [direction, setDirection] = useState(null)
  // Set only for "Back to today" (which can jump many months): the page slides in instead
  // of being turned.
  const [jump, setJump] = useState(null)

  const changeMonth = (delta) => {
    const next = new Date(year, monthIndex + delta, 1)
    setDirection(delta > 0 ? 1 : -1)
    setJump(null)
    setMonth(next)
    // Keep a sensible selection: today if it's in that month, else the 1st.
    setSelected(
      next.getFullYear() === today.getFullYear() && next.getMonth() === today.getMonth()
        ? today
        : next
    )
  }

  const goToday = () => {
    const current = new Date(today.getFullYear(), today.getMonth(), 1)
    const dir = current > month ? 1 : -1
    setDirection(dir)
    setJump(dir)
    setMonth(current)
    setSelected(today)
  }

  // ---- Page-turn pager ----
  // Three pages side by side (previous, current, next). Dragging moves them with the
  // finger; releasing turns to the neighbour or springs back. After a turn the months
  // shift by one and the row re-centres without a visible jump.
  const [pageWidth, setPageWidth] = useState(0)
  const width = useSharedValue(0)
  const offset = useSharedValue(0) // drag distance from the centred position
  const busy = useRef(false) // a turn is in progress; ignore input until it lands

  const turnPage = (dir) => {
    if (busy.current) return
    if (!pageWidth) return changeMonth(dir)
    busy.current = true
    offset.value = withTiming(-dir * pageWidth, { duration: PAGE_MS })
    setTimeout(() => changeMonth(dir), PAGE_MS)
  }

  // Once the new month has rendered in the centre, re-centre the row before it's painted.
  useLayoutEffect(() => {
    offset.value = 0
    busy.current = false
  }, [year, monthIndex, offset])

  const turnPageRef = useRef(turnPage)
  turnPageRef.current = turnPage
  const swipe = useRef(
    PanResponder.create({
      // Only claim clearly horizontal drags, so vertical scrolling still works.
      onMoveShouldSetPanResponder: (_, g) =>
        !busy.current && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        if (busy.current) return
        const w = width.value
        offset.value = Math.max(-w, Math.min(w, g.dx))
      },
      onPanResponderRelease: (_, g) => {
        if (busy.current) return
        const w = width.value
        // A quarter of the width, or a quick flick, turns the page.
        if (g.dx < -w * 0.25 || g.vx < -0.5) turnPageRef.current(1)
        else if (g.dx > w * 0.25 || g.vx > 0.5) turnPageRef.current(-1)
        else offset.value = withTiming(0, { duration: 200 })
      },
      onPanResponderTerminate: () => {
        offset.value = withTiming(0, { duration: 200 })
      },
    })
  ).current

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -width.value + offset.value }],
  }))
  // Depth while turning: the page leaving shrinks and dims, the page arriving grows to full.
  const usePageStyle = (position) =>
    useAnimatedStyle(() => {
      const w = width.value || 1
      const distance = Math.min(Math.abs(position * w + offset.value) / w, 1)
      return { opacity: 1 - distance * 0.45, transform: [{ scale: 1 - distance * 0.08 }] }
    })
  const prevStyle = usePageStyle(-1)
  const currentStyle = usePageStyle(0)
  const nextStyle = usePageStyle(1)

  const selectedPayments = (selected && byDay[dayKey(selected)]) ?? []
  const weekdays = useMemo(weekdayNames, [lang])
  const monthTitle = capitalize(
    month.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
  )
  const selectedTitle = selected?.toLocaleDateString(locale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  const isCurrentMonth =
    year === today.getFullYear() && monthIndex === today.getMonth()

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

        <View style={styles.calendarCard}>
          <View style={styles.monthRow}>
            <Pressable
              onPress={() => turnPage(-1)}
              hitSlop={10}
              accessibilityLabel={t('calendar.previousMonth')}
              style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={18} color={colors.ink} />
            </Pressable>
            <Pressable
              onPress={goToday}
              disabled={isCurrentMonth}
              accessibilityLabel={t('calendar.monthA11y', { month: monthTitle })}
              style={styles.monthTitleWrap}
            >
              <Animated.Text
                key={monthTitle}
                entering={direction ? pageEnter(direction) : undefined}
                style={styles.monthTitle}
              >
                {monthTitle}
              </Animated.Text>
              {!isCurrentMonth && <Text style={styles.todayLink}>{t('calendar.backToToday')}</Text>}
            </Pressable>
            <Pressable
              onPress={() => turnPage(1)}
              hitSlop={10}
              accessibilityLabel={t('calendar.nextMonth')}
              style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-forward" size={18} color={colors.ink} />
            </Pressable>
          </View>

          <View style={styles.week}>
            {weekdays.map((d, i) => (
              <Text key={i} style={styles.weekday} numberOfLines={1}>{d}</Text>
            ))}
          </View>

          {/* Pager: previous, current and next month side by side. Drag to turn the page. */}
          <View
            style={styles.pageClip}
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width
              setPageWidth(w)
              width.value = w
            }}
            {...swipe.panHandlers}
          >
            {pageWidth > 0 && (
              <Animated.View style={[styles.pagerRow, { width: pageWidth * 3 }, rowStyle]}>
                {[-1, 0, 1].map((delta) => {
                  const m = new Date(year, monthIndex + delta, 1)
                  return (
                    <MonthPage
                      // Keyed by month, so after a turn the incoming page is reused in the
                      // centre rather than re-created (no flicker).
                      key={`${m.getFullYear()}-${m.getMonth()}`}
                      year={m.getFullYear()}
                      month={m.getMonth()}
                      width={pageWidth}
                      byDay={byDay}
                      today={today}
                      selected={selected}
                      onSelect={setSelected}
                      style={delta < 0 ? prevStyle : delta > 0 ? nextStyle : currentStyle}
                      entering={delta === 0 && jump ? pageEnter(jump) : undefined}
                    />
                  )
                })}
              </Animated.View>
            )}
          </View>
        </View>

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

  // Month grid
  calendarCard: {
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 10,
    marginTop: 20,
  },
  // Keeps the outgoing month from drawing outside the card while it slides away.
  pageClip: {
    overflow: 'hidden',
  },
  pagerRow: {
    flexDirection: 'row',
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  navButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitleWrap: {
    alignItems: 'center',
  },
  monthTitle: {
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  todayLink: {
    color: c.stone,
    fontSize: 12,
    marginTop: 2,
    textDecorationLine: 'underline',
  },
  week: {
    flexDirection: 'row',
    gap: 5,
    marginBottom: 5,
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
    color: c.stone,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 2,
  },

  // Day boxes
  cell: {
    flex: 1,
    minHeight: 60,
    borderRadius: 10,
    paddingTop: 5,
    paddingHorizontal: 5,
    paddingBottom: 6,
    justifyContent: 'space-between',
    backgroundColor: c.ivory,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  cellEmpty: {
    backgroundColor: 'transparent',
  },
  cellPayments: {
    backgroundColor: c.accentSoft,
  },
  cellToday: {
    borderColor: c.ink,
  },
  cellSelected: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
  dayText: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  dayTextPast: {
    color: c.stone,
  },
  dayTextToday: {
    color: c.ink,
    fontWeight: '800',
  },
  dayTextSelected: {
    color: c.ivory,
    fontWeight: '800',
  },
  icons: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: ICON_SIZE + 3,
  },
  // Thin ring in the box's colour, so overlapping icons stay distinct.
  iconRing: {
    borderRadius: ICON_SIZE,
    borderWidth: 1.5,
    borderColor: c.ivory,
  },
  iconRingPayments: {
    borderColor: c.card,
  },
  iconRingSelected: {
    borderColor: c.ink,
  },
  iconOverlap: {
    marginLeft: -8,
  },
  moreIcons: {
    color: c.stone,
    fontSize: 9,
    fontWeight: '800',
    marginLeft: 2,
  },
  moreIconsSelected: {
    color: c.ivory,
  },

  // Selected day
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: 16,
    paddingHorizontal: 14,
  },
  avatar: {
    marginRight: 14,
  },
  cardBody: {
    flex: 1,
  },
  cardTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: c.stone,
    fontSize: 13,
    marginTop: 2,
  },
  cardPrice: {
    alignItems: 'flex-end',
    marginLeft: 8,
  },
  priceText: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  priceSub: {
    color: c.stone,
    fontSize: 11,
    marginTop: 2,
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
