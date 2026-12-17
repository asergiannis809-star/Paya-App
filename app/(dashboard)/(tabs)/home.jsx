import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { useEffect, useMemo, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { router, useIsFocused } from 'expo-router'
import useSubscriptions from '../../../hooks/useSubscriptions'
import useTransactions, { addIncome, clearSpending } from '../../../hooks/useTransactions'
import { spendingBetween } from '../../../utils/spending'
import { formatPeriod, periodContaining, previousPeriod } from '../../../utils/period'
import { useAuth } from '../../../context/AuthContext'
import AmountSheet from '../../../components/AmountSheet'
import BudgetSheet from '../../../components/BudgetSheet'
import { confirmAsync, firestoreErrorMessage, showMessage } from '../../../utils/feedback'
import { OptionSheet } from '../../../components/FormControls'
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
import PaymentDecisions from '../../../components/PaymentDecisions'
import { decisionsSince, pendingDecisions } from '../../../utils/decisions'
import NotificationsPanel from '../../../components/NotificationsPanel'
import InfoBubble from '../../../components/InfoBubble'
import useUserSettings from '../../../hooks/useUserSettings'
import { pastReminders } from '../../../utils/reminders/plan'
import Animated from 'react-native-reanimated'
import { enterFade, enterUp, listLayout } from '../../../constants/motion'
import { useT } from '../../../context/LanguageContext'
import { categoryLabel, t } from '../../../i18n'

const UPCOMING_COUNT = 3
const SEEN_KEY = 'paya.notificationsSeenAt'
// Which the jar shows big, with a budget: 'percent' (58%) or 'amount' (€460). Saved on the device.
const JAR_FIRST_KEY = 'paya.jarFirst'
const DAY_MS = 24 * 60 * 60 * 1000

// Muted colours for the "Where it goes" bar, in order of spend.
const CATEGORY_COLORS = ['#D9534F', '#5E8B6A', '#C9A23A', '#B8A6E0', '#6FA8C7', '#C98A5E', '#8C8780']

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
  const isFocused = useIsFocused() // the jar plays changes (coins lost or added) only on screen
  const styles = useStyles()
  const tabSpace = useTabBarSpace() // room for the floating tab bar
  const { t } = useT()
  // Paused and cancelled subscriptions are left out of Home (their recorded payments still
  // count in the months they were made).
  const { active: subscriptions, loading, error } = useSubscriptions()
  const { transactions, loading: txLoading } = useTransactions()
  const { settings, updateSettings } = useUserSettings()
  const today = startOfDay(new Date())

  // Bell → panel of recent reminders. `seenAt` (saved on the device) is when the panel was
  // last opened; reminders after it count as new and show a dot on the bell.
  const { user } = useAuth()
  const [addMoneyOpen, setAddMoneyOpen] = useState(false)
  const [budgetOpen, setBudgetOpen] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [jarFirst, setJarFirst] = useState('percent')
  useEffect(() => {
    AsyncStorage.getItem(JAR_FIRST_KEY)
      .then((v) => (v === 'amount' || v === 'percent') && setJarFirst(v))
      .catch(() => {})
  }, [])
  const swapJarFirst = () => {
    const next = jarFirst === 'percent' ? 'amount' : 'percent'
    setJarFirst(next)
    AsyncStorage.setItem(JAR_FIRST_KEY, next).catch(() => {})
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

    // Already spoken for: subscriptions still due after today this period. With a budget,
    // that part of what's left isn't really free; the jar shows it as darker coins at the
    // bottom, and "free to spend" is what's left after them.
    const dueLater = spending.filter(
      (p) => p.kind === 'subscription' && p.date > today && p.currency === main
    )
    jar.due = budget ? dueLater.reduce((sum, p) => sum + p.amount, 0) : 0
    jar.dueCount = budget ? dueLater.length : 0
    jar.free = Math.max(0, jar.left - jar.due)
    jar.reserved = budget && reference > 0 ? Math.min(jar.left, jar.due) / reference : 0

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
  // The free / set-aside split, when subscriptions are still due and the budget isn't gone.
  // Clear all: refill the jar by clearing spending (this period, or all time), after a
  // confirmation. Expenses are deleted; subscription payments are marked as not having
  // happened; income, subscriptions and the savings jar stay.
  const clearAll = async (scope) => {
    const ok = await confirmAsync(
      t(scope === 'all' ? 'home.clearAllTitleAll' : 'home.clearAllTitlePeriod'),
      t(scope === 'all' ? 'home.clearAllMessageAll' : 'home.clearAllMessagePeriod'),
      t('home.clearAllConfirm')
    )
    if (!ok) return
    setClearing(true)
    try {
      await clearSpending(user.uid, transactions, scope === 'all' ? null : period.start)
    } catch (err) {
      console.warn('Failed to clear spending', err?.code, err?.message)
      showMessage(t('home.clearAllFailed'), firestoreErrorMessage(err, 'delete'))
    } finally {
      setClearing(false)
    }
  }

  // Payments waiting for a decision (Paid / Keep / Later / Cancel), and how many were decided
  // this period (the progress line).
  const toDecide = useMemo(
    () => pendingDecisions(subscriptions, transactions),
    [subscriptions, transactions]
  )
  const decidedThisPeriod = decisionsSince(transactions, period.start)

  const amountFirst = jar.hasBudget && jarFirst === 'amount'

  const showReserved = jar.hasBudget && !jar.noIncome && jar.due > 0 && jar.over === 0

  // The savings jar: what was left at the end of each finished period (useSavingsSync).
  const savingsTotal = useMemo(
    () =>
      transactions
        .filter((tx) => tx.type === 'saving' && tx.currency === main)
        .reduce((sum, tx) => sum + tx.amount, 0),
    [transactions, main]
  )
  const diffText =
    Math.abs(diff) < 0.005
      ? t('home.sameAsLast')
      : t(diff < 0 ? 'home.lessThanLast' : 'home.moreThanLast', {
          amount: formatMoney(Math.abs(diff), main),
        })

  const topLabel = t(!loading && !txLoading && !jar.hasBudget ? 'home.yourMonth' : 'home.yourBudget')

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabSpace }]}>
        <View style={styles.topRow}>
          {/* Leads into the jar below: "Your budget…" (or "This month…" with no budget).
              Big, beside the icons, wrapping onto a second line to fill the space above the jar. */}
          <Text style={styles.topLabel}>
            {topLabel}
          </Text>
          <View style={styles.topActions}>
          {/* Savings jar: what was left at the end of each period (its own screen) */}
          <Pressable
            onPress={() => router.push('/savings')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={`${t('savings.title')}: ${formatMoney(savingsTotal, main)}`}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <MaterialCommunityIcons name="piggy-bank-outline" size={24} color={colors.ink} />
          </Pressable>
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
        {/* This month: a jar that fills up against the budget (or last month) */}
        <Animated.View entering={enterUp(0)} style={styles.hero}>
          {loading || txLoading ? (
            <ActivityIndicator color={colors.ink} style={styles.heroLoading} />
          ) : (
            <>
              {/* The jar is the centrepiece of Home, with the percentage underneath */}
              <View style={styles.jarStack}>
                <MoneyJar
                  width={170}
                  fill={jar.fill}
                  reserved={jar.reserved}
                  active={isFocused} // changes play when Home is back on screen
                  overflow={!jar.hasBudget && jar.over > 0} // an emptied budget jar has no rim coins
                  sound={settings.soundsEnabled}
                  accessibilityLabel={t(jar.hasBudget ? 'home.jarBudgetA11y' : 'home.jarA11y', {
                    percent: Math.round(jar.fill * 100),
                    paid: formatMoney(jar.paid, main),
                    left: formatMoney(jar.left, main),
                    reference: formatMoney(jar.reference, main),
                  }) +
                    (showReserved
                      ? `. ${t('home.freeToSpend', { amount: formatMoney(jar.free, main) })}, ${t('home.setAside', { count: jar.dueCount, amount: formatMoney(jar.due, main) })}`
                      : '')}
                />
                <View style={styles.jarText}>
                  {/* The big number is the share (with a budget: of it left). With a budget,
                      the ⇄ button beside it switches to the amount left. */}
                  <View style={styles.jarNumberRow}>
                    {jar.hasBudget && <View style={styles.swapSpacer} />}
                    <Text
                      style={[
                        styles.jarPercent,
                        jar.hasBudget && styles.jarNumberFixed,
                        jar.hasBudget && jar.over > 0 && styles.jarPercentOver,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {amountFirst ? formatMoney(jar.left, main) : `${Math.round(jar.fill * 100)}%`}
                    </Text>
                    {jar.hasBudget && (
                      <Pressable
                        onPress={swapJarFirst}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={t(amountFirst ? 'home.showPercentFirst' : 'home.showAmountFirst')}
                        style={({ pressed }) => [styles.swapButton, pressed && styles.pressed]}
                      >
                        <MaterialCommunityIcons name="swap-horizontal-bold" size={24} color={colors.ink} />
                      </Pressable>
                    )}
                  </View>
                  {/* Only when the jar is empty because no income is in yet: how to fill it.
                      The exact amounts (left of, over by) are in the ⓘ bubble. */}
                  {jar.noIncome && <Text style={styles.jarCaption}>{t('home.noIncomeYet')}</Text>}
                  {/* Budget actions: one dark capsule under the numbers, with Add money as a
                      gold pill inset on the left and Edit budget beside it. Clear all lives in
                      the Edit budget sheet. */}
                  {jar.hasBudget && (
                    <View style={styles.jarActions}>
                      <Pressable
                        onPress={() => setAddMoneyOpen(true)}
                        hitSlop={{ top: 6, bottom: 6, left: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel={t('home.addMoney')}
                        style={({ pressed }) => [styles.actionPill, styles.actionPillMain, pressed && styles.pressed]}
                      >
                        <Ionicons name="add" size={18} color={colors.hero} />
                        <Text style={[styles.actionText, styles.actionTextMain]}>{t('home.addMoney')}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setBudgetOpen(true)}
                        disabled={clearing}
                        hitSlop={{ top: 6, bottom: 6, right: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel={t('home.editBudgetA11y')}
                        style={({ pressed }) => [styles.actionPill, (pressed || clearing) && styles.pressed]}
                      >
                        {clearing ? (
                          <ActivityIndicator size="small" color={colors.heroText} />
                        ) : (
                          <Ionicons name="pencil" size={14} color={colors.heroText} />
                        )}
                        <Text style={styles.actionText}>{t('home.editBudget')}</Text>
                      </Pressable>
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
                  {/* Free to spend (gold) and set aside for subscriptions still due (bronze):
                      also the key to the jar's two coin colours. */}
                  {showReserved && (
                    <View style={styles.reservedList}>
                      <View style={styles.reservedItem}>
                        <View style={[styles.reservedDot, { backgroundColor: colors.coinFace }]} />
                        <Text style={[styles.freeText, jar.free === 0 && styles.freeTextNone]}>
                          {t('home.freeToSpend', { amount: formatMoney(jar.free, main) })}
                        </Text>
                      </View>
                      <View style={styles.reservedItem}>
                        <View style={[styles.reservedDot, { backgroundColor: colors.reservedFace }]} />
                        <Text style={styles.reservedText}>
                          {t('home.setAside', { count: jar.dueCount, amount: formatMoney(jar.due, main) })}
                        </Text>
                      </View>
                    </View>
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

        {/* Payments to decide on: the core loop (Paid / Keep / Later / Cancel) */}
        {/* (Shows nothing when there's nothing to decide and no decision moment showing.) */}
        {!loading && !txLoading && (
          <PaymentDecisions
            uid={user.uid}
            pending={toDecide}
            sound={settings.soundsEnabled}
            header={(
              <View style={styles.sectionRow}>
                <Text style={styles.sectionTitle}>{t('decide.title')}</Text>
                {decidedThisPeriod > 0 && (
                  <Text style={styles.decidedCount}>
                    {t('decide.progress', { count: decidedThisPeriod })}
                  </Text>
                )}
              </View>
            )}
          />
        )}

        {/* Everything below the payment cards glides up or down when a card comes or goes,
            instead of jumping. */}
        <Animated.View layout={listLayout}>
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
        {/* Where it goes: a summary to glance at, what the money went on */}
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

        {/* Ask Paya, the AI assistant: always last, always there */}
        {!loading && !txLoading && (
          <Animated.View entering={enterUp(1)}>
            <Pressable
              onPress={() => router.push('/ask-paya')}
              accessibilityRole="button"
              accessibilityLabel={t('assistant.open')}
              style={({ pressed }) => [styles.assistantCard, pressed && styles.pressed]}
            >
              <View style={styles.assistantIcon}>
                <Ionicons name="sparkles" size={20} color={colors.hero} />
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.assistantTitle}>{t('assistant.title')}</Text>
                <Text style={styles.assistantSub} numberOfLines={2}>
                  {t('assistant.cardHint')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.accent} />
            </Pressable>
          </Animated.View>
        )}
        </Animated.View>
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

      {/* Clear all: which spending to clear (then a confirmation) */}
      <OptionSheet
        visible={clearOpen}
        title={t('home.clearAllChoose')}
        options={[
          {
            value: 'period',
            label: t('home.clearAllPeriod', { range: formatPeriod(period) }),
          },
          { value: 'all', label: t('home.clearAllEverything') },
        ]}
        value={null}
        // After the sheet has closed, so the confirmation isn't shown over it.
        onChange={(scope) => setTimeout(() => clearAll(scope), 350)}
        onClose={() => setClearOpen(false)}
      />

      {/* Edit budget: the monthly budget, same sheet as Settings → Monthly budget. With
          "budget based on income", setting an amount switches to a fixed budget (the sheet
          says so); removing it leaves the mode alone. */}
      <BudgetSheet
        visible={budgetOpen}
        budget={fixedBudget}
        currency={settings.defaultCurrency}
        text={incomeMode ? t('home.editBudgetIncomeText') : undefined}
        // Clear all: rare and destructive, so it lives here and not on Home.
        // Opens after the sheet has closed.
        linkLabel={t('home.clearAll')}
        onLink={() => setTimeout(() => setClearOpen(true), 350)}
        onSave={(monthlyBudget) =>
          updateSettings(
            monthlyBudget && incomeMode ? { monthlyBudget, budgetMode: 'fixed' } : { monthlyBudget }
          ).catch((err) => {
            console.warn('Failed to save budget', err?.code, err?.message)
            throw new Error(firestoreErrorMessage(err, 'save'))
          })
        }
        onClose={() => setBudgetOpen(false)}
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
    height: 40, // one heading line tall, so the icons sit level with it
    gap: 18,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start', // the icons stay level with the first line of the heading
  },
  // "YOUR BUDGET…", top left
  topLabel: {
    flexShrink: 1,
    color: c.ink,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    marginRight: 16,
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
  // Hero card
  // The jar: big and centred, sitting on the page (no card around it).
  hero: {
    alignItems: 'center',
    paddingTop: 28,
    paddingBottom: 12,
    marginTop: 28, // breathing room between the heading and the jar
  },
  infoButton: {
    position: 'absolute',
    top: 8,
    right: 0,
  },
  jarStack: {
    alignItems: 'center',
  },
  // Add money · Edit budget: one dark capsule (like the Ask Paya card) under the numbers
  jarActions: {
    flexDirection: 'row',
    alignSelf: 'center',
    padding: 4,
    borderRadius: 26,
    backgroundColor: c.hero,
    borderWidth: 1,
    borderColor: c.heroBorder,
    marginTop: 16,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 42,
    paddingHorizontal: 18,
    borderRadius: 21,
  },
  // Add money, the everyday one: a gold pill inset in the capsule
  actionPillMain: {
    backgroundColor: c.accent,
    paddingLeft: 14,
  },
  actionText: {
    color: c.heroText,
    fontSize: 14,
    fontWeight: '700',
  },
  actionTextMain: {
    color: c.hero,
  },
  decidedCount: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '600',
  },
  jarText: {
    alignItems: 'center',
    marginTop: 16,
    userSelect: 'none', // web: quick taps on ⇄ don't select the text around it
  },
  jarPercent: {
    color: c.ink,
    fontSize: 44,
    lineHeight: 52,
    fontWeight: '800',
  },
  // With ⇄: a fixed-width box, so switching 90% ↔ €43.00 moves neither the number's
  // centre nor the button. (A very long amount shrinks to fit on phones.)
  jarNumberFixed: {
    width: 210,
    textAlign: 'center',
  },
  jarPercentOver: {
    color: c.error,
  },
  // The big number with ⇄ beside it (and an equal spacer on the other side, so the number
  // stays centred)
  jarNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  swapSpacer: {
    width: 32,
  },
  // Just the icon, no circle behind it
  swapButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    outlineStyle: 'none', // web: no focus box after a tap
  },
  jarCaption: {
    color: c.stone,
    fontSize: 14,
    marginTop: 2,
  },
  // Free to spend · set aside for subscriptions (in the ⓘ bubble)
  reservedList: {
    gap: 4,
    marginTop: 8,
  },
  reservedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reservedDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  freeText: {
    flexShrink: 1,
    color: c.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  freeTextNone: {
    color: c.error,
  },
  reservedText: {
    flexShrink: 1,
    color: c.stone,
    fontSize: 13,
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

  // Ask Paya card
  // Ask Paya: a dark feature card (like Your account), so it stands apart from the gold jar
  // above it; the gold is kept for the icon and the arrow.
  assistantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.hero,
    borderWidth: 1,
    borderColor: c.heroBorder,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginTop: 28,
  },
  assistantIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  assistantTitle: {
    color: c.heroText,
    fontSize: 15,
    fontWeight: '700',
  },
  assistantSub: {
    color: c.heroMuted,
    fontSize: 12,
    marginTop: 2,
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
