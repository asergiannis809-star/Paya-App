import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { useEffect, useMemo, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import useSubscriptions from '../../../hooks/useSubscriptions'
import useTransactions, { addIncome } from '../../../hooks/useTransactions'
import { spendingBetween } from '../../../utils/spending'
import { formatPeriod, periodContaining, previousPeriod } from '../../../utils/period'
import { useAuth } from '../../../context/AuthContext'
import AmountSheet from '../../../components/AmountSheet'
import { firestoreErrorMessage } from '../../../utils/feedback'
import {
  cycleLabel,
  formatMoney,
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
// How the budget jar's big number is shown: 'percent' or 'amount' (saved on the device).
const JAR_VIEW_KEY = 'paya.jarView'
const JAR_VIEWS = ['percent', 'amount']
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

// Income logged in a period (Home → Edit your money), per currency.
const incomeIn = (txs, { start, end }) =>
  sumByCurrency(txs.filter((tx) => tx.type === 'income' && tx.date >= start && tx.date <= end))

// Everything spent in a period: recorded expenses and subscription payments, plus the
// subscription payments still to come in it ([{ amount, currency, date, ... }]).
const spendingIn = (subs, txs, { start, end }, today) => spendingBetween(subs, txs, start, end, today)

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
  // Paused and cancelled subscriptions are left out of Home (their recorded payments still
  // count in the months they were made).
  const { active: subscriptions, subscriptions: allSubscriptions, loading, error } = useSubscriptions()
  const { transactions, loading: txLoading } = useTransactions()
  const { settings } = useUserSettings()
  const today = startOfDay(new Date())

  // Bell → panel of recent reminders. `seenAt` (saved on the device) is when the panel was
  // last opened; reminders after it count as new and show a dot on the bell.
  const { user } = useAuth()
  const [addMoneyOpen, setAddMoneyOpen] = useState(false)
  const [jarView, setJarView] = useState('percent')
  useEffect(() => {
    AsyncStorage.getItem(JAR_VIEW_KEY)
      .then((v) => JAR_VIEWS.includes(v) && setJarView(v))
      .catch(() => {})
  }, [])
  const changeJarView = (view) => {
    setJarView(view)
    AsyncStorage.setItem(JAR_VIEW_KEY, view).catch(() => {})
  }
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
  // The budget period (a calendar month, or from a chosen day such as payday) and the one
  // before it. "This month" / "last month" below mean these periods.
  const period = periodContaining(today, settings.periodStartDay)
  const customPeriod = (Number(settings.periodStartDay) || 1) !== 1

  // The budget: a fixed amount (Settings → Monthly budget) plus income logged this period,
  // or, based on income (Settings → Budget based on), only the income logged this period.
  const incomeMode = settings.budgetMode === 'income'
  const fixedBudget = settings.monthlyBudget?.amount > 0 ? settings.monthlyBudget : null
  const budget = incomeMode ? { amount: 0, currency: settings.defaultCurrency } : fixedBudget

  const summary = useMemo(() => {
    const spending = spendingIn(subscriptions, transactions, period, today)
    const thisMonth = sumByCurrency(spending)
    const lastMonth = sumByCurrency(
      spendingIn(subscriptions, transactions, previousPeriod(period, settings.periodStartDay), today)
    )

    // Main currency: the budget's. Without a budget, the one used most (subscriptions and
    // this month's spending). Amounts in other currencies are listed underneath.
    const counts = {}
    ;[...subscriptions, ...spending].forEach(
      (s) => (counts[s.currency] = (counts[s.currency] ?? 0) + 1)
    )
    const main =
      budget?.currency ??
      Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] ??
      settings.defaultCurrency
    const others = Object.entries(thisMonth)
      .filter(([code]) => code !== main)
      .map(([code, sum]) => formatMoney(sum, code))

    const diff = (thisMonth[main] ?? 0) - (lastMonth[main] ?? 0)

    // What's been spent so far this month (subscriptions paid + expenses) drives the jar:
    // - With a budget: the jar starts the month full (the budget) and empties as money is
    //   spent; what's left in it is what's left to spend.
    // - Without: it fills up against last month's total; with no last month yet (new user),
    //   against this month's expected total instead.
    const paidSoFar = sumByCurrency(spending.filter((p) => p.date <= today))[main] ?? 0
    const last = lastMonth[main] ?? 0
    // Income logged this period raises this period's budget only (or is the budget).
    const added = budget ? incomeIn(transactions, period)[main] ?? 0 : 0
    const reference = budget ? budget.amount + added : last > 0 ? last : thisMonth[main] ?? 0
    const limited = !!budget || last > 0 // is there a limit the jar can go over?
    const jar = {
      paid: paidSoFar,
      reference,
      hasBudget: !!budget,
      hasLastMonth: last > 0,
      over: limited && paidSoFar > reference ? paidSoFar - reference : 0,
      left: budget ? Math.max(0, reference - paidSoFar) : 0,
      added,
    }
    jar.noIncome = incomeMode && added === 0 // based on income, and none logged yet
    jar.fill = budget
      ? reference > 0
        ? jar.left / reference // share of this period's budget still left
        : 0
      : reference > 0
        ? paidSoFar / reference
        : 0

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
  }, [
    subscriptions,
    transactions,
    budget?.amount,
    budget?.currency,
    incomeMode,
    settings.defaultCurrency,
    settings.periodStartDay,
    today.getDate(),
  ])

  const { main, total, others, diff, upcoming, categories, jar } = summary

  // The savings jar: what was left at the end of each finished period (useSavingsSync).
  const savings = useMemo(() => {
    const list = transactions.filter((tx) => tx.type === 'saving' && tx.currency === main)
    const latest = list.reduce((a, b) => (!a || b.date > a.date ? b : a), null)
    // What the cancelled subscriptions no longer cost each month.
    const cancelled = allSubscriptions.filter((s) => s.status === 'cancelled' && s.currency === main)
    return {
      total: list.reduce((sum, tx) => sum + tx.amount, 0),
      last: latest?.amount ?? 0,
      cancelledCount: cancelled.length,
      cancelledMonthly: cancelled.reduce((sum, s) => sum + s.monthly, 0),
    }
  }, [transactions, allSubscriptions, main])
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
          <View style={styles.topActions}>
          {/* History of everything spent and added */}
          <Pressable
            onPress={() => router.push('/history')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('history.title')}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Ionicons name="time-outline" size={22} color={colors.ink} />
          </Pressable>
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
        </View>
        {/* Today's date as the page title */}
        <Text style={styles.title}>{formatHeaderDate(today)}</Text>

        {/* This month: a jar that fills up against the budget (or last month) */}
        <Animated.View entering={enterUp(0)} style={styles.hero}>
          {loading || txLoading ? (
            <ActivityIndicator color={colors.ink} style={styles.heroLoading} />
          ) : (
            <>
              {/* The jar is the centrepiece of Home, with the percentage underneath */}
              <View style={styles.jarStack}>
                {/* The jar, centred; with a budget, "Add money" sits to its right (an
                    empty spacer of the same width on the left keeps the jar centred). */}
                <View style={styles.jarRow}>
                {jar.hasBudget && <View style={styles.jarSide} />}
                <MoneyJar
                  width={170}
                  fill={jar.fill}
                  overflow={!jar.hasBudget && jar.over > 0} // an emptied budget jar has no rim coins
                  sound={settings.soundsEnabled}
                  accessibilityLabel={t(jar.hasBudget ? 'home.jarBudgetA11y' : 'home.jarA11y', {
                    percent: Math.round(jar.fill * 100),
                    paid: formatMoney(jar.paid, main),
                    left: formatMoney(jar.left, main),
                    reference: formatMoney(jar.reference, main),
                  })}
                />
                {jar.hasBudget && (
                  <View style={styles.jarSide}>
                    <Pressable
                      onPress={() => setAddMoneyOpen(true)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={t('home.editMoney')}
                      style={({ pressed }) => [styles.addMoney, pressed && styles.pressed]}
                    >
                      <Ionicons name="pencil" size={20} color={colors.hero} />
                    </Pressable>
                    <Text style={styles.addMoneyText} numberOfLines={2}>
                      {t('home.editMoney')}
                    </Text>
                  </View>
                )}
                </View>
                <View style={styles.jarText}>
                  {/* With a budget, the big number is the share left (92%) or the amount
                      left (€460.00), as picked in the pill tabs underneath. */}
                  <Text
                    style={[styles.jarPercent, jar.hasBudget && jar.over > 0 && styles.jarPercentOver]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {jar.hasBudget && jarView === 'amount'
                      ? formatMoney(jar.left, main)
                      : `${Math.round(jar.fill * 100)}%`}
                  </Text>
                  <Text style={styles.jarCaption}>
                    {jar.noIncome
                      ? t('home.noIncomeYet')
                      : jar.hasBudget && jarView === 'amount'
                      ? jar.over > 0
                        ? t('home.jarBudgetGone')
                        : t('home.jarLeftOf', { amount: formatMoney(jar.reference, main) })
                      : t(
                          jar.hasBudget
                            ? jar.over > 0
                              ? 'home.jarBudgetGone'
                              : 'home.jarOfBudget'
                            : jar.hasLastMonth
                              ? 'home.jarOfLast'
                              : 'home.jarOfThis'
                        )}
                  </Text>
                  {jar.hasBudget && (
                    <View style={styles.viewTabs} accessibilityRole="tablist">
                      {JAR_VIEWS.map((view) => {
                        const active = view === jarView
                        return (
                          <Pressable
                            key={view}
                            onPress={() => changeJarView(view)}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: active }}
                            style={[styles.viewTab, active && styles.viewTabActive]}
                          >
                            <Text style={[styles.viewTabText, active && styles.viewTabTextActive]}>
                              {t(view === 'amount' ? 'home.viewAmount' : 'home.viewPercent')}
                            </Text>
                          </Pressable>
                        )
                      })}
                    </View>
                  )}
                  {/* No budget yet: a nudge to set one (Settings → Monthly budget). */}
                  {!jar.hasBudget && (
                    <Pressable
                      onPress={() => router.push('/settings')}
                      hitSlop={8}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.budgetLink, pressed && styles.pressed]}
                    >
                      <Ionicons name="wallet-outline" size={14} color={colors.ink} />
                      <Text style={styles.budgetLinkText}>{t('home.setBudget')}</Text>
                    </Pressable>
                  )}
                </View>
              </View>
              {/* ⓘ in the corner: the details open in a bubble */}
              <InfoBubble
                accessibilityLabel={t('home.detailsA11y')}
                style={styles.infoButton}
              >
                <View style={styles.heroBody}>
                  <Text style={styles.heroLabel}>
                    {customPeriod
                      ? t('home.thisPeriod', { range: formatPeriod(period) })
                      : t('home.thisMonth')}
                  </Text>
                  <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit>
                    {formatMoney(jar.paid, main)}
                  </Text>
                  <Text style={styles.heroSub}>
                    {t('home.paidSoFar')}{' '}
                    {t(
                      jar.hasBudget
                        ? 'home.ofBudget'
                        : jar.hasLastMonth
                          ? 'home.ofLastMonth'
                          : 'home.ofThisMonth',
                      { amount: formatMoney(jar.reference, main) }
                    )}
                  </Text>
                  {jar.over > 0 ? (
                    <Text style={styles.heroOver}>
                      {t(jar.hasBudget ? 'home.overBudget' : 'home.overLastMonth', {
                        amount: formatMoney(jar.over, main),
                      })}
                    </Text>
                  ) : (
                    jar.hasBudget && (
                      <Text style={styles.heroLeft}>
                        {t('home.leftInBudget', { amount: formatMoney(jar.left, main) })}
                      </Text>
                    )
                  )}
                  {jar.added > 0 && (
                    <Text style={styles.heroSub}>
                      {t(incomeMode ? 'home.incomeIsBudget' : 'home.addedThisMonth', {
                        amount: formatMoney(jar.added, main),
                      })}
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

        {/* Savings jar: tap for the full list (History → Savings) */}
        {!loading && !txLoading && (
          <Animated.View entering={enterUp(1)}>
            <Pressable
              onPress={() => router.push({ pathname: '/history', params: { filter: 'savings' } })}
              accessibilityRole="button"
              style={({ pressed }) => [styles.savingsCard, pressed && styles.pressed]}
            >
              <View style={styles.savingsIcon}>
                <Ionicons name="sparkles" size={20} color={colors.hero} />
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.savingsTitle}>{t('savings.title')}</Text>
                <Text style={styles.savingsSub} numberOfLines={2}>
                  {savings.last > 0
                    ? t('savings.lastPeriod', { amount: formatMoney(savings.last, main) })
                    : t('savings.hint')}
                </Text>
                {savings.cancelledCount > 0 && (
                  <Text style={styles.savingsSub} numberOfLines={2}>
                    {t('savings.cancelled', {
                      count: savings.cancelledCount,
                      amount: formatMoney(savings.cancelledMonthly, main),
                    })}
                  </Text>
                )}
              </View>
              <Text style={styles.savingsAmount}>{formatMoney(savings.total, main)}</Text>
            </Pressable>
          </Animated.View>
        )}

        {/* Upcoming */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionTitle}>{t('home.upcoming')}</Text>
          <Pressable
            onPress={() => router.push({ pathname: '/history', params: { filter: 'subscriptions' } })}
            hitSlop={8}
          >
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

      {/* Add money: extra money for this month's budget, saved as income for today. */}
      <AmountSheet
        visible={addMoneyOpen}
        title={t('home.addIncome')}
        text={t(incomeMode ? 'home.addIncomeTextIncome' : 'home.addMoneyText')}
        currency={main}
        saveLabel={t('home.addMoneySave')}
        onSave={(amount) =>
          addIncome(user.uid, { amount, currency: main, date: new Date() }).catch((err) => {
            console.warn('Failed to add money', err?.code, err?.message)
            throw new Error(firestoreErrorMessage(err, 'save'))
          })
        }
        onClose={() => setAddMoneyOpen(false)}
      />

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
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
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
  jarRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  // Same width on both sides of the jar, so it stays centred.
  jarSide: {
    width: 56,
    alignItems: 'center',
    marginHorizontal: 4,
  },
  // "Edit your money": a gold circle with a pencil, label underneath
  addMoney: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addMoneyText: {
    color: c.ink,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 6,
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
  jarPercentOver: {
    color: c.error,
  },
  jarCaption: {
    color: c.stone,
    fontSize: 14,
    marginTop: 2,
  },
  // Percentage / Amount pill tabs under the jar's number
  viewTabs: {
    flexDirection: 'row',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 999,
    padding: 3,
    marginTop: 12,
  },
  viewTab: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 999,
  },
  viewTabActive: {
    backgroundColor: c.ink,
  },
  viewTabText: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '600',
  },
  viewTabTextActive: {
    color: c.ivory,
    fontWeight: '700',
  },
  // "Set a monthly budget" under the jar, until one is set
  budgetLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.accent,
    backgroundColor: c.accentSoft,
  },
  budgetLinkText: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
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
  heroLeft: {
    color: c.ink,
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

  // Savings jar card
  savingsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.accentSoft,
    borderWidth: 1,
    borderColor: c.accent,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginTop: 16,
  },
  savingsIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  savingsTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  savingsSub: {
    color: c.stone,
    fontSize: 12,
    marginTop: 2,
  },
  savingsAmount: {
    color: c.ink,
    fontSize: 20,
    fontWeight: '800',
    marginLeft: 10,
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
