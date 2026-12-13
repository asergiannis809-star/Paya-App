import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { makeStyles } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { categoryLabel } from '../../i18n'
import { cycleLabel, formatMoney } from '../../utils/subscriptions'
import SubscriptionAvatar from '../SubscriptionAvatar'

// A payment on the selected day; tapping it opens the subscription.
export default function PaymentRow({ payment, isPast }) {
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
