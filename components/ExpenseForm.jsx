import { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import Animated from 'react-native-reanimated'
import { DateField, FieldLabel, OptionSheet } from './FormControls'
import { EXPENSE_CATEGORIES } from '../constants/expenses'
import { enterUp } from '../constants/motion'
import { useT } from '../context/LanguageContext'
import { confirmAsync, firestoreErrorMessage } from '../utils/feedback'
import { makeStyles, useTheme } from '../context/ThemeContext'
import useUserSettings from '../hooks/useUserSettings'
import { expenseCategoryLabel } from '../i18n'
import { CURRENCIES, currencySymbol, startOfDay } from '../utils/subscriptions'

// Amount field: sized to what's typed (or the "0.00" placeholder), so the currency symbol
// and the number stay centred together. A text input's own default width is far too wide
// on web, which pushed the row out of the card.
const AMOUNT_FONT = 44
const amountWidth = (text) => Math.max(text.length, 4) * AMOUNT_FONT * 0.62 + 6

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({
  value: c.code,
  label: `${c.code} ${c.symbol.trim()}`,
}))

/**
 * Add/edit expense form: amount first (big, keyboard opens straight away when adding),
 * then a category, the date (today unless changed) and an optional note. Kept short on
 * purpose: people log expenses often, so it should take a few seconds.
 * - `initial`: existing values when editing ({ amount, currency, category, date, note }).
 * - `onSubmit(data)`: saves { amount, currency, category, date, note }; should throw on failure.
 * - `onDelete()`: optional; shows a Delete button when given.
 */
