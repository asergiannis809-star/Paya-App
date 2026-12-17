import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import { currencySymbol } from '../utils/subscriptions'

/**
 * Bottom sheet with one big amount field and a Save button (Monthly budget, Add money).
 * - `title`, `text`: heading and a line under it; `suffix`: optional text after the amount.
 * - `currency`: currency code shown in front of the amount.
 * - `initialAmount`: the amount filled in when the sheet opens (empty when null).
 * - `saveLabel`; `onSave(amount)`: saves; may throw (the sheet stays open and shows the error).
 * - `removeLabel` + `onRemove()`: optional red button under Save.
 * - `linkLabel` + `onLink()`: optional quiet link at the bottom; closes the sheet, then calls it.
 * An action that returns `false` (e.g. a cancelled confirmation) leaves the sheet open.
 */
export default function AmountSheet({
  visible,
  title,
  text,
  suffix,
  currency,
  initialAmount = null,
  saveLabel,
  onSave,
  removeLabel,
  onRemove,
  linkLabel,
  onLink,
  onClose,
}) {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t } = useT()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Start fresh every time the sheet opens.
  useEffect(() => {
    if (!visible) return
    setValue(initialAmount != null ? String(initialAmount) : '')
    setError('')
    setBusy(false)
  }, [visible, initialAmount])

  const submit = async (action) => {
    setBusy(true)
    try {
      if ((await action()) === false) return setBusy(false)
      onClose()
    } catch (err) {
      setError(err?.message ?? t('common.tryAgain'))
      setBusy(false)
    }
  }

  const handleSave = () => {
    const amount = parseFloat(value.replace(',', '.'))
    if (!(amount > 0)) return setError(t('budget.errorAmount'))
    submit(() => onSave(Math.round(amount * 100) / 100))
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>{title}</Text>
          {!!text && <Text style={styles.text}>{text}</Text>}

          <View style={styles.amountRow}>
            <Text style={styles.currency}>{currencySymbol(currency).trim()}</Text>
            <TextInput
              style={styles.amountInput}
              value={value}
              onChangeText={(v) => setValue(v.replace(/[^0-9.,]/g, ''))}
              placeholder="0"
              placeholderTextColor={colors.stone}
              keyboardType="decimal-pad"
              autoFocus
              maxLength={9}
              returnKeyType="done"
              onSubmitEditing={handleSave}
              accessibilityLabel={title}
            />
            {!!suffix && <Text style={styles.perMonth}>{suffix}</Text>}
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <Pressable
            onPress={handleSave}
            disabled={busy}
            style={({ pressed }) => [styles.button, (pressed || busy) && styles.pressed]}
          >
            {busy ? (
              <ActivityIndicator color={colors.ivory} />
            ) : (
              <Text style={styles.buttonText}>{saveLabel}</Text>
            )}
          </Pressable>

          {!!onRemove && (
            <Pressable
              onPress={() => submit(onRemove)}
              disabled={busy}
              style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
            >
              <Text style={styles.removeText}>{removeLabel}</Text>
            </Pressable>
          )}

          {!!onLink && (
            <Pressable
              onPress={() => {
                onClose()
                onLink()
              }}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>{linkLabel}</Text>
            </Pressable>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const useStyles = makeStyles((c) => ({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: c.backdrop,
  },
  sheet: {
    backgroundColor: c.ivory,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.border,
    marginTop: 8,
    marginBottom: 12,
  },
  title: {
    color: c.ink,
    fontSize: 17,
    fontWeight: '700',
  },
  text: {
    color: c.stone,
    fontSize: 13,
    marginTop: 4,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 64,
    marginTop: 16,
    gap: 6,
  },
  currency: {
    color: c.stone,
    fontSize: 24,
    fontWeight: '700',
  },
  amountInput: {
    flex: 1,
    color: c.ink,
    fontSize: 28,
    fontWeight: '700',
    padding: 0,
    outlineStyle: 'none', // web: no focus box
  },
  perMonth: {
    color: c.stone,
    fontSize: 14,
  },
  error: {
    color: c.error,
    fontSize: 14,
    marginTop: 10,
  },
  button: {
    backgroundColor: c.ink,
    borderRadius: 14,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  buttonText: {
    color: c.ivory,
    fontSize: 16,
    fontWeight: '700',
  },
  remove: {
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  removeText: {
    color: c.error,
    fontSize: 15,
    fontWeight: '600',
  },
  link: {
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    color: c.stone,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.7,
  },
}))
