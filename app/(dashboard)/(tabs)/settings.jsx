import { useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { useAuth } from '../../../context/AuthContext'
import useSubscriptions from '../../../hooks/useSubscriptions'
import useUserSettings from '../../../hooks/useUserSettings'
import { OptionSheet } from '../../../components/FormControls'
import BudgetSheet from '../../../components/BudgetSheet'
import { confirmAsync, firestoreErrorMessage, showMessage } from '../../../utils/feedback'
import { CURRENCIES, formatMoney } from '../../../utils/subscriptions'
import { PERIOD_START_DAYS } from '../../../utils/period'
import { exportFileName, subscriptionsToCsv } from '../../../utils/export/csv'
import { shareCsv } from '../../../utils/export/shareCsv'
import { makeStyles, useTheme } from '../../../context/ThemeContext'
import { useTabBarSpace } from '../../../constants/layout'
import { useT } from '../../../context/LanguageContext'
import { LANGUAGES } from '../../../i18n'
import useNotificationPermission from '../../../hooks/useNotificationPermission'
import {
  openSystemSettings,
  remindersSupported,
  requestPermission,
} from '../../../utils/reminders'

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({
  value: c.code,
  label: `${c.code} (${c.symbol.trim()})`,
}))

// Language names are always shown in their own language.
const LANGUAGE_OPTIONS = LANGUAGES

const reminderOptions = (t) => [
  { value: true, label: t('settings.remindersOn') },
  { value: false, label: t('settings.remindersOff') },
]

const labelFor = (options, value) => options.find((o) => o.value === value)?.label ?? ''

const SettingsRow = ({ icon, title, subtitle, onPress, right, last, busy }) => {
  const { colors } = useTheme()
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress || busy}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.row, !last && styles.rowDivider, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={20} color={colors.ink} style={styles.rowIcon} />
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle}>{title}</Text>
        {!!subtitle && <Text style={styles.rowSubtitle}>{subtitle}</Text>}
      </View>
      {busy ? (
        <ActivityIndicator color={colors.stone} />
      ) : (
        // `right` undefined → chevron; null → nothing.
        right === undefined ? (
          <Ionicons name="chevron-forward" size={18} color={colors.stone} />
        ) : (
          right
        )
      )}
    </Pressable>
  )
}

