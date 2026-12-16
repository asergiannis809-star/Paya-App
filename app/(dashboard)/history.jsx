import { ActivityIndicator, Alert, Platform, Pressable, SectionList, Text, TextInput, View } from 'react-native'
import { useMemo, useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import { deleteDoc, doc } from 'firebase/firestore'
import { router, useLocalSearchParams } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import { db } from '../../firebase/config'
import { useAuth } from '../../context/AuthContext'
import { useT } from '../../context/LanguageContext'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import useSubscriptions from '../../hooks/useSubscriptions'
import useTransactions, {
  deleteTransaction,
  setPaymentStatus,
  updateTransactionAmount,
} from '../../hooks/useTransactions'
import { subscriptionOf } from '../../utils/spending'
import { periodContaining } from '../../utils/period'
import useUserSettings from '../../hooks/useUserSettings'
import SubscriptionAvatar from '../../components/SubscriptionAvatar'
import ExpenseIcon from '../../components/ExpenseIcon'
import AmountSheet from '../../components/AmountSheet'
import { confirmAsync, firestoreErrorMessage, showMessage } from '../../utils/feedback'
import { capitalize } from '../../utils/calendar'
import {
  cycleLabel,
  cycleSuffix,
  formatMoney,
  formatShortDate,
  formatTotals,
  startOfDay,
} from '../../utils/subscriptions'
import { categoryLabel, expenseCategoryLabel, locale, upper } from '../../i18n'

// History of everything: expenses, subscription payments (as recorded when they went out,
// at the price they had then) and money added to the budget, newest first, by month. The Subscriptions filter shows the subscriptions
// themselves instead (to edit or delete them), as the old "All subscriptions" list did.
// Open with ?filter=subscriptions (Home → Upcoming → View all) to start on that filter.
const FILTERS = ['all', 'expenses', 'subscriptions', 'income', 'savings']
const STATUS_ORDER = { active: 0, paused: 1, cancelled: 2 }

// Counts as spending: expenses and subscription payments that went out.
const isSpending = (e) => (e.kind === 'expense' || e.kind === 'subscription') && !e.skipped

// ---------- Rows ----------

const HistoryRow = ({ entry, onPress }) => {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const date = formatShortDate(entry.date)

  let icon, title, subtitle
  if (entry.kind === 'expense') {
    const category = expenseCategoryLabel(entry.tx.category)
    icon = <ExpenseIcon category={entry.tx.category} size={40} />
    title = entry.tx.note || category
    subtitle = `${date} • ${category}`
  } else if (entry.kind === 'income') {
    icon = (
      <View style={styles.incomeIcon}>
        <Ionicons name="wallet-outline" size={20} color={colors.accent} />
      </View>
    )
    title = t('history.addedMoney')
    subtitle = entry.tx.note ? `${date} • ${entry.tx.note}` : date
  } else if (entry.kind === 'saving') {
    icon = (
      <View style={styles.incomeIcon}>
        <Ionicons name="sparkles" size={18} color={colors.accent} />
      </View>
    )
    title = t('savings.entry')
    subtitle = `${date} • ${t('savings.leftOver')}`
  } else {
    icon = <SubscriptionAvatar sub={entry.sub} size={40} radius={20} />
    title = entry.sub.name
    subtitle = `${date} • ${t(entry.skipped ? 'history.paymentSkipped' : 'history.subscriptionPayment')}`
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>{icon}</View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.cardSubtitle} numberOfLines={1}>{subtitle}</Text>
      </View>
      <Text
        style={[
          styles.priceText,
          (entry.kind === 'income' || entry.kind === 'saving') && styles.priceIncome,
          entry.skipped && styles.priceSkipped,
        ]}
      >
        {entry.kind === 'income' || entry.kind === 'saving' ? '+' : ''}
        {formatMoney(entry.amount, entry.currency)}
      </Text>
    </Pressable>
  )
}

const SubscriptionCard = ({ item, onPress, onLongPress }) => {
  const styles = useStyles()
  const { t } = useT()
  const stopped = item.status !== 'active'
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityHint={t('subscriptions.cardHint')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {/* Paused and cancelled ones are faded, with their status instead of the next date */}
      <View style={[styles.avatar, stopped && styles.stopped]}>
        <SubscriptionAvatar sub={item} size={40} radius={20} />
      </View>
      <View style={[styles.cardBody, stopped && styles.stopped]}>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.cardSubtitle}>
          {cycleLabel(item.cycle, item.customDays)} •{' '}
          {stopped ? t(`form.status.${item.status}Label`) : formatShortDate(item.nextDate)}
        </Text>
      </View>
      <View style={styles.cardPrice}>
        <Text style={styles.priceText}>{formatMoney(item.price, item.currency)}</Text>
        <Text style={styles.priceSub}>{cycleSuffix(item.cycle, item.customDays)}</Text>
      </View>
    </Pressable>
  )
}

