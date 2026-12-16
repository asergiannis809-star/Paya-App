import { useMemo } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import { sendPasswordResetEmail } from 'firebase/auth'
import { auth } from '../../firebase/config'
import { useAuth } from '../../context/AuthContext'
import { useT } from '../../context/LanguageContext'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import useSubscriptions from '../../hooks/useSubscriptions'
import useTransactions from '../../hooks/useTransactions'
import useUserSettings from '../../hooks/useUserSettings'
import { confirmAsync, showMessage } from '../../utils/feedback'
import { formatDate, formatMoney } from '../../utils/subscriptions'

// Your account (Settings → Your account): the account's details and a few numbers, plus
// "Change password" (sends a reset link, after asking).
export default function Account() {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t } = useT()
  const { user } = useAuth()
  const { active } = useSubscriptions()
  const { transactions } = useTransactions()
  const { settings } = useUserSettings()

  const created = user?.metadata?.creationTime ? new Date(user.metadata.creationTime) : null
  const lastSignIn = user?.metadata?.lastSignInTime ? new Date(user.metadata.lastSignInTime) : null

  const stats = useMemo(() => {
    const currency = settings.monthlyBudget?.currency ?? settings.defaultCurrency
    return {
      expenses: transactions.filter((tx) => tx.type === 'expense').length,
      saved: transactions
        .filter((tx) => tx.type === 'saving' && tx.currency === currency)
        .reduce((sum, tx) => sum + tx.amount, 0),
      currency,
    }
  }, [transactions, settings.monthlyBudget?.currency, settings.defaultCurrency])

  const changePassword = async () => {
    const ok = await confirmAsync(
      t('settings.resetTitle'),
      t('settings.resetMessage', { email: user?.email }),
      t('settings.sendLink'),
      false
    )
    if (!ok) return
    try {
      await sendPasswordResetEmail(auth, user.email)
      showMessage(t('settings.resetSentTitle'), t('settings.resetSentMessage', { email: user.email }))
    } catch (err) {
      console.warn('Password reset failed', err?.code, err?.message)
      showMessage(t('settings.resetFailedTitle'), t('settings.resetFailedMessage'))
    }
  }

  const details = [
    { icon: 'mail-outline', label: t('account.email'), value: user?.email },
    { icon: 'key-outline', label: t('account.signInMethod'), value: t('account.emailPassword') },
    { icon: 'calendar-outline', label: t('account.memberSince'), value: created ? formatDate(created) : '—' },
    { icon: 'time-outline', label: t('account.lastSignIn'), value: lastSignIn ? formatDate(lastSignIn) : '—' },
  ]

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t('common.goBack')}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
          <Text style={styles.title}>{t('settings.yourAccount')}</Text>
        </View>

        {/* Who */}
        <View style={styles.hero}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(user?.email ?? '?').charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.heroEmail} numberOfLines={1}>{user?.email}</Text>
            {created && (
              <Text style={styles.heroSub}>
                {t('account.memberSince')} {formatDate(created)}
              </Text>
            )}
          </View>
        </View>

        {/* Details */}
        <Text style={styles.sectionLabel}>{t('account.details')}</Text>
        <View style={styles.card}>
          {details.map((d, i) => (
            <View key={d.label} style={[styles.row, i < details.length - 1 && styles.rowDivider]}>
              <Ionicons name={d.icon} size={20} color={colors.ink} style={styles.rowIcon} />
              <Text style={styles.rowLabel}>{d.label}</Text>
              <Text style={styles.rowValue} numberOfLines={1}>{d.value}</Text>
            </View>
          ))}
        </View>

        {/* A few numbers */}
        <Text style={styles.sectionLabel}>{t('account.yourPaya')}</Text>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{active.length}</Text>
            <Text style={styles.statLabel}>{t('account.stats.subscriptions')}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{stats.expenses}</Text>
            <Text style={styles.statLabel}>{t('account.stats.expenses')}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {formatMoney(stats.saved, stats.currency)}
            </Text>
            <Text style={styles.statLabel}>{t('account.stats.saved')}</Text>
          </View>
        </View>

        {/* Security */}
        <Text style={styles.sectionLabel}>{t('account.security')}</Text>
        <Pressable
          onPress={changePassword}
          accessibilityRole="button"
          style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}
        >
          <Ionicons name="lock-closed-outline" size={20} color={colors.ink} style={styles.rowIcon} />
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{t('account.changePassword')}</Text>
            <Text style={styles.rowSub}>{t('account.changePasswordSub')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.stone} />
        </Pressable>
      </ScrollView>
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
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  headerRow: {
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
    fontSize: 28,
    fontWeight: '700',
  },

  // Who
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: c.hero,
    borderWidth: 1,
    borderColor: c.heroBorder,
    borderRadius: 20,
    padding: 18,
    marginTop: 20,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: c.hero,
    fontSize: 22,
    fontWeight: '800',
  },
  heroEmail: {
    color: c.heroText,
    fontSize: 16,
    fontWeight: '700',
  },
  heroSub: {
    color: c.heroMuted,
    fontSize: 13,
    marginTop: 3,
  },

  // Cards and rows
  sectionLabel: {
    color: c.stone,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 24,
    marginBottom: 10,
  },
  card: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  rowIcon: {
    marginRight: 12,
  },
  rowLabel: {
    color: c.stone,
    fontSize: 14,
    marginRight: 12,
  },
  rowValue: {
    flex: 1,
    color: c.ink,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'right',
  },
  rowTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    color: c.stone,
    fontSize: 12,
    marginTop: 2,
  },

  // Numbers
  stats: {
    flexDirection: 'row',
    gap: 10,
  },
  stat: {
    flex: 1,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  statValue: {
    color: c.ink,
    fontSize: 20,
    fontWeight: '800',
  },
  statLabel: {
    color: c.stone,
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
}))