export default function Settings() {
  const { colors } = useTheme()
  const styles = useStyles()
  const tabSpace = useTabBarSpace() // room for the floating tab bar
  const { t, lang, changeLanguage } = useT()
  const { user, signOut } = useAuth()
  const { settings, updateSettings } = useUserSettings()
  const { subscriptions, loading: subsLoading } = useSubscriptions()
  // 'budget' | 'budgetMode' | 'period' | 'currency' | 'language' | 'reminders' | 'addButton' | null
  const [sheet, setSheet] = useState(null)
  const [exporting, setExporting] = useState(false)
  const [permission, refreshPermission] = useNotificationPermission()

  const save = async (changes) => {
    try {
      await updateSettings(changes)
    } catch (err) {
      console.warn('Failed to save settings', err?.code, err?.message)
      showMessage(t('settings.couldNotSave'), firestoreErrorMessage(err, 'saveSettings'))
    }
  }

  // Budget sheet: throws a readable message, so the sheet can show it and stay open.
  const saveBudget = (monthlyBudget) =>
    updateSettings({ monthlyBudget }).catch((err) => {
      console.warn('Failed to save budget', err?.code, err?.message)
      throw new Error(firestoreErrorMessage(err, 'saveSettings'))
    })
  const budget = settings.monthlyBudget?.amount > 0 ? settings.monthlyBudget : null
  const incomeMode = settings.budgetMode === 'income'
  const budgetModeOptions = [
    { value: 'fixed', label: t('budget.modeFixed') },
    { value: 'income', label: t('budget.modeIncome') },
  ]
  const addButtonOptions = [
    { value: 'right', label: t('settings.addButtonRight') },
    { value: 'left', label: t('settings.addButtonLeft') },
  ]
  const periodLabel = (day) => (day === 1 ? t('settings.periodFirst') : t('settings.periodDay', { day }))
  const periodOptions = PERIOD_START_DAYS.map((day) => ({ value: day, label: periodLabel(day) }))

  const offerSystemSettings = async () => {
    const ok = await confirmAsync(
      t('settings.blockedTitle'),
      t('settings.blockedMessage'),
      t('settings.openSettings'),
      false
    )
    if (ok) openSystemSettings()
  }

  const remindersBlocked = remindersSupported && settings.remindersEnabled && permission === 'denied'

  const handleNotificationsRow = () => (remindersBlocked ? offerSystemSettings() : setSheet('reminders'))

  const changeReminders = async (remindersEnabled) => {
    await save({ remindersEnabled })
    if (!remindersEnabled || !remindersSupported || permission === 'granted') return
    // Turning reminders on: ask for permission now, or point to the phone's settings.
    const state = await requestPermission()
    refreshPermission()
    if (state === 'denied') offerSystemSettings()
  }

  const handleExport = async () => {
    if (subscriptions.length === 0) {
      return showMessage(t('settings.nothingToExport'), t('settings.nothingToExportMessage'))
    }
    setExporting(true)
    try {
      await shareCsv(subscriptionsToCsv(subscriptions), exportFileName())
    } catch (err) {
      console.warn('Export failed', err?.message)
      showMessage(t('settings.exportFailed'), err?.message ?? t('common.tryAgain'))
    } finally {
      setExporting(false)
    }
  }

  const handleSignOut = async () => {
    const ok = await confirmAsync(
      t('settings.logOutTitle'),
      t('settings.logOutMessage'),
      t('settings.logOut')
    )
    if (ok) signOut()
  }

  const currencySymbol = CURRENCIES.find((c) => c.code === settings.defaultCurrency)?.symbol.trim()
  const version = Constants.expoConfig?.version ?? '1.0.0'
  const REMINDER_OPTIONS = reminderOptions(t)

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabSpace }]}>
        <Text style={styles.title}>{t('settings.title')}</Text>

        {/* Account */}
        <Pressable
          onPress={() => router.push('/account')}
          accessibilityRole="button"
          accessibilityHint={t('settings.accountHint')}
          style={({ pressed }) => [styles.accountCard, pressed && styles.pressed]}
        >
          <View style={styles.accountAvatar}>
            <Ionicons name="person-outline" size={20} color={colors.heroText} />
          </View>
          <View style={styles.rowBody}>
            <Text style={styles.accountTitle}>{t('settings.yourAccount')}</Text>
            <Text style={styles.accountEmail} numberOfLines={1}>{user?.email}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.heroMuted} />
        </Pressable>

        {/* Paya Pro: the plans */}
        <Pressable
          onPress={() => router.push('/pro')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.proCard, pressed && styles.pressed]}
        >
          <View style={styles.proIcon}>
            <Ionicons name="sparkles" size={18} color={colors.hero} />
          </View>
          <View style={styles.rowBody}>
            <Text style={styles.proTitle}>{t('pro.settingsTitle')}</Text>
            <Text style={styles.proSub} numberOfLines={2}>{t('pro.settingsSub')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.ink} />
        </Pressable>

        {/* Preferences */}
        <Text style={styles.sectionLabel}>{t('settings.preferences')}</Text>
        <View style={styles.card}>
          {/* Budget: based on a fixed amount or on income, and when each period starts */}
          <SettingsRow
            icon="pie-chart-outline"
            title={t('budget.modeTitle')}
            subtitle={incomeMode ? t('budget.modeIncomeSub') : t('budget.modeFixedSub')}
            onPress={() => setSheet('budgetMode')}
          />
          {!incomeMode && (
            <SettingsRow
              icon="wallet-outline"
              title={t('budget.title')}
              subtitle={
                budget
                  ? t('budget.amountPerMonth', { amount: formatMoney(budget.amount, budget.currency) })
                  : t('budget.notSet')
              }
              onPress={() => setSheet('budget')}
            />
          )}
          <SettingsRow
            icon="calendar-number-outline"
            title={t('settings.periodStarts')}
            subtitle={periodLabel(Number(settings.periodStartDay) || 1)}
            onPress={() => setSheet('period')}
          />
          <SettingsRow
            icon="cash-outline"
            title={t('settings.defaultCurrency')}
            subtitle={`${settings.defaultCurrency} (${currencySymbol})`}
            onPress={() => setSheet('currency')}
          />
          <SettingsRow
            icon="globe-outline"
            title={t('settings.language')}
            subtitle={labelFor(LANGUAGE_OPTIONS, lang)}
            onPress={() => setSheet('language')}
            last
          />
        </View>

        {/* App settings: how the app itself behaves on this phone */}
        <Text style={styles.sectionLabel}>{t('settings.appSettings')}</Text>
        <View style={styles.card}>
          <SettingsRow
            icon="notifications-outline"
            title={t('settings.notifications')}
            subtitle={
              !remindersSupported
                ? t('settings.remindersUnsupported')
                : remindersBlocked
                  ? t('settings.remindersBlocked')
                  : labelFor(REMINDER_OPTIONS, settings.remindersEnabled)
            }
            // On web there are no phone notifications: tapping explains where they work.
            onPress={
              remindersSupported
                ? handleNotificationsRow
                : () => showMessage(t('settings.remindersWebTitle'), t('settings.remindersWebMessage'))
            }
            right={remindersSupported ? undefined : null}
          />
          <SettingsRow
            icon="moon-outline"
            title={t('settings.darkMode')}
            subtitle={settings.darkMode ? t('common.on') : t('common.off')}
            right={
              <Switch
                value={settings.darkMode}
                onValueChange={(darkMode) => save({ darkMode })}
                trackColor={{ false: colors.border, true: colors.ink }}
                thumbColor={colors.card}
                ios_backgroundColor={colors.border}
              />
            }
          />
          <SettingsRow
            icon="volume-medium-outline"
            title={t('settings.soundEffects')}
            subtitle={t('settings.soundEffectsSubtitle')}
            right={
              <Switch
                value={settings.soundsEnabled}
                onValueChange={(soundsEnabled) => save({ soundsEnabled })}
                trackColor={{ false: colors.border, true: colors.ink }}
                thumbColor={colors.card}
                ios_backgroundColor={colors.border}
              />
            }
          />
          {/* Where the + sits in the tab bar: right or left of Home */}
          <SettingsRow
            icon="swap-horizontal-outline"
            title={t('settings.addButton')}
            subtitle={labelFor(addButtonOptions, settings.addButtonSide)}
            onPress={() => setSheet('addButton')}
            last
          />
        </View>

        {/* Data */}
        <Text style={styles.sectionLabel}>{t('settings.yourData')}</Text>
        <View style={styles.card}>
          <SettingsRow
            icon="download-outline"
            title={t('settings.exportData')}
            subtitle={t('settings.exportSubtitle')}
            onPress={handleExport}
            busy={exporting || subsLoading}
            last
          />
        </View>

        {/* Log out: red outline, white background */}
        <Pressable
          onPress={handleSignOut}
          accessibilityRole="button"
          style={({ pressed }) => [styles.logoutButton, pressed && styles.pressed]}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={styles.logoutText}>{t('settings.logOut')}</Text>
        </Pressable>

        {/* Delete account: solid red, white bold letters (opens the two-step flow) */}
        <Pressable
          onPress={() => router.push('/delete-account')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}
        >
          <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
          <Text style={styles.deleteText}>{t('deleteAccount.title')}</Text>
        </Pressable>

        <Text style={styles.version}>{t('settings.version', { version })}</Text>
      </ScrollView>

      <OptionSheet
        visible={sheet === 'budgetMode'}
        title={t('budget.modeTitle')}
        options={budgetModeOptions}
        value={incomeMode ? 'income' : 'fixed'}
        onChange={(budgetMode) => save({ budgetMode })}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'addButton'}
        title={t('settings.addButton')}
        options={addButtonOptions}
        value={settings.addButtonSide === 'left' ? 'left' : 'right'}
        onChange={(addButtonSide) => save({ addButtonSide })}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'period'}
        title={t('settings.periodStarts')}
        options={periodOptions}
        value={Number(settings.periodStartDay) || 1}
        onChange={(periodStartDay) => save({ periodStartDay })}
        onClose={() => setSheet(null)}
      />
      <BudgetSheet
        visible={sheet === 'budget'}
        budget={budget}
        currency={settings.defaultCurrency}
        onSave={saveBudget}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'currency'}
        title={t('settings.defaultCurrency')}
        options={CURRENCY_OPTIONS}
        value={settings.defaultCurrency}
        onChange={(defaultCurrency) => save({ defaultCurrency })}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'language'}
        title={t('settings.language')}
        options={LANGUAGE_OPTIONS}
        value={lang}
        onChange={(language) =>
          changeLanguage(language).catch((err) =>
            showMessage(t('settings.couldNotSave'), firestoreErrorMessage(err, 'saveSettings'))
          )
        }
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'reminders'}
        title={t('settings.notifications')}
        options={REMINDER_OPTIONS}
        value={settings.remindersEnabled}
        onChange={changeReminders}
        onClose={() => setSheet(null)}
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
  title: {
    color: c.ink,
    fontSize: 32,
    fontWeight: '700',
  },

  // Account
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.hero,
    borderWidth: 1,
    borderColor: c.heroBorder,
    borderRadius: 20,
    padding: 16,
    marginTop: 20,
  },
  // Paya Pro row, under the account card
  proCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.accentSoft,
    borderWidth: 1,
    borderColor: c.accent,
    borderRadius: 20,
    padding: 16,
    marginTop: 12,
  },
  proIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proTitle: {
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  proSub: {
    color: c.ink,
    fontSize: 13,
    marginTop: 2,
    opacity: 0.75,
  },
  accountAvatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.heroRaised,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  accountTitle: {
    color: c.heroText,
    fontSize: 16,
    fontWeight: '700',
  },
  accountEmail: {
    color: c.heroMuted,
    fontSize: 13,
    marginTop: 2,
  },

  // Sections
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
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 64,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  rowIcon: {
    marginRight: 14,
  },
  rowBody: {
    flex: 1,
  },
  rowTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  rowSubtitle: {
    color: c.stone,
    fontSize: 13,
    marginTop: 2,
  },

  // Footer
  // Log out: red outline and letters on white
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: c.error,
    backgroundColor: '#FFFFFF',
    marginTop: 24,
  },
  logoutText: {
    color: c.error,
    fontSize: 16,
    fontWeight: '700',
  },
  // Delete account: solid red, white bold letters
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 52,
    borderRadius: 14,
    backgroundColor: c.error,
    marginTop: 10,
  },
  deleteText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  version: {
    color: c.stone,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 20,
  },
  pressed: {
    opacity: 0.7,
  },
}))