// ---------- Screen ----------

export default function History() {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t, lang } = useT()
  const { user } = useAuth()
  const params = useLocalSearchParams()
  const { subscriptions, active, loading: subsLoading, error: subsError } = useSubscriptions()
  const { transactions, loading: txLoading, error: txError } = useTransactions()
  const { settings } = useUserSettings()
  const loading = subsLoading || txLoading
  const loadError = subsError || txError

  const [filter, setFilter] = useState(FILTERS.includes(params.filter) ? params.filter : 'all')
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState('date') // Subscriptions filter: 'date' | 'price'
  // Added money or a subscription payment being edited in the sheet.
  const [editing, setEditing] = useState(null)

  const today = startOfDay(new Date())
  const q = query.trim().toLowerCase()

  // Every recorded entry: expenses, money added, and subscription payments.
  const entries = useMemo(() => {
    const subsById = new Map(subscriptions.map((sub) => [sub.id, sub]))
    const list = []
    transactions.forEach((tx) => {
      if (!tx.date) return
      list.push({
        key: `tx-${tx.id}`,
        kind: tx.type, // 'expense' | 'income' | 'subscription'
        date: tx.date,
        amount: tx.amount,
        currency: tx.currency,
        createdAt: tx.createdAt,
        // A subscription payment the user said didn't go out: shown, but counts for nothing.
        skipped: tx.type === 'subscription' && tx.status === 'skipped',
        tx,
        sub: tx.type === 'subscription' ? subscriptionOf(tx, subsById) : undefined,
      })
    })
    // Newest first; on the same day, the most recently added first.
    return list.sort(
      (a, b) => b.date - a.date || (b.createdAt ?? 0) - (a.createdAt ?? 0)
    )
  }, [transactions, subscriptions])

  // Text the search looks in, per entry.
  const searchText = (e) =>
    (e.kind === 'subscription'
      ? `${e.sub.name} ${categoryLabel(e.sub.category)}`
      : e.kind === 'income'
        ? `${t('history.addedMoney')} ${e.tx.note}`
        : e.kind === 'saving'
          ? `${t('savings.entry')} ${t('savings.title')}`
          : `${e.tx.note} ${expenseCategoryLabel(e.tx.category)}`
    ).toLowerCase()

  // Dated entries for the current filter, grouped by month (newest month first).
  const sections = useMemo(() => {
    if (filter === 'subscriptions') return []
    const kinds = { all: null, expenses: 'expense', income: 'income', savings: 'saving' }
    const wanted = kinds[filter]
    const byMonth = new Map()
    entries
      .filter((e) => !wanted || e.kind === wanted)
      .filter((e) => !q || searchText(e).includes(q))
      .forEach((e) => {
        const key = `${e.date.getFullYear()}-${e.date.getMonth()}`
        if (!byMonth.has(key)) {
          byMonth.set(key, {
            key,
            title: capitalize(
              e.date.toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
            ),
            data: [],
          })
        }
        byMonth.get(key).data.push(e)
      })
    return [...byMonth.values()].map((s) => ({
      ...s,
      spent: s.data.filter((e) => isSpending(e)),
      added: s.data.filter((e) => e.kind === 'income'),
    }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, filter, q, lang])

  // Subscriptions filter: the subscriptions themselves.
  const visibleSubs = useMemo(() => {
    if (filter !== 'subscriptions') return []
    return subscriptions
      .filter((s) => !q || `${s.name} ${categoryLabel(s.category)}`.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          // Active first, then paused, then cancelled.
          STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
          (sortBy === 'price'
            ? b.monthly - a.monthly
            : (a.nextDate ?? Infinity) - (b.nextDate ?? Infinity))
      )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscriptions, filter, q, sortBy, lang])

  // The subscriptions in two groups: services picked from Paya's Popular list (Netflix,
  // Spotify…) and ones the user typed in by hand. Each group shows the monthly cost of its
  // active subscriptions.
  const subSections = [
    { key: 'popular', data: visibleSubs.filter((s) => s.presetId) },
    { key: 'own', data: visibleSubs.filter((s) => !s.presetId) },
  ]
    .filter((g) => g.data.length > 0)
    .map((g) => ({
      ...g,
      active: g.data
        .filter((s) => s.status === 'active')
        .map((s) => ({ amount: s.monthly, currency: s.currency })),
    }))

  // This month, for the line under the title: spent so far, and money added.
  // This budget period (a calendar month unless Settings → Period starts on says otherwise).
  const period = periodContaining(today, settings.periodStartDay)
  const thisMonth = entries.filter((e) => e.date >= period.start && e.date <= period.end)
  const toTotals = (list) => list.map((e) => ({ amount: e.amount, currency: e.currency }))
  const summary =
    filter === 'subscriptions'
      ? t('subscriptions.summary', {
          count: active.length,
          total: formatTotals(active.map((s) => ({ amount: s.monthly, currency: s.currency }))),
        })
      : t('history.summary', {
          spent: formatTotals(toTotals(thisMonth.filter((e) => isSpending(e)))),
        })

  // ----- Actions -----

  const openEntry = (e) => {
    if (e.kind === 'expense') router.push(`/edit-expense/${e.tx.id}`)
    else setEditing(e) // income, a saving, or a subscription payment
  }

  const deleteSubscription = async (item) => {
    const ok = await confirmAsync(
      t('subscriptions.deleteTitle'),
      t('subscriptions.deleteMessage', { name: item.name })
    )
    if (!ok) return
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'subscriptions', item.id))
    } catch (err) {
      console.warn('Failed to delete subscription', err?.code, err?.message)
      showMessage(t('subscriptions.deleteFailed'), firestoreErrorMessage(err, 'delete'))
    }
  }

  // Long-press menu on a subscription: Edit / Delete
  const showSubscriptionActions = (item) => {
    if (Platform.OS === 'web') return deleteSubscription(item) // no action sheet on web
    Alert.alert(item.name, undefined, [
      { text: t('common.edit'), onPress: () => router.push(`/edit-subscription/${item.id}`) },
      { text: t('common.delete'), style: 'destructive', onPress: () => deleteSubscription(item) },
      { text: t('common.cancel'), style: 'cancel' },
    ])
  }

  // The sheet: change the amount (what was actually charged, or added), or
  // - added money: remove it;
  // - a subscription payment: say it didn't go out (or, if so marked, that it did).
  const saveAmount = (amount) =>
    updateTransactionAmount(user.uid, editing.tx.id, amount).catch((err) => {
      throw new Error(firestoreErrorMessage(err, 'save'))
    })

  const removeOrSkip = async () => {
    if (editing.kind === 'subscription') {
      return setPaymentStatus(user.uid, editing.tx.id, editing.skipped ? 'paid' : 'skipped').catch(
        (err) => {
          throw new Error(firestoreErrorMessage(err, 'save'))
        }
      )
    }
    const saving = editing.kind === 'saving'
    const ok = await confirmAsync(
      t(saving ? 'savings.removeTitle' : 'history.removeAddedTitle'),
      t(saving ? 'savings.removeMessage' : 'history.removeAddedMessage')
    )
    if (!ok) return false // keep the sheet open
    return deleteTransaction(user.uid, editing.tx.id).catch((err) => {
      throw new Error(firestoreErrorMessage(err, 'delete'))
    })
  }

  const sheetText = () => {
    if (!editing) return ''
    const date = formatShortDate(editing.date)
    if (editing.kind !== 'subscription') return date
    return `${date} • ${t(editing.skipped ? 'history.paymentSkipped' : 'history.paymentHint')}`
  }

  // ----- Render -----

  const header = (
    <View style={styles.header}>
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
        <Text style={styles.title}>{t('history.title')}</Text>
      </View>
      <Text style={styles.subtitle}>{summary}</Text>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color={colors.stone} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('history.search')}
          placeholderTextColor={colors.stone}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>

      <View style={styles.chips}>
        {FILTERS.map((f) => {
          const active = f === filter
          return (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {t(`history.filters.${f}`)}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {filter === 'subscriptions' && (
        <View style={styles.sectionRow}>
          <Text style={styles.sectionLabel}>{t('history.sortBy')}</Text>
          <Pressable
            onPress={() => setSortBy((s) => (s === 'date' ? 'price' : 'date'))}
            hitSlop={8}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Text style={styles.sortText}>
              ⇅ <Text style={sortBy === 'date' && styles.sortActive}>{t('subscriptions.date')}</Text>
              {' / '}
              <Text style={sortBy === 'price' && styles.sortActive}>{t('subscriptions.price')}</Text>
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  )

  const empty = loading ? (
    <ActivityIndicator style={styles.empty} color={colors.ink} />
  ) : (
    <Text style={styles.empty}>
      {loadError || (q ? t('history.emptySearch') : t(`history.empty.${filter}`))}
    </Text>
  )

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {filter === 'subscriptions' ? (
        <SectionList
          sections={subSections}
          keyExtractor={(item) => item.id}
          renderSectionHeader={({ section }) => (
            <View style={styles.monthRow}>
              <Text style={styles.sectionLabel}>
                {upper(t(`history.subGroups.${section.key}`))} · {section.data.length}
              </Text>
              {section.active.length > 0 && (
                <Text style={styles.monthTotal}>
                  {t('history.perMonth', { amount: formatTotals(section.active) })}
                </Text>
              )}
            </View>
          )}
          stickySectionHeadersEnabled={false}
          renderItem={({ item }) => (
            <SubscriptionCard
              item={item}
              onPress={() => router.push(`/edit-subscription/${item.id}`)}
              onLongPress={() => showSubscriptionActions(item)}
            />
          )}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ItemSeparatorComponent={() => <View style={styles.gap} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(e) => e.key}
          renderItem={({ item }) => <HistoryRow entry={item} onPress={() => openEntry(item)} />}
          renderSectionHeader={({ section }) => (
            <View style={styles.monthRow}>
              <Text style={styles.sectionLabel}>{upper(section.title)}</Text>
              <Text style={styles.monthTotal}>
                {section.spent.length > 0 && formatTotals(toTotals(section.spent))}
                {section.spent.length > 0 && section.added.length > 0 && ' · '}
                {section.added.length > 0 && `+${formatTotals(toTotals(section.added))}`}
              </Text>
            </View>
          )}
          stickySectionHeadersEnabled={false}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ItemSeparatorComponent={() => <View style={styles.gap} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          extraData={lang}
        />
      )}

      {/* Added money or a subscription payment: change the amount, remove / skip it */}
      <AmountSheet
        visible={!!editing}
        title={
          editing?.kind === 'subscription'
            ? editing.sub.name
            : editing?.kind === 'saving'
              ? t('savings.entry')
              : t('history.addedMoney')
        }
        text={sheetText()}
        currency={editing?.currency ?? 'EUR'}
        initialAmount={editing?.amount ?? null}
        saveLabel={t('form.editSubmit')}
        onSave={saveAmount}
        removeLabel={
          editing?.kind === 'subscription'
            ? t(editing.skipped ? 'history.markPaid' : 'history.markSkipped')
            : editing?.kind === 'saving'
              ? t('savings.remove')
              : t('history.removeAdded')
        }
        onRemove={removeOrSkip}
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
  header: {
    paddingTop: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: c.ink,
    fontWeight: '700',
    fontSize: 32,
  },
  subtitle: {
    color: c.stone,
    fontSize: 14,
    marginTop: 4,
  },

  // Search
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 14,
    height: 48,
    marginTop: 20,
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: c.ink,
    paddingVertical: 0,
    outlineStyle: 'none', // web: no focus box
  },

  // Filter chips
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
    marginBottom: 4,
  },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  chipActive: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
  chipText: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '500',
  },
  chipTextActive: {
    color: c.ivory,
    fontWeight: '700',
  },

  // Section headers
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 10,
  },
  monthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 22,
    marginBottom: 10,
  },
  sectionLabel: {
    color: c.stone,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  monthTotal: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  sortText: {
    color: c.stone,
    fontSize: 13,
  },
  sortActive: {
    color: c.ink,
    fontWeight: '700',
  },

  // List
  list: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  gap: {
    height: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  avatar: {
    marginRight: 14,
  },
  incomeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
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
    marginLeft: 8,
  },
  priceIncome: {
    color: c.accent,
  },
  // A payment that didn't go out: struck through, it counts for nothing
  priceSkipped: {
    color: c.stone,
    textDecorationLine: 'line-through',
  },
  stopped: {
    opacity: 0.5,
  },
  priceSub: {
    color: c.stone,
    fontSize: 11,
    marginTop: 2,
  },
  empty: {
    color: c.stone,
    textAlign: 'center',
    marginTop: 32,
  },
  pressed: {
    opacity: 0.7,
  },
}))
