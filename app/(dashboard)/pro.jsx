import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import Logo from '../../components/Logo'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { formatMoney } from '../../utils/subscriptions'
import {
  FREE_MESSAGES_PER_MONTH,
  PLAN_ORDER,
  PLANS,
  PRO_CURRENCY,
  PRO_MESSAGES_PER_DAY,
  perMonth,
  yearlySavingPercent,
} from '../../utils/pro'

// What Pro adds beyond the table (the table already shows the messages and changes).
const BENEFITS = [{ key: 'extras', icon: 'sparkles-outline' }]

// Paya Pro: what it adds, Free vs Pro, and the two plans (yearly picked to start with).
// Continue opens the checkout (pro-checkout).
export default function ProScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const [planId, setPlanId] = useState('yearly')

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/home'))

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
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Hero */}
        <View style={styles.hero}>
          {/* The logo with a small PRO tag on its top-right corner */}
          <View style={styles.logoWrap}>
            <Logo size={64} />
            <View style={styles.proBadge}>
              <Text style={styles.proBadgeText}>PRO</Text>
            </View>
          </View>
          <Text style={styles.title}>{t('pro.title')}</Text>
          <Text style={styles.subtitle}>{t('pro.subtitle')}</Text>
        </View>

        {/* Free vs Pro (the Pro column picked out in gold) */}
        <View style={styles.compare}>
          <View style={styles.proColumn} />
          <View style={styles.compareRow}>
            <Text style={[styles.compareCell, styles.compareLabel]} />
            <Text style={[styles.compareCell, styles.compareHead]}>{t('pro.free')}</Text>
            <View style={styles.compareCell}>
              <View style={styles.proHeadPill}>
                <Text style={styles.proHeadText}>Pro</Text>
              </View>
            </View>
          </View>
          <View style={[styles.compareRow, styles.compareDivider]}>
            <Text style={[styles.compareCell, styles.compareLabel]}>{t('pro.compareApp')}</Text>
            <Mark included />
            <Mark included pro />
          </View>
          {/* Changes by asking (add a subscription, add money, change the budget): Pro only */}
          <View style={[styles.compareRow, styles.compareDivider]}>
            <Text style={[styles.compareCell, styles.compareLabel]}>{t('pro.compareChanges')}</Text>
            <Mark />
            <Mark included pro />
          </View>
          <View style={[styles.compareRow, styles.compareDivider]}>
            <Text style={[styles.compareCell, styles.compareLabel]}>{t('pro.compareAsk')}</Text>
            <Text style={[styles.compareCell, styles.compareFree]}>
              {t('pro.perMonthCount', { count: FREE_MESSAGES_PER_MONTH })}
            </Text>
            <Text style={[styles.compareCell, styles.compareStrong]}>
              {t('pro.perDayCount', { count: PRO_MESSAGES_PER_DAY })}
            </Text>
          </View>
        </View>

        {/* What Pro adds */}
        <View style={styles.benefits}>
          {BENEFITS.map((b) => (
            <View key={b.key} style={styles.benefit}>
              <View style={styles.benefitIcon}>
                <Ionicons name={b.icon} size={18} color={colors.hero} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.benefitTitle}>
                  {t(`pro.benefits.${b.key}.title`, { count: PRO_MESSAGES_PER_DAY })}
                </Text>
                <Text style={styles.benefitText}>{t(`pro.benefits.${b.key}.text`)}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Plans */}
        <View style={styles.plans} accessibilityRole="radiogroup">
          {PLAN_ORDER.map((id) => {
            const plan = PLANS[id]
            const selected = id === planId
            return (
              <Pressable
                key={id}
                onPress={() => setPlanId(id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={({ pressed }) => [
                  styles.plan,
                  selected && styles.planSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.radio, selected && styles.radioSelected]}>
                  {selected && <View style={styles.radioDot} />}
                </View>
                <View style={styles.flex}>
                  <View style={styles.planNameRow}>
                    <Text style={styles.planName}>{t(`pro.plans.${id}`)}</Text>
                    {id === 'yearly' && (
                      <View style={styles.saveBadge}>
                        <Text style={styles.saveText}>
                          {t('pro.save', { percent: yearlySavingPercent() })}
                        </Text>
                      </View>
                    )}
                  </View>
                  {id === 'yearly' && (
                    <Text style={styles.planNote}>
                      {t('pro.perMonthPrice', { amount: formatMoney(perMonth(plan), PRO_CURRENCY) })}
                    </Text>
                  )}
                </View>
                <Text style={styles.planPrice}>
                  {formatMoney(plan.price, PRO_CURRENCY)}
                  <Text style={styles.planPer}>{t(`pro.per.${id}`)}</Text>
                </Text>
              </Pressable>
            )
          })}
        </View>
      </ScrollView>

      {/* Continue to the checkout */}
      <View style={styles.footer}>
        <Pressable
          onPress={() => router.push({ pathname: '/pro-checkout', params: { plan: planId } })}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
        >
          <Text style={styles.ctaText}>{t('pro.continue')}</Text>
        </Pressable>
        <Text style={styles.fine}>{t('pro.cancelAnytime')}</Text>
      </View>
    </SafeAreaView>
  )
}

// ✓ or ✕ in the table: the Pro column's ticks in gold circles, Free's plain.
function Mark({ included = false, pro = false }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  return (
    <View
      style={styles.compareCell}
      accessible
      accessibilityLabel={t(included ? 'pro.included' : 'pro.notIncluded')}
    >
      {pro ? (
        <View style={styles.proTick}>
          <Ionicons name="checkmark" size={14} color={colors.hero} />
        </View>
      ) : (
        <Ionicons name={included ? 'checkmark' : 'close'} size={18} color={included ? colors.ink : colors.stone} />
      )}
    </View>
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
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
  content: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },

  // Hero
  hero: {
    alignItems: 'center',
    paddingTop: 8,
  },
  logoWrap: {
    paddingHorizontal: 4,
  },
  proBadge: {
    position: 'absolute',
    top: -4,
    right: -22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: c.accent,
    borderWidth: 2,
    borderColor: c.ivory, // a thin gap between the tag and the logo
  },
  proBadgeText: {
    color: c.hero,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: c.ink,
    fontSize: 28,
    fontWeight: '800',
    marginTop: 10,
    textAlign: 'center',
  },
  subtitle: {
    color: c.stone,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 320,
  },

  // Benefits
  benefits: {
    gap: 14,
    marginTop: 16,
  },
  benefit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  benefitIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  benefitText: {
    color: c.stone,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },

  // Free vs Pro
  compare: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginTop: 24,
    overflow: 'hidden',
  },
  // A soft gold band behind the Pro column: inset from the card's edges, with its own
  // rounded corners, so it sits inside the card instead of being cut off by it
  proColumn: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    right: 10,
    width: 92,
    borderRadius: 12,
    backgroundColor: c.accentSoft,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  compareDivider: {
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  compareCell: {
    width: 84,
    alignItems: 'center',
    color: c.ink,
    fontSize: 13,
    textAlign: 'center',
  },
  compareLabel: {
    flex: 1,
    width: undefined,
    textAlign: 'left',
    fontWeight: '600',
    paddingRight: 8,
  },
  compareHead: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '700',
  },
  compareFree: {
    color: c.stone,
  },
  compareStrong: {
    fontWeight: '800',
  },
  proHeadPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: c.accent,
  },
  proHeadText: {
    color: c.hero,
    fontSize: 13,
    fontWeight: '800',
  },
  proTick: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Plans
  plans: {
    gap: 10,
    marginTop: 24,
  },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.card,
    borderWidth: 1.5,
    borderColor: c.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  planSelected: {
    borderColor: c.ink,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    borderColor: c.ink,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: c.ink,
  },
  planNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  planName: {
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  saveBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: c.accentSoft,
  },
  saveText: {
    color: c.ink,
    fontSize: 11,
    fontWeight: '700',
  },
  planNote: {
    color: c.stone,
    fontSize: 13,
    marginTop: 2,
  },
  planPrice: {
    color: c.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  planPer: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '500',
  },

  // Footer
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
  fine: {
    color: c.stone,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
}))
