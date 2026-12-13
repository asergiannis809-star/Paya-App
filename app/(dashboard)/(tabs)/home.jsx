import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { useEffect, useMemo, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import useSubscriptions from '../../../hooks/useSubscriptions'
import {
  cycleLabel,
  formatMoney,
  paymentsBetween,
  startOfDay,
  sumByCurrency,
} from '../../../utils/subscriptions'
import { makeStyles, useTheme } from '../../../context/ThemeContext'
import { useTabBarSpace } from '../../../constants/layout'
import SubscriptionAvatar from '../../../components/SubscriptionAvatar'
import MoneyJar from '../../../components/MoneyJar'
import NotificationsPanel from '../../../components/NotificationsPanel'
import InfoBubble from '../../../components/InfoBubble'
import useUserSettings from '../../../hooks/useUserSettings'
import { pastReminders } from '../../../utils/reminders/plan'
import Animated from 'react-native-reanimated'
import { enterFade, enterUp } from '../../../constants/motion'
import { useT } from '../../../context/LanguageContext'
import { categoryLabel, locale, t, upper } from '../../../i18n'

const UPCOMING_COUNT = 3
const SEEN_KEY = 'paya.notificationsSeenAt'
const DAY_MS = 24 * 60 * 60 * 1000

// Muted colours for the "Where it goes" bar, in order of spend.
const CATEGORY_COLORS = ['#D9534F', '#5E8B6A', '#C9A23A', '#B8A6E0', '#6FA8C7', '#C98A5E', '#8C8780']

// "Tuesday, 17 November" / "Τρίτη, 17 Νοεμβρίου"
const formatHeaderDate = (d) =>
  `${d.toLocaleDateString(locale(), { weekday: 'long' })}, ${d.toLocaleDateString(locale(), {
    day: 'numeric',
    month: 'long',
  })}`

const relativeDay = (date, today) => {
  const days = Math.round((startOfDay(date) - today) / DAY_MS)
  if (days <= 0) return t('home.today')
  if (days === 1) return t('home.tomorrow')
  return t('home.inDays', { count: days })
}

// Every payment that falls in a month: [{ amount, currency, date }].
const monthPayments = (subs, year, month) =>
  subs.flatMap((s) =>
    paymentsBetween(
      s.firstDate,
      s.cycle,
      s.customDays,
      new Date(year, month, 1),
      new Date(year, month + 1, 0)
    ).map((date) => ({ amount: s.price, currency: s.currency, date }))
  )

// Sum of the payments that actually fall in a month, per currency.
const monthTotals = (subs, year, month) => sumByCurrency(monthPayments(subs, year, month))

const UpcomingRow = ({ sub, today }) => {
  const styles = useStyles()
  const { t } = useT()
  return (
    <Pressable
      onPress={() => router.push(`/edit-subscription/${sub.id}`)}
      accessibilityRole="button"
      accessibilityHint={t('common.openSubscription')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <SubscriptionAvatar sub={sub} size={40} radius={12} />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>{sub.name}</Text>
        <Text style={styles.cardSubtitle}>{relativeDay(sub.nextDate, today)}</Text>
      </View>
      <View style={styles.cardPrice}>
        <Text style={styles.priceText}>{formatMoney(sub.price, sub.currency)}</Text>
        <Text style={styles.priceSub}>{cycleLabel(sub.cycle, sub.customDays)}</Text>
      </View>
    </Pressable>
  )
}

export default function Home() {
  const { colors } = useTheme()
  const styles = useStyles()
  const tabSpace = useTabBarSpace() // room for the floating tab bar
  const { t } = useT()
  const { subscriptions, loading, error } = useSubscriptions()
  const { settings } = useUserSettings()
  const today = startOfDay(new Date())

  // Bell → panel of recent reminders. `seenAt` (saved on the device) is when the panel was
  // last opened; reminders after it count as new and show a dot on the bell.
  const [panelOpen, setPanelOpen] = useState(false)
  const [seenAt, setSeenAt] = useState(null)
  useEffect(() => {
    AsyncStorage.getItem(SEEN_KEY)
      .then((v) => setSeenAt(v ? Number(v) : 0))
      .catch(() => setSeenAt(0))
  }, [])
  const recentReminders = useMemo(
    () => (settings.remindersEnabled ? pastReminders(subscriptions) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed per day
    [subscriptions, settings.remindersEnabled, today.getDate()]
  )
  const hasNew = seenAt !== null && recentReminders.some((r) => r.at.getTime() > seenAt)
  const closePanel = () => {
    setPanelOpen(false)
    const now = Date.now()
    setSeenAt(now)
    AsyncStorage.setItem(SEEN_KEY, String(now)).catch(() => {})
  }
  const year = today.getFullYear()
  const month = today.getMonth()

  const summary = useMemo(() => {
    const thisMonth = monthTotals(subscriptions, year, month)
    const lastMonth = monthTotals(subscriptions, year, month - 1)

    // Main currency = the one with the most subscriptions; others are listed underneath.
    const counts = {}
    subscriptions.forEach((s) => (counts[s.currency] = (counts[s.currency] ?? 0) + 1))
    const main = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] ?? 'EUR'
    const others = Object.entries(thisMonth)
      .filter(([code]) => code !== main)
      .map(([code, sum]) => formatMoney(sum, code))

    const diff = (thisMonth[main] ?? 0) - (lastMonth[main] ?? 0)

    // The jar: holds last month's total and fills with what's been paid so far this month.
    // With no last month yet (new user), it holds this month's expected total instead.
    const paidSoFar =
      sumByCurrency(monthPayments(subscriptions, year, month).filter((p) => p.date <= today))[
        main
      ] ?? 0
    const last = lastMonth[main] ?? 0
    const reference = last > 0 ? last : thisMonth[main] ?? 0
    const jar = {
      paid: paidSoFar,
      reference,
      hasLastMonth: last > 0,
      fill: reference > 0 ? paidSoFar / reference : 0,
      over: last > 0 && paidSoFar > last ? paidSoFar - last : 0,
    }

    const upcoming = subscriptions
      .filter((s) => s.nextDate)
      .sort((a, b) => a.nextDate - b.nextDate)
      .slice(0, UPCOMING_COUNT)

    // Share of monthly spend per category (main currency only, so amounts are comparable).
    const byCategory = {}
    subscriptions
      .filter((s) => s.currency === main)
      .forEach((s) => (byCategory[s.category] = (byCategory[s.category] ?? 0) + s.monthly))
    const categoryTotal = Object.values(byCategory).reduce((a, b) => a + b, 0)
    const categories = Object.entries(byCategory)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], i) => ({
        name,
        share: value / categoryTotal,
        color: CATEGORY_COLORS[Math.min(i, CATEGORY_COLORS.length - 1)],
      }))

    return { main, total: thisMonth[main] ?? 0, others, diff, upcoming, categories, jar }
    // `today` only changes with the date, so the day is enough to recompute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscriptions, year, month, today.getDate()])

  const { main, total, others, diff, upcoming, categories, jar } = summary
  const diffText =
    Math.abs(diff) < 0.005
      ? t('home.sameAsLast')
      : t(diff < 0 ? 'home.lessThanLast' : 'home.moreThanLast', {
          amount: formatMoney(Math.abs(diff), main),
        })

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabSpace }]}>
        <View style={styles.topRow}>
          <Text style={styles.dateLabel}>{upper(t('home.todayIs'))}</Text>
          <Pressable
            onPress={() => setPanelOpen(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('notifications.openPanel')}
            accessibilityHint={hasNew ? t('notifications.newDot') : undefined}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Ionicons name="notifications-outline" size={22} color={colors.ink} />
            {hasNew && <View style={styles.bellDot} />}
          </Pressable>
        </View>
        {/* Today's date as the page title */}
        <Text style={styles.title}>{formatHeaderDate(today)}</Text>

        {/* This month: a jar that fills up compared with last month */}
        <Animated.View entering={enterUp(0)} style={styles.hero}>
          {loading ? (
            <ActivityIndicator color={colors.ink} style={styles.heroLoading} />
          ) : (
            <>
              {/* The jar is the centrepiece of Home, with the percentage underneath */}
              <View style={styles.jarStack}>
                <MoneyJar
                  width={170}
                  fill={jar.fill}
                  overflow={jar.over > 0}
                  sound={settings.soundsEnabled}
                  accessibilityLabel={t('home.jarA11y', {
                    percent: Math.round(jar.fill * 100),
                    paid: formatMoney(jar.paid, main),
                    reference: formatMoney(jar.reference, main),
                  })}
                />
                <View style={styles.jarText}>
                  <Text style={styles.jarPercent}>{Math.round(jar.fill * 100)}%</Text>
                  <Text style={styles.jarCaption}>
                    {t(jar.hasLastMonth ? 'home.jarOfLast' : 'home.jarOfThis')}
                  </Text>
                </View>
              </View>
              {/* ⓘ in the corner: the details open in a bubble */}
              <InfoBubble
                accessibilityLabel={t('home.detailsA11y')}
                style={styles.infoButton}
              >
                <View style={styles.heroBody}>
                  <Text style={styles.heroLabel}>{t('home.thisMonth')}</Text>
                  <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
                    {formatMoney(jar.paid, main)}
                  </Text>
                  <Text style={styles.heroSub}>
                    {t('home.paidSoFar')}{' '}
                    {t(jar.hasLastMonth ? 'home.ofLastMonth' : 'home.ofThisMonth', {
                      amount: formatMoney(jar.reference, main),
                    })}
                  </Text>
                  {jar.over > 0 && (
                    <Text style={styles.heroOver}>
                      {t('home.overLastMonth', { amount: formatMoney(jar.over, main) })}
                    </Text>
                  )}
                  {/* Only meaningful once there's a last month to compare with. */}
                  {jar.hasLastMonth && (
                    <View style={styles.pill}>
                      <Ionicons
                        name={diff < 0 ? 'trending-down' : 'trending-up'}
                        size={12}
                        color={colors.accent}
                      />
                      <Text style={styles.pillText} numberOfLines={2}>{diffText}</Text>
                    </View>
                  )}
                  <Text style={styles.heroFooter}>
                    {t('home.dueThisMonth', { amount: formatMoney(total, main) })}
                    {others.length > 0 ? ` + ${others.join(' + ')}` : ''}
                    {' · '}
                    {t('home.activeSubs', { count: subscriptions.length })}
                  </Text>
                </View>
              </InfoBubble>
            </>
          )}
        </Animated.View>

        {/* Upcoming */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>{t('home.upcoming')}</Text>
          <Pressable onPress={() => router.push('/subscriptions')} hitSlop={8}>
            {({ pressed }) => (
              <Text style={[styles.viewAll, pressed && styles.pressed]}>{t('home.viewAll')}</Text>
            )}
          </Pressable>
        </View>
        {loading ? null : error ? (
          <Text style={styles.empty}>{error}</Text>
        ) : upcoming.length === 0 ? (
          <Text style={styles.empty}>{t('home.empty')}</Text>
        ) : (
          <View style={styles.list}>
            {upcoming.map((s, i) => (
              <Animated.View key={s.id} entering={enterUp(i + 1)}>
                <UpcomingRow sub={s} today={today} />
              </Animated.View>
            ))}
          </View>
        )}

        {/* Where it goes */}
        {categories.length > 0 && (
          <Animated.View entering={enterFade(300)}>
            <Text style={[styles.sectionTitle, styles.whereTitle]}>{t('home.whereItGoes')}</Text>
            <View style={styles.bar}>
              {categories.map((c) => (
                <View
                  key={c.name}
                  style={[styles.barSegment, { flex: c.share, backgroundColor: c.color }]}
                />
              ))}
            </View>
            <View style={styles.legend}>
              {categories.map((c) => (
                <View key={c.name} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: c.color }]} />
                  <Text style={styles.legendText}>
                    {categoryLabel(c.name)} {Math.round(c.share * 100)}%
                  </Text>
                </View>
              ))}
            </View>
          </Animated.View>
        )}
      </ScrollView>

      <NotificationsPanel
        visible={panelOpen}
        onClose={closePanel}
        items={recentReminders}
        seenAt={seenAt}
        remindersEnabled={settings.remindersEnabled}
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  // Unread dot on the bell
  bellDot: {
    position: 'absolute',
    top: 0,
    right: 1,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: c.accent,
    borderWidth: 1.5,
    borderColor: c.ivory,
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

  // Hero card
  // The jar: big and centred, sitting on the page (no card around it).
  hero: {
    alignItems: 'center',
    paddingTop: 28,
    paddingBottom: 12,
    marginTop: 8,
  },
  infoButton: {
    position: 'absolute',
    top: 8,
    right: 0,
  },
  jarStack: {
    alignItems: 'center',
  },
  jarText: {
    alignItems: 'center',
    marginTop: 16,
  },
  jarPercent: {
    color: c.ink,
    fontSize: 44,
    fontWeight: '800',
  },
  jarCaption: {
    color: c.stone,
    fontSize: 14,
    marginTop: 2,
  },
  heroLoading: {
    marginVertical: 80,
  },
  // Details inside the ⓘ bubble
  heroBody: {
    alignItems: 'flex-start',
  },
  heroLabel: {
    color: c.stone,
    fontSize: 13,
  },
  heroAmount: {
    color: c.ink,
    fontSize: 28,
    fontWeight: '700',
    marginTop: 2,
  },
  heroSub: {
    color: c.stone,
    fontSize: 13,
    marginTop: 2,
  },
  heroOver: {
    color: c.error,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderWidth: 1,
    borderColor: c.accent,
    backgroundColor: c.accentSoft,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginTop: 12,
    maxWidth: '100%',
  },
  pillText: {
    color: c.ink,
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  heroFooter: {
    color: c.stone,
    fontSize: 12,
    marginTop: 12,
  },

  // Sections
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 12,
  },
  sectionTitle: {
    color: c.ink,
    fontSize: 20,
    fontWeight: '700',
  },
  viewAll: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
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
    marginTop: 8,
  },

  // Where it goes
  whereTitle: {
    marginTop: 28,
    marginBottom: 12,
  },
  bar: {
    flexDirection: 'row',
    gap: 4,
    height: 8,
  },
  barSegment: {
    borderRadius: 4,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 6,
    marginTop: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    color: c.stone,
    fontSize: 12,
  },

  pressed: {
    opacity: 0.7,
  },
}))
