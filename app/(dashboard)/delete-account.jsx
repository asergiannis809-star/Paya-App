import { useState } from 'react'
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
import { authErrorMessage, useAuth } from '../../context/AuthContext'
import { useT } from '../../context/LanguageContext'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import Animated from 'react-native-reanimated'
import { db } from '../../firebase/config'
import { pageEnter } from '../../constants/motion'
import { confirmAsync } from '../../utils/feedback'

const DELETED = ['subscriptions', 'spending', 'savings', 'settings']
const REASONS = ['notUsing', 'missing', 'hard', 'otherApp', 'privacy', 'other']
const STEPS = ['why', 'confirm']

// Delete account (Settings → Delete account), in two steps:
// 1. "Why are you leaving?": a reason and an optional comment (both optional).
// 2. "We're sorry to see you go": what gets deleted, the password (Firebase needs a fresh
//    sign-in to delete an account), one more confirmation, then everything is deleted.
// The reason is saved anonymously (no email or user id) in `deletionFeedback` just before.
// When it's done the user is signed out and the start screen opens.
export default function DeleteAccount() {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t } = useT()
  const { user, deleteAccount } = useAuth()
  const [step, setStep] = useState(0)
  const [reason, setReason] = useState(null)
  const [comment, setComment] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleDelete = async () => {
    setError('')
    if (!password) return setError(t('auth.errors.missingPassword'))
    const ok = await confirmAsync(
      t('deleteAccount.confirmTitle'),
      t('deleteAccount.confirmMessage'),
      t('deleteAccount.confirmButton')
    )
    if (!ok) return
    setBusy(true)
    try {
      // Anonymous feedback first, while still signed in. If it can't be saved, carry on.
      if (reason || comment.trim()) {
        await addDoc(collection(db, 'deletionFeedback'), {
          reason: reason ?? null,
          comment: comment.trim().slice(0, 500),
          createdAt: serverTimestamp(),
        }).catch((err) => console.warn('Could not save deletion feedback', err?.code))
      }
      await deleteAccount(password)
      // Signed out now: the root layout shows the start screen.
    } catch (err) {
      console.warn('Failed to delete account', err?.code, err?.message)
      setError(err?.code?.startsWith('auth/') ? authErrorMessage(err) : t('deleteAccount.failed'))
      setBusy(false)
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.headerRow}>
            <Pressable
              onPress={() => (step > 0 ? setStep(0) : router.back())}
              disabled={busy}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t('common.goBack')}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
            <Text style={styles.title}>{t('deleteAccount.title')}</Text>
          </View>
          <Text style={styles.subtitle}>{user?.email}</Text>

          {/* Step tabs: 1 Why · 2 Confirm */}
          <View style={styles.tabs}>
            {STEPS.map((key, i) => {
              const active = i === step
              return (
                <Pressable
                  key={key}
                  onPress={() => !busy && i < step && setStep(i)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[styles.tab, active && styles.tabActive]}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {i + 1}. {t(`deleteAccount.steps.${key}`)}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          {step === 0 ? (
            <Animated.View key="why" entering={pageEnter(-1)}>
              <Text style={styles.stepTitle}>{t('deleteAccount.whyTitle')}</Text>
              <Text style={styles.stepText}>{t('deleteAccount.whyText')}</Text>
              <View style={styles.reasons}>
                {REASONS.map((key) => {
                  const active = key === reason
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setReason(active ? null : key)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      style={({ pressed }) => [styles.reason, active && styles.reasonActive, pressed && styles.pressed]}
                    >
                      <Text style={[styles.reasonText, active && styles.reasonTextActive]}>
                        {t(`deleteAccount.reasons.${key}`)}
                      </Text>
                      <View style={[styles.radio, active && styles.radioActive]}>
                        {active && <View style={styles.radioDot} />}
                      </View>
                    </Pressable>
                  )
                })}
              </View>
              <Text style={styles.label}>{t('deleteAccount.commentLabel')}</Text>
              <TextInput
                style={[styles.input, styles.comment]}
                value={comment}
                onChangeText={setComment}
                placeholder={t('deleteAccount.commentPlaceholder')}
                placeholderTextColor={colors.stone}
                multiline
                maxLength={500}
                textAlignVertical="top"
              />
              <Pressable
                onPress={() => setStep(1)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.continueButton, pressed && styles.pressed]}
              >
                <Text style={styles.continueText}>{t('onboarding.continue')}</Text>
              </Pressable>
              <Pressable
                onPress={() => router.back()}
                style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
              >
                <Text style={styles.cancelText}>{t('deleteAccount.keep')}</Text>
              </Pressable>
            </Animated.View>
          ) : (
            <Animated.View key="confirm" entering={pageEnter(1)}>
              <Text style={styles.stepTitle}>{t('deleteAccount.sorryTitle')}</Text>
              <Text style={styles.stepText}>{t('deleteAccount.sorryText')}</Text>

              {/* What gets deleted */}
              <View style={styles.warning}>
                <View style={styles.warningHeader}>
                  <Ionicons name="warning-outline" size={20} color={colors.error} />
                  <Text style={styles.warningTitle}>{t('deleteAccount.warningTitle')}</Text>
                </View>
                {DELETED.map((key) => (
                  <View key={key} style={styles.bulletRow}>
                    <View style={styles.bullet} />
                    <Text style={styles.bulletText}>{t(`deleteAccount.items.${key}`)}</Text>
                  </View>
                ))}
                <Text style={styles.warningNote}>{t('deleteAccount.note')}</Text>
              </View>

              {/* Password */}
              <Text style={styles.label}>{t('auth.password')}</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={(v) => {
                  setError('')
                  setPassword(v)
                }}
                placeholder={t('auth.passwordPlaceholder')}
                placeholderTextColor={colors.stone}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="done"
                onSubmitEditing={handleDelete}
                editable={!busy}
              />
              <Text style={styles.hint}>{t('deleteAccount.passwordHint')}</Text>

              {!!error && <Text style={styles.error}>{error}</Text>}

              <Pressable
                onPress={handleDelete}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [styles.deleteButton, (pressed || busy) && styles.pressed]}
              >
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.deleteText}>{t('deleteAccount.button')}</Text>
                )}
              </Pressable>
              <Pressable
                onPress={() => router.back()}
                disabled={busy}
                style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
              >
                <Text style={styles.cancelText}>{t('deleteAccount.keep')}</Text>
              </Pressable>
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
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
    paddingTop: 16,
    paddingBottom: 32,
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
  subtitle: {
    color: c.stone,
    fontSize: 14,
    marginTop: 6,
  },
  // Step tabs
  tabs: {
    flexDirection: 'row',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 999,
    padding: 4,
    marginTop: 20,
  },
  tab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: c.ink,
  },
  tabText: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '600',
  },
  tabTextActive: {
    color: c.ivory,
    fontWeight: '700',
  },
  stepTitle: {
    color: c.ink,
    fontSize: 24,
    fontWeight: '800',
    marginTop: 24,
  },
  stepText: {
    color: c.stone,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
  },

  // Reasons
  reasons: {
    gap: 8,
    marginTop: 18,
  },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderWidth: 1.5,
    borderColor: c.border,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  reasonActive: {
    borderColor: c.ink,
  },
  reasonText: {
    flex: 1,
    color: c.ink,
    fontSize: 15,
  },
  reasonTextActive: {
    fontWeight: '700',
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  radioActive: {
    borderColor: c.ink,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: c.ink,
  },
  comment: {
    height: 96,
    paddingTop: 14,
  },
  continueButton: {
    backgroundColor: c.ink,
    borderRadius: 14,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  continueText: {
    color: c.ivory,
    fontSize: 16,
    fontWeight: '700',
  },

  warning: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.error,
    borderRadius: 16,
    padding: 16,
    marginTop: 20,
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  warningTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  bullet: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.stone,
  },
  bulletText: {
    color: c.ink,
    fontSize: 14,
    flex: 1,
  },
  warningNote: {
    color: c.stone,
    fontSize: 13,
    marginTop: 12,
  },
  label: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 24,
    marginBottom: 8,
  },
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
  hint: {
    color: c.stone,
    fontSize: 12,
    marginTop: 6,
  },
  error: {
    color: c.error,
    fontSize: 14,
    marginTop: 14,
  },
  deleteButton: {
    backgroundColor: c.error,
    borderRadius: 14,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  deleteText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  cancelButton: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  cancelText: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '600',
  },
}))