export default function ExpenseForm({ title, subtitle, submitLabel, initial = {}, onSubmit, onDelete }) {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t } = useT()
  const editing = !!onDelete

  const [amount, setAmount] = useState(initial.amount != null ? String(initial.amount) : '')
  const [category, setCategory] = useState(initial.category ?? null)
  const [date, setDate] = useState(() => initial.date ?? startOfDay(new Date()))
  const [note, setNote] = useState(initial.note ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null) // null | 'saving' | 'deleting'

  // Currency: the default from Settings for a new expense, unless the user picks another.
  const [currency, setCurrency] = useState(initial.currency ?? 'EUR')
  const [currencyOpen, setCurrencyOpen] = useState(false)
  const { settings, loaded: settingsLoaded } = useUserSettings()
  const currencyTouched = useRef(initial.currency != null)
  useEffect(() => {
    if (settingsLoaded && !currencyTouched.current) setCurrency(settings.defaultCurrency)
  }, [settingsLoaded, settings.defaultCurrency])

  const handleSave = async () => {
    setError('')
    const parsed = parseFloat(amount.replace(',', '.'))
    if (!(parsed > 0)) return setError(t('expense.errors.amount'))
    if (!category) return setError(t('expense.errors.category'))

    setBusy('saving')
    try {
      await onSubmit({ amount: parsed, currency, category, date, note })
      router.back()
    } catch (err) {
      console.warn('Failed to save expense', err?.code, err?.message)
      setError(firestoreErrorMessage(err, 'save'))
      setBusy(null)
    }
  }

  const handleDelete = async () => {
    const ok = await confirmAsync(t('expense.deleteTitle'), t('expense.deleteMessage'))
    if (!ok) return
    setError('')
    setBusy('deleting')
    try {
      await onDelete()
      router.back()
    } catch (err) {
      console.warn('Failed to delete expense', err?.code, err?.message)
      setError(firestoreErrorMessage(err, 'delete'))
      setBusy(null)
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Header */}
          <View style={styles.headerRow}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t('common.goBack')}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
            >
              <View style={styles.backArrow} />
            </Pressable>
            <Text style={styles.title}>{title}</Text>
          </View>
          <Text style={styles.subtitle}>{subtitle}</Text>

          {/* Amount: big and centred, currency symbol in front (tap to change it) */}
          <Animated.View entering={enterUp(0)} style={styles.amountCard}>
            <View style={styles.amountRow}>
              <Pressable
                onPress={() => setCurrencyOpen(true)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('form.currency')}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Text style={styles.currency}>{currencySymbol(currency).trim()}</Text>
              </Pressable>
              <TextInput
                style={[styles.amountInput, { width: amountWidth(amount) }]}
                value={amount}
                onChangeText={(v) => setAmount(v.replace(/[^0-9.,]/g, ''))}
                placeholder="0.00"
                placeholderTextColor={colors.stone}
                keyboardType="decimal-pad"
                autoFocus={!editing}
                maxLength={10}
                accessibilityLabel={t('expense.amount')}
              />
            </View>
            <Text style={styles.amountHint}>{t('expense.amount')}</Text>
          </Animated.View>

          {/* Category: chips with icons, four per row */}
          <View style={styles.group}>
            <FieldLabel>{t('form.category')}</FieldLabel>
            <View style={styles.categories}>
              {EXPENSE_CATEGORIES.map((c, i) => {
                const active = c.key === category
                return (
                  <Animated.View key={c.key} entering={enterUp(i + 1)} style={styles.categoryCell}>
                    <Pressable
                      onPress={() => setCategory(c.key)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      style={({ pressed }) => [
                        styles.category,
                        active && styles.categoryActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View
                        style={[
                          styles.categoryIcon,
                          { backgroundColor: active ? colors.ivory : `${c.color}22` },
                        ]}
                      >
                        <Ionicons name={c.icon} size={20} color={c.color} />
                      </View>
                      <Text
                        style={[styles.categoryText, active && styles.categoryTextActive]}
                        numberOfLines={2}
                      >
                        {expenseCategoryLabel(c.key)}
                      </Text>
                    </Pressable>
                  </Animated.View>
                )
              })}
            </View>
          </View>

          {/* Date */}
          <View style={styles.group}>
            <FieldLabel>{t('expense.date')}</FieldLabel>
            <DateField
              title={t('expense.date')}
              value={date}
              onChange={(d) => d && setDate(startOfDay(d))}
            />
          </View>

          {/* Note */}
          <View style={styles.group}>
            <FieldLabel optional>{t('expense.note')}</FieldLabel>
            <TextInput
              style={styles.input}
              placeholder={t('expense.notePlaceholder')}
              placeholderTextColor={colors.stone}
              value={note}
              onChangeText={setNote}
              maxLength={120}
              returnKeyType="done"
            />
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <Pressable
            onPress={handleSave}
            disabled={!!busy}
            style={({ pressed }) => [styles.button, (pressed || busy) && styles.pressed]}
          >
            {busy === 'saving' ? (
              <ActivityIndicator color={colors.ivory} />
            ) : (
              <Text style={styles.buttonText}>{submitLabel}</Text>
            )}
          </Pressable>

          {editing && (
            <Pressable
              onPress={handleDelete}
              disabled={!!busy}
              style={({ pressed }) => [styles.deleteButton, (pressed || busy) && styles.pressed]}
            >
              {busy === 'deleting' ? (
                <ActivityIndicator color={colors.error} />
              ) : (
                <Text style={styles.deleteText}>{t('expense.deleteButton')}</Text>
              )}
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <OptionSheet
        visible={currencyOpen}
        title={t('form.currency')}
        options={CURRENCY_OPTIONS}
        value={currency}
        onChange={(c) => {
          currencyTouched.current = true
          setCurrency(c)
        }}
        onClose={() => setCurrencyOpen(false)}
      />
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
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
  },
  pressed: {
    opacity: 0.7,
  },

  // Header (same as the subscription form)
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  subtitle: {
    color: c.stone,
    fontSize: 14,
    marginTop: 4,
    marginBottom: 8,
  },

  // Amount
  amountCard: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 22,
    paddingHorizontal: 16,
    marginTop: 18,
    alignItems: 'center',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  currency: {
    color: c.stone,
    fontSize: 36,
    fontWeight: '700',
  },
  amountInput: {
    color: c.ink,
    fontSize: AMOUNT_FONT,
    fontWeight: '700',
    flexShrink: 1,
    padding: 0,
    textAlign: 'left',
    outlineStyle: 'none', // web: no focus box around the number
  },
  amountHint: {
    color: c.stone,
    fontSize: 12,
    marginTop: 6,
  },

  // Category grid
  group: {
    marginTop: 18,
  },
  categories: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  categoryCell: {
    width: '25%',
    padding: 4,
  },
  category: {
    alignItems: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 4,
    minHeight: 84,
  },
  categoryActive: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
  categoryIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryText: {
    color: c.ink,
    fontSize: 11,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 6,
  },
  categoryTextActive: {
    color: c.ivory,
    fontWeight: '700',
  },

  // Note
  input: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 12,
    height: 50,
    paddingHorizontal: 14,
    fontSize: 15,
    color: c.ink,
  },

  // Save
  error: {
    color: c.error,
    fontSize: 14,
    marginTop: 16,
  },
  button: {
    backgroundColor: c.ink,
    borderRadius: 14,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  buttonText: {
    color: c.ivory,
    fontSize: 16,
    fontWeight: '700',
  },
  deleteButton: {
    borderRadius: 14,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  deleteText: {
    color: c.error,
    fontSize: 15,
    fontWeight: '700',
  },
}))
