import { PanResponder, Pressable, Text, View } from 'react-native'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import Ionicons from '@expo/vector-icons/Ionicons'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { locale } from '../../i18n'
import { pageEnter } from '../../constants/motion'
import { buildWeeks, capitalize, dayKey, sameDay, sameMonth, weekdayNames } from '../../utils/calendar'
import DayCell from './DayCell'

const PAGE_MS = 280 // page-turn duration

// The month card: month title with prev/next buttons, weekday names, and a swipeable
// pager of day boxes.
//   month          first day of the visible month
//   byDay          payments grouped by dayKey (see useMonthSummary)
//   onChangeMonth  called with +1 / -1 once a page turn has landed
//   onToday        "Back to today" was tapped
export default function CalendarGrid({ month, selected, today, byDay, onSelect, onChangeMonth, onToday }) {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t, lang } = useT()
  const year = month.getFullYear()
  const monthIndex = month.getMonth()

  // Which way the last month change went (1 = forward, -1 = back): the month name slides
  // that way. null until the first change, so nothing animates when the tab opens.
  const [direction, setDirection] = useState(null)
  // Set only for "Back to today" (which can jump many months): the page slides in instead
  // of being turned.
  const [jump, setJump] = useState(null)

  const changeMonth = (dir) => {
    setDirection(dir)
    setJump(null)
    onChangeMonth(dir)
  }

  const goToday = () => {
    const dir = new Date(today.getFullYear(), today.getMonth(), 1) > month ? 1 : -1
    setDirection(dir)
    setJump(dir)
    onToday()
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

  const weekdays = useMemo(weekdayNames, [lang])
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
                  onSelect={onSelect}
                  style={delta < 0 ? prevStyle : delta > 0 ? nextStyle : currentStyle}
                  entering={delta === 0 && jump ? pageEnter(jump) : undefined}
                />
              )
            })}
          </Animated.View>
        )}
      </View>
    </View>
  )
}

// One page of the pager: a month's 6 weeks of day boxes.
function MonthPage({ year, month, width, byDay, today, selected, onSelect, style, entering }) {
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
