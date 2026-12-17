import { useEffect, useRef, useState } from 'react'
import {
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
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Ionicons from '@expo/vector-icons/Ionicons'
import Logo from '../../components/Logo'
import ChatHistory from '../../components/ChatHistory'
import ActionCard from '../../components/ActionCard'
import useSubscriptions from '../../hooks/useSubscriptions'
import useTransactions from '../../hooks/useTransactions'
import useUserSettings from '../../hooks/useUserSettings'
import { runAssistantAction, setActionStatus } from '../../utils/assistantActions'
import { useAuth } from '../../context/AuthContext'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { askPaya, assistantErrorKey } from '../../utils/assistant'

const SUGGESTIONS = ['save', 'week', 'month', 'budget', 'add']
const MAX_LENGTH = 1000
const LOW_REMAINING = 5 // show "N messages left today" from here down

// Ask Paya: a chat with the assistant about the user's own subscriptions, spending and
// budget. It can also prepare changes (add a subscription, add money, change the budget...):
// they show as cards under its reply, and are saved only when the user taps Confirm
// (utils/assistantActions.js). A card left unanswered expires when the next message is sent.
// Each visit starts a new chat; past chats are under the clock icon (ChatHistory), where they
// can be continued or deleted. The server saves them (users/{uid}/assistantChats).
export default function AskPayaScreen() {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t, lang } = useT()
  const { user } = useAuth()
  const scrollRef = useRef(null)

  const [view, setView] = useState('chat') // 'chat' | 'history'
  const [remaining, setRemaining] = useState(null) // messages left today, once known

  const [chatId, setChatId] = useState(null)
  const [messages, setMessages] = useState([]) // [{ id, role: 'user' | 'assistant', text, actions }]
  const [actionErrors, setActionErrors] = useState({}) // action id → why saving failed

  // What saving a change needs (the same data and helpers the app's own screens use).
  const { subscriptions } = useSubscriptions()
  const { transactions } = useTransactions()
  const { updateSettings } = useUserSettings()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null) // key under assistant.errors

  const send = async (text) => {
    const message = text.trim()
    // Not while a change is being saved: the server would expire its card mid-save.
    if (!message || busy || saving) return
    setError(null)
    setInput('')
    // Cards still waiting expire now (the server marks them so too, and tells Ask Paya).
    setMessages((prev) => [
      ...prev.map((m) =>
        m.actions?.some((a) => a.status === 'pending' || a.status === 'failed')
          ? {
              ...m,
              actions: m.actions.map((a) =>
                a.status === 'pending' || a.status === 'failed' ? { ...a, status: 'expired' } : a
              ),
            }
          : m
      ),
      { id: `u${Date.now()}`, role: 'user', text: message },
    ])
    setBusy(true)
    try {
      const result = await askPaya({ chatId, message, language: lang })
      setChatId(result.chatId)
      setRemaining(result.remainingToday)
      setMessages((prev) => [
        ...prev,
        { id: `a${Date.now()}`, role: 'assistant', text: result.reply, actions: result.actions ?? [] },
      ])
    } catch (err) {
      console.warn('Ask Paya failed', err?.code, err?.message)
      setError(assistantErrorKey(err))
      // Put the message back so it can be sent again (unless the chat is full or the limit is hit).
      if (!['limit', 'full'].includes(assistantErrorKey(err))) setInput(message)
      setMessages((prev) => prev.slice(0, -1))
    } finally {
      setBusy(false)
    }
  }

  // ---- Change cards ----
  const setStatus = (actionId, status) =>
    setMessages((prev) =>
      prev.map((m) =>
        m.actions?.some((a) => a.id === actionId)
          ? { ...m, actions: m.actions.map((a) => (a.id === actionId ? { ...a, status } : a)) }
          : m
      )
    )

  // Keep the chat's copy up to date (history, and what Ask Paya is told next time). If that
  // fails the change itself still stands, so it's only logged.
  const recordStatus = (actionId, status) => {
    if (!chatId) return
    setActionStatus(user.uid, chatId, actionId, status).catch((err) =>
      console.warn('Failed to record action status', err?.code, err?.message)
    )
  }

  const confirmAction = async (action) => {
    setStatus(action.id, 'saving')
    setActionErrors((prev) => ({ ...prev, [action.id]: null }))
    try {
      await runAssistantAction(action, { uid: user.uid, transactions, updateSettings })
      setStatus(action.id, 'done')
      recordStatus(action.id, 'done')
    } catch (err) {
      console.warn('Ask Paya action failed', action.type, err?.code, err?.message)
      setStatus(action.id, 'failed')
      setActionErrors((prev) => ({ ...prev, [action.id]: t('assistant.action.saveFailed') }))
    }
  }

  const cancelAction = (action) => {
    setStatus(action.id, 'cancelled')
    recordStatus(action.id, 'cancelled')
  }

  const saving = messages.some((m) => m.actions?.some((a) => a.status === 'saving'))

  const newChat = () => {
    setChatId(null)
    setMessages([])
    setError(null)
    setView('chat')
  }

  // A past chat from the history: carry on where it left off.
  const openChat = (chat) => {
    setChatId(chat.id)
    setMessages(chat.messages)
    setError(null)
    setView('chat')
  }

  const chatsDeleted = (ids) => {
    if (ids.includes(chatId)) {
      setChatId(null)
      setMessages([])
      setError(null)
    }
  }

  const showingHistory = view === 'history'
  const goBack = () => {
    if (showingHistory) setView('chat')
    // Opened directly (e.g. the web page was reloaded here): nothing to go back to.
    else if (router.canGoBack()) router.back()
    else router.replace('/home')
  }

  // Keep the newest message in view.
  useEffect(() => {
    const id = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50)
    return () => clearTimeout(id)
  }, [messages.length, busy, error])

  const canSend = input.trim().length > 0 && !busy && !saving

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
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
          <Text style={styles.title}>
            {showingHistory ? t('assistant.historyTitle') : t('assistant.title')}
          </Text>
          <View style={styles.flex} />
          {/* Your plan: "Free" (with what's left once known), opens Paya Pro */}
          {!showingHistory && (
            <Pressable
              onPress={() => router.push('/pro')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('pro.badgeA11y')}
              style={({ pressed }) => [styles.planBadge, pressed && styles.pressed]}
            >
              <Ionicons name="sparkles" size={12} color={colors.ink} />
              <Text style={styles.planBadgeText}>
                {remaining !== null ? t('pro.badgeLeft', { count: remaining }) : t('pro.free')}
              </Text>
            </Pressable>
          )}
          {!showingHistory && (
            <Pressable
              onPress={() => setView('history')}
              disabled={busy}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('assistant.historyTitle')}
              style={({ pressed }) => [styles.iconButton, (pressed || busy) && styles.pressed]}
            >
              <Ionicons name="time-outline" size={22} color={colors.ink} />
            </Pressable>
          )}
          {(messages.length > 0 || showingHistory) && (
            <Pressable
              onPress={newChat}
              disabled={busy}
              hitSlop={10}
              accessibilityRole="button"
              style={({ pressed }) => [styles.newChat, (pressed || busy) && styles.pressed]}
            >
              <Ionicons name="create-outline" size={18} color={colors.ink} />
              <Text style={styles.newChatText}>{t('assistant.newChat')}</Text>
            </Pressable>
          )}
        </View>

        {showingHistory ? (
          <ChatHistory
            uid={user.uid}
            currentChatId={chatId}
            onOpen={openChat}
            onDeleted={chatsDeleted}
          />
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              style={styles.flex}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
            >
              {messages.length === 0 ? (
                // Empty chat: what Ask Paya is, a few questions to start with, and the privacy note.
                <Animated.View entering={FadeIn.duration(250)} style={styles.intro}>
                  <Logo size={64} />
                  <Text style={styles.introTitle}>{t('assistant.introTitle')}</Text>
                  <Text style={styles.introText}>{t('assistant.intro')}</Text>
                  <View style={styles.suggestions}>
                    {SUGGESTIONS.map((key) => (
                      <Pressable
                        key={key}
                        onPress={() => send(t(`assistant.suggestions.${key}`))}
                        disabled={busy}
                        accessibilityRole="button"
                        style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                      >
                        <Text style={styles.chipText}>{t(`assistant.suggestions.${key}`)}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.privacy}>{t('assistant.privacy')}</Text>
                </Animated.View>
              ) : (
                messages.map((m) => (
                  <Animated.View key={m.id} entering={FadeIn.duration(200)} style={styles.message}>
                    <View style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.botBubble]}>
                      <Text
                        selectable
                        style={[styles.bubbleText, m.role === 'user' && styles.userText]}
                      >
                        {m.text}
                      </Text>
                    </View>
                    {/* Changes Ask Paya prepared: saved only on Confirm. */}
                    {m.actions?.map((action) => (
                      <ActionCard
                        key={action.id}
                        action={action}
                        subscriptions={subscriptions}
                        disabled={busy}
                        error={actionErrors[action.id]}
                        onConfirm={() => confirmAction(action)}
                        onCancel={() => cancelAction(action)}
                      />
                    ))}
                  </Animated.View>
                ))
              )}

              {busy && <TypingDots label={t('assistant.thinking')} />}

              {error && (
                <Animated.View entering={FadeIn.duration(200)} style={styles.errorBox}>
                  <Text style={styles.errorText}>{t(`assistant.errors.${error}`)}</Text>
                  {error === 'full' && (
                    <Pressable onPress={newChat} hitSlop={8} accessibilityRole="button">
                      <Text style={styles.errorAction}>{t('assistant.newChat')}</Text>
                    </Pressable>
                  )}
                  {/* Out of messages: Paya Pro has more */}
                  {error === 'limit' && (
                    <Pressable
                      onPress={() => router.push('/pro')}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.upgrade, pressed && styles.pressed]}
                    >
                      <Ionicons name="sparkles" size={16} color={colors.hero} />
                      <Text style={styles.upgradeText}>{t('pro.upgrade')}</Text>
                    </Pressable>
                  )}
                </Animated.View>
              )}

              {remaining !== null && remaining <= LOW_REMAINING && !error && !busy && (
                <Text style={styles.remaining}>{t('assistant.remaining', { count: remaining })}</Text>
              )}
            </ScrollView>

            {/* Message box */}
            <View style={styles.inputRow}>
              <TextInput
                value={input}
                onChangeText={setInput}
                placeholder={t('assistant.placeholder')}
                placeholderTextColor={colors.stone}
                style={styles.input}
                multiline
                maxLength={MAX_LENGTH}
                accessibilityLabel={t('assistant.placeholder')}
              />
              <Pressable
                onPress={() => send(input)}
                disabled={!canSend}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('assistant.send')}
                accessibilityState={{ disabled: !canSend }}
                style={({ pressed }) => [
                  styles.sendButton,
                  !canSend && styles.sendDisabled,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="arrow-up" size={20} color={colors.ivory} />
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

// Three dots pulsing one after another while the assistant is answering.
function TypingDots({ label }) {
  const styles = useStyles()
  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      style={[styles.bubble, styles.botBubble, styles.typing]}
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
    >
      {[0, 1, 2].map((i) => (
        <Dot key={i} delay={i * 160} />
      ))}
    </Animated.View>
  )
}

function Dot({ delay }) {
  const styles = useStyles()
  const v = useSharedValue(0.3)
  useEffect(() => {
    v.set(
      withDelay(
        delay,
        withRepeat(withSequence(withTiming(1, { duration: 360 }), withTiming(0.3, { duration: 360 })), -1)
      )
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const style = useAnimatedStyle(() => ({ opacity: v.get() }))
  return <Animated.View style={[styles.dot, style]} />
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
    opacity: 0.6,
  },

  // Header (same look as the other screens)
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
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  newChat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  newChatText: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
  },

  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
    flexGrow: 1,
  },

  // Empty chat
  intro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  introTitle: {
    color: c.ink,
    fontSize: 22,
    fontWeight: '700',
    marginTop: 12,
  },
  introText: {
    color: c.stone,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 320,
  },
  suggestions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
  },
  chip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  chipPressed: {
    backgroundColor: c.accentSoft,
    borderColor: c.accent,
  },
  chipText: {
    color: c.ink,
    fontSize: 14,
    fontWeight: '500',
  },
  privacy: {
    color: c.stone,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 24,
    maxWidth: 300,
  },

  // Messages
  // One message: its bubble, and any change cards under it.
  message: {
    alignSelf: 'stretch',
  },
  bubble: {
    maxWidth: '85%',
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginTop: 8,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: c.ink,
    borderBottomRightRadius: 6,
  },
  botBubble: {
    alignSelf: 'flex-start',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderBottomLeftRadius: 6,
  },
  bubbleText: {
    color: c.ink,
    fontSize: 15,
    lineHeight: 21,
  },
  userText: {
    color: c.ivory,
  },
  typing: {
    flexDirection: 'row',
    gap: 5,
    paddingVertical: 14,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.stone,
  },
  errorBox: {
    alignSelf: 'center',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 12,
  },
  errorText: {
    color: c.error,
    fontSize: 14,
    textAlign: 'center',
  },
  remaining: {
    alignSelf: 'center',
    color: c.stone,
    fontSize: 12,
    marginTop: 12,
  },
  // "Upgrade to Pro" under the limit message
  upgrade: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: c.accent,
    marginTop: 12,
  },
  upgradeText: {
    color: c.hero,
    fontSize: 15,
    fontWeight: '700',
  },
  // "Free · 12 left" in the header
  planBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: c.accent,
    backgroundColor: c.accentSoft,
    marginRight: 4,
  },
  planBadgeText: {
    color: c.ink,
    fontSize: 12,
    fontWeight: '700',
  },
  errorAction: {
    color: c.ink,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 6,
    textDecorationLine: 'underline',
  },

  // Message box
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderTopColor: c.border,
    backgroundColor: c.ivory,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    color: c.ink,
    fontSize: 15,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.3,
  },
}))
