import { Pressable, Text, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { categoryLabel, expenseCategoryLabel } from '../../i18n'
import { cycleLabel, formatMoney } from '../../utils/subscriptions'
import SubscriptionAvatar from '../SubscriptionAvatar'
import ExpenseIcon from '../ExpenseIcon'

// An entry on the selected day: a subscription payment (tapping it opens the subscription)
// or a one-off expense.
export default function PaymentRow({ payment, isPast }) {
  if (payment.kind === 'expense') return <ExpenseRow tx={payment.tx} />
  return <SubscriptionRow payment={payment} isPast={isPast} />
}

// A subscription's free trial ends on the selected day: its logo with an hourglass badge, and
// what it costs from then on. Tapping it opens the subscription (to cancel or change it).
export function TrialRow({ sub }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  return (
    <Pressable
      onPress={() => router.push(`/edit-subscription/${sub.id}`)}
      accessibilityRole="button"
      accessibilityHint={t('common.openSubscription')}
      style={({ pressed }) => [styles.card, styles.trialCard, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <SubscriptionAvatar sub={sub} size={40} radius={20} />
        <View style={styles.trialBadge}>
          <Ionicons name="hourglass" size={10} color={colors.hero} />
        </View>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>{sub.name}</Text>
        <Text style={styles.cardSubtitle} numberOfLines={1}>{t('calendar.trialEnds')}</Text>
      </View>
      <View style={styles.cardPrice}>
        <Text style={styles.priceText}>{formatMoney(sub.price, sub.currency)}</Text>
        <Text style={styles.priceSub}>{t('calendar.trialThen')}</Text>
      </View>
    </Pressable>
  )
}

// A one-off expense: the category's icon, the note (or the category) as the title.
// Tapping it opens Edit expense.
function ExpenseRow({ tx }) {
  const styles = useStyles()
  const { t } = useT()
  const category = expenseCategoryLabel(tx.category)
  return (
    <Pressable
      onPress={() => router.push(`/edit-expense/${tx.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <ExpenseIcon category={tx.category} size={40} />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>{tx.note || category}</Text>
        <Text style={styles.cardSubtitle} numberOfLines={1}>
          {t('addSheet.expense')}{tx.note ? ` • ${category}` : ''}
        </Text>
      </View>
      <View style={styles.cardPrice}>
        <Text style={styles.priceText}>{formatMoney(tx.amount, tx.currency)}</Text>
        <Text style={styles.priceSub}>{t('calendar.spent')}</Text>
      </View>
    </Pressable>
  )
}

// A subscription payment: recorded (it happened, at the price it had then) or still due.
// Tapping it opens the subscription, unless it has since been deleted.
function SubscriptionRow({ payment, isPast }) {
  const styles = useStyles()
  const { sub } = payment
  const { t } = useT()
  const recorded = !payment.projected
  return (
    <Pressable
      onPress={sub.deleted ? undefined : () => router.push(`/edit-subscription/${sub.id}`)}
      disabled={sub.deleted}
      accessibilityRole="button"
      accessibilityHint={sub.deleted ? undefined : t('common.openSubscription')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <SubscriptionAvatar sub={sub} size={40} radius={20} />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>{sub.name}</Text>
        <Text style={styles.cardSubtitle} numberOfLines={1}>
          {sub.deleted ? t('history.deletedSub') : cycleLabel(sub.cycle, sub.customDays)} •{' '}
          {categoryLabel(sub.category)}
        </Text>
      </View>
      <View style={styles.cardPrice}>
        <Text style={styles.priceText}>{formatMoney(payment.amount, payment.currency)}</Text>
        <Text style={styles.priceSub}>
          {recorded || isPast ? t('calendar.paid') : t('calendar.due')}
        </Text>
      </View>
    </Pressable>
  )
}

const useStyles = makeStyles((c) => ({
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
  // Free trial ending: gold outline, and an hourglass badge on the logo.
  trialCard: {
    borderColor: c.accent,
    backgroundColor: c.accentSoft,
  },
  trialBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: c.accent,
    borderWidth: 2,
    borderColor: c.card,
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
  },
  priceSub: {
    color: c.stone,
    fontSize: 11,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.7,
  },
}))
