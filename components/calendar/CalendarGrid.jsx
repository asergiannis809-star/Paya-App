import { Pressable, Text, View } from 'react-native'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Ionicons from '@expo/vector-icons/Ionicons'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import { scheduleOnRN } from 'react-native-worklets'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { locale } from '../../i18n'
import { pageEnter } from '../../constants/motion'
import { buildWeeks, capitalize, dayKey, sameDay, sameMonth, weekdayNames } from '../../utils/calendar'
import DayCell from './DayCell'

const PAGE_MS = 280 // page turn from the arrow buttons
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1) // on-screen movement
const FLICK = 500 // points per second: a flick this fast turns the page whatever the distance

// The month card: month title (tap it to pick any month) with prev/next buttons, weekday
// names, and a swipeable pager of day boxes.
//   month          first day of the visible month
//   jump           1 / -1 when the month was changed by a jump (Back to today, the month
//                  picker, "next payment"): the page slides in that way. null after a turn.
//   byDay          payments grouped by dayKey (see useMonthSummary)
//   trialsByDay    subscriptions whose free trial ends that day, by dayKey
//   onChangeMonth  called with +1 / -1 once a page turn has landed
//   onToday        "Back to today" was tapped
//   onOpenPicker   the month name was tapped
export default function CalendarGrid({
  month,
  jump,
  selected,
  today,
  byDay,
  trialsByDay,
  onSelect,
  onChangeMonth,
  onToday,
  onOpenPicker,
}) {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t, lang } = useT()
  const year = month.getFullYear()
  const monthIndex = month.getMonth()

  // Which way the last page turn went (1 = forward, -1 = back): the month name slides that
  // way. null until the first change, so nothing animates when the tab opens.
  const [direction, setDirection] = useState(null)
  const titleDirection = jump ?? direction

  // ---- Page-turn pager ----
  // Three pages side by side (previous, current, next). Dragging moves them with the finger
  // on the UI thread; letting go turns to the neighbour (a quarter of the width, or a flick)
  // or springs back, carrying the finger's speed. After a turn the months shift by one and
  // the row re-centres without a visible jump.
  const [pageWidth, setPageWidth] = useState(0)
  const width = useSharedValue(0)
  const offset = useSharedValue(0) // drag distance from the centred position
  const busy = useSharedValue(false) // a turn is in progress: ignore input until it lands

  // Always the latest onChangeMonth, for the stable callback below.
  const onChangeMonthRef = useRef(onChangeMonth)
  useEffect(() => {
    onChangeMonthRef.current = onChangeMonth
  })
  const finishTurn = useCallback((dir) => {
    setDirection(dir)
    onChangeMonthRef.current(dir)
  }, [])

  // Once the new month has rendered in the centre, re-centre the row before it's painted.
  useLayoutEffect(() => {
    offset.set(0)
    busy.set(false)
  }, [year, monthIndex, offset, busy])

  // The arrow buttons: slide a whole page.
  const turnPage = (dir) => {
    if (busy.get()) return
    const w = width.get()
    if (!w) return finishTurn(dir)
    busy.set(true)
    offset.set(
      withTiming(-dir * w, { duration: PAGE_MS, easing: EASE_IN_OUT }, (finished) => {
        'worklet'
        if (finished) scheduleOnRN(finishTurn, dir)
        else busy.set(false)
      })
    )
  }

  // Only clearly horizontal drags: vertical ones still scroll the screen.
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      'worklet'
      if (busy.get()) return
      const w = width.get()
      offset.set(Math.max(-w, Math.min(w, e.translationX)))
    },
    onDeactivate: (e) => {
      'worklet'
      if (busy.get()) return
      const w = width.get()
      const dir =
        e.translationX < -w * 0.25 || e.velocityX < -FLICK
          ? 1
          : e.translationX > w * 0.25 || e.velocityX > FLICK
            ? -1
            : 0
      if (dir === 0) {
        // Not far or fast enough: settle back.
        offset.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: e.velocityX }))
        return
      }
      busy.set(true)
      offset.set(
        withSpring(
          -dir * w,
          { duration: 300, dampingRatio: 1, velocity: e.velocityX, overshootClamping: true },
          (finished) => {
            'worklet'
            if (finished) scheduleOnRN(finishTurn, dir)
            else busy.set(false)
          }
        )
      )
    },
  })

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -width.get() + offset.get() }],
  }))

  // Depth while turning: the page leaving shrinks and dims, the page arriving grows to full.
  const depth = (position) => {
    'worklet'
    const w = width.get() || 1
    const distance = Math.min(Math.abs(position * w + offset.get()) / w, 1)
    return { opacity: 1 - distance * 0.45, transform: [{ scale: 1 - distance * 0.08 }] }
  }
  const prevStyle = useAnimatedStyle(() => depth(-1))
  const currentStyle = useAnimatedStyle(() => depth(0))
  const nextStyle = useAnimatedStyle(() => depth(1))

  // Recomputed when the language changes (the names come from the current locale).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const weekdays = useMemo(() => weekdayNames(), [lang])
  const monthTitle = capitalize(
    month.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
  )
  const isCurrentMonth = sameMonth(month, today)

  return (
    <View style={styles.calendarCard}>
      <View style={styles.monthRow}>
        <Pressable
          onPress={() => turnPage(-1)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('calendar.previousMonth')}
          style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={18} color={colors.ink} />
        </Pressable>
        <View style={styles.monthTitleWrap}>
          <Pressable
            onPress={onOpenPicker}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('calendar.monthA11y', { month: monthTitle })}
            style={({ pressed }) => [styles.monthTitleButton, pressed && styles.pressed]}
          >
            <Animated.Text
              key={monthTitle}
              entering={titleDirection ? pageEnter(titleDirection) : undefined}
              style={styles.monthTitle}
            >
              {monthTitle}
            </Animated.Text>
            <Ionicons name="chevron-down" size={14} color={colors.stone} />
          </Pressable>
          {!isCurrentMonth && (
            <Pressable onPress={onToday} hitSlop={8} accessibilityRole="button">
              <Text style={styles.todayLink}>{t('calendar.backToToday')}</Text>
            </Pressable>
          )}
        </View>
        <Pressable
          onPress={() => turnPage(1)}
          hitSlop={10}
          accessibilityRole="button"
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
      <GestureDetector gesture={pan}>
        <View
          style={styles.pageClip}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width
            setPageWidth(w)
            width.set(w)
          }}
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
                    trialsByDay={trialsByDay}
                    today={today}
                    selected={selected}
                    onSelect={onSelect}
                    style={delta < 0 ? prevStyle : delta > 0 ? nextStyle : currentStyle}
                    entering={delta === 0 && jump ? pageEnter(jump) : undefined}
                  />
                )
              })}
            </Animated.View>
          )}
        </View>
      </GestureDetector>
    </View>
  )
}

