import { useState } from 'react'
import { Platform, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import Animated, { FadeIn } from 'react-native-reanimated'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { formatDate, formatMoney } from '../../utils/subscriptions'
import { PLANS, PRO_CURRENCY, renewalDate } from '../../utils/pro'

// Where the payment would go through: the phone's store, or a card on the web.
const PAY_WITH = Platform.select({ ios: 'appStore', android: 'googlePlay', default: 'card' })
const PAY_ICON = Platform.select({ ios: 'logo-apple', android: 'logo-google-playstore', default: 'card-outline' })

// Checkout for Paya Pro: the plan, what's paid today, when it renews, and how it's paid.
// Payments aren't connected yet: Subscribe shows a "coming soon" note and charges nothing.
export default function ProCheckoutScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const { plan: planParam } = useLocalSearchParams()
  const plan = PLANS[planParam] ?? PLANS.yearly
  const [comingSoon, setComingSoon] = useState(false)

  const price = formatMoney(plan.price, PRO_CURRENCY)
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/pro'))

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.headerRow}>
        <Pressable
          onPress={goBack}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('common.goBack')}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <View style={styles.backArrow} />
        </Pressable>
        <Text style={styles.title}>{t('pro.checkout.title')}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* The plan */}
        <View style={styles.card}>
          <View style={styles.planRow}>
            <View style={styles.planIcon}>
              <Ionicons name="sparkles" size={18} color={colors.hero} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.planName}>{t('pro.checkout.planName', { plan: t(`pro.plans.${plan.id}`) })}</Text>
              <Text style={styles.muted}>{t(`pro.checkout.billed.${plan.id}`)}</Text>
            </View>
            <Pressable onPress={goBack} hitSlop={8} accessibilityRole="button">
              {({ pressed }) => (
                <Text style={[styles.change, pressed && styles.pressed]}>{t('pro.checkout.change')}</Text>
              )}
            </Pressable>
          </View>

          <View style={styles.divider} />
          <View style={styles.line}>
            <Text style={styles.lineLabel}>{t('pro.checkout.today')}</Text>
            <Text style={styles.lineValue}>{price}</Text>
          </View>
          <View style={styles.line}>
            <Text style={styles.lineLabel}>{t('pro.checkout.renews')}</Text>
            <Text style={styles.lineValue}>{formatDate(renewalDate(plan))}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.line}>
            <Text style={styles.totalLabel}>{t('pro.checkout.total')}</Text>
            <Text style={styles.totalValue}>{price}</Text>
          </View>
          <Text style={styles.vat}>{t('pro.checkout.vat')}</Text>
        </View>

        {/* How it's paid */}
        <Text style={styles.sectionLabel}>{t('pro.checkout.payWith')}</Text>
        <View style={[styles.card, styles.payRow]}>
          <Ionicons name={PAY_ICON} size={22} color={colors.ink} />
          <Text style={styles.payText}>{t(`pro.checkout.method.${PAY_WITH}`)}</Text>
        </View>

        <Text style={styles.terms}>{t('pro.checkout.terms', { price, period: t(`pro.per.${plan.id}`) })}</Text>

        {/* Payments aren't connected yet: said plainly, nothing charged */}
        {comingSoon && (
          <Animated.View entering={FadeIn.duration(200)} style={styles.soon} accessibilityLiveRegion="polite">
            <Ionicons name="time-outline" size={20} color={colors.ink} />
            <View style={styles.flex}>
              <Text style={styles.soonTitle}>{t('pro.checkout.soonTitle')}</Text>
              <Text style={styles.soonText}>{t('pro.checkout.soonText')}</Text>
            </View>
          </Animated.View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={() => (comingSoon ? goBack() : setComingSoon(true))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
        >
          <Text style={styles.ctaText}>
            {comingSoon ? t('pro.checkout.back') : t('pro.checkout.subscribe', { price })}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  )
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.ivory,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  back: {
    width: 28,
    height: 32,
    justifyContent: 'center',
  },
  backArrow: {
    width: 12,
    height: 12,
    borderLeftWidth: 2.5,
    borderBottomWidth: 2.5,
    borderColor: c.ink,
    transform: [{ rotate: '45deg' }],
    marginLeft: 4,
  },
  title: {
    color: c.ink,
    fontSize: 26,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    padding: 16,
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  planIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planName: {
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  muted: {
    color: c.stone,
    fontSize: 13,
    marginTop: 2,
  },
  change: {
    color: c.ink,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  divider: {
    height: 1,
    backgroundColor: c.border,
    marginVertical: 12,
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  lineLabel: {
    color: c.stone,
    fontSize: 14,
  },
  lineValue: {
    color: c.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  totalLabel: {
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  totalValue: {
    color: c.ink,
    fontSize: 18,
    fontWeight: '800',
  },
  vat: {
    color: c.stone,
    fontSize: 12,
    marginTop: 2,
  },
  sectionLabel: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 24,
    marginBottom: 8,
  },
  payRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  payText: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '600',
  },
  terms: {
    color: c.stone,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 16,
  },
  soon: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: c.accentSoft,
    borderRadius: 14,
    padding: 14,
    marginTop: 16,
  },
  soonTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  soonText: {
    color: c.ink,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderTopColor: c.border,
    backgroundColor: c.ivory,
  },
  cta: {
    height: 54,
    borderRadius: 27,
    backgroundColor: c.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    color: c.ivory,
    fontSize: 16,
    fontWeight: '700',
  },
}))