// One page of the pager: a month's 6 weeks of day boxes. Days with money going out are
// tinted gold, darker the more was paid or is due that day (compared with the month's
// busiest day), so expensive days stand out.
function MonthPage({ year, month, width, byDay, trialsByDay, today, selected, onSelect, style, entering }) {
  const styles = useStyles()
  const weeks = useMemo(() => buildWeeks(year, month), [year, month])

  const levels = useMemo(() => {
    const totals = {}
    weeks.flat().forEach((date) => {
      if (!date) return
      const key = dayKey(date)
      totals[key] = (byDay[key] ?? []).reduce((sum, p) => sum + p.amount, 0)
    })
    const max = Math.max(0, ...Object.values(totals))
    const out = {}
    Object.entries(totals).forEach(([key, amount]) => {
      out[key] = amount > 0 && max > 0 ? Math.max(1, Math.ceil((3 * amount) / max)) : 0
    })
    return out
  }, [weeks, byDay])

  return (
    <Animated.View entering={entering} style={[{ width }, style]}>
      {weeks.map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((date, j) => (
            <DayCell
              key={date ? dayKey(date) : `empty-${i}-${j}`}
              date={date}
              payments={date ? byDay[dayKey(date)] ?? [] : []}
              level={date ? levels[dayKey(date)] ?? 0 : 0}
              trialEnds={!!date && !!trialsByDay[dayKey(date)]}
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

const useStyles = makeStyles((c) => ({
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
  monthTitleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
  pressed: {
    opacity: 0.7,
  },
}))
