import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  Keyframe,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import { decidePayment, KEEP_MONTHS } from '../utils/decisions'
import { firestoreErrorMessage, showMessage } from '../utils/feedback'
import { formatMoney, formatShortDate, startOfDay } from '../utils/subscriptions'
import { listLayout } from '../constants/motion'
import { playClink } from '../utils/sounds'
import SubscriptionAvatar from './SubscriptionAvatar'

const CELEBRATE_MS = 3500 // how long the "done" moment stays (with Undo) before it goes

// A card leaving: fades while sliding a little up and shrinking slightly, and the cards
// and sections below glide up into its place (layout transitions).
const leave = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  100: { opacity: 0, transform: [{ translateY: -8 }, { scale: 0.97 }], easing: Easing.bezier(0.23, 1, 0.32, 1) },
}).duration(260)

const CHOICES = [
  { key: 'paid', icon: 'checkmark' },
  { key: 'kept', icon: 'heart-outline' },
  { key: 'later', icon: 'time-outline' },
  { key: 'cancelled', icon: 'close' },
]

// The moment after a decision: the icon lands with a little overshoot, just after the card
// has faded in. (A plain animation, not an `entering` one: nested inside the card's own
// fade-in, an entering animation knocks the icon out of the layout on web.)
function PopIcon({ style, children }) {
  const reduce = useReducedMotion()
  const scale = useSharedValue(reduce ? 1 : 0.6)
  const opacity = useSharedValue(reduce ? 1 : 0)
  useEffect(() => {
    if (reduce) return
    const ease = Easing.bezier(0.23, 1, 0.32, 1)
    opacity.set(withDelay(120, withTiming(1, { duration: 160 })))
    scale.set(
      withDelay(
        120,
        withSequence(withTiming(1.08, { duration: 230, easing: ease }), withTiming(1, { duration: 150 }))
      )
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the card appears
  }, [])
  const animated = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ scale: scale.get() }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/**
 * Home's payment cards (the core loop): each recent subscription payment with no decision
 * yet asks Paid / Keep / Later / Cancel (see utils/decisions.js). After a tap the card turns
 * into a short, warm moment about the decision, with Undo, then goes.
 * - `pending`: [{ tx, sub }] from pendingDecisions()
 * - `sound`: play a soft clink on a decision (Settings → Sounds)
 * - `header`: shown above the cards whenever there are any (also during the last moment)
 */
export default function PaymentDecisions({ uid, pending, sound, header }) {
  const styles = useStyles()
  // Decisions just made: shown as their "done" moment for a few seconds. tx id → entry.
  const [done, setDone] = useState({})
  const [busy, setBusy] = useState(null) // { id, choice } being saved
  const timers = useRef({})

  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), [])

  const dismiss = (id) => {
    clearTimeout(timers.current[id])
    delete timers.current[id]
    setDone((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
  }

  const decide = async (item, choice) => {
    setBusy({ id: item.tx.id, choice })
    try {
      const undo = await decidePayment(uid, item, choice)
      if (sound && choice !== 'later') playClink()
      setDone((prev) => ({ ...prev, [item.tx.id]: { ...item, choice, undo } }))
      timers.current[item.tx.id] = setTimeout(() => dismiss(item.tx.id), CELEBRATE_MS)
    } catch (err) {
      console.warn('Failed to save payment decision', err?.code, err?.message)
      showMessage('', firestoreErrorMessage(err, 'save'))
    } finally {
      setBusy(null)
    }
  }

  const undo = async (entry) => {
    dismiss(entry.tx.id)
    try {
      await entry.undo()
    } catch (err) {
      console.warn('Failed to undo payment decision', err?.code, err?.message)
      showMessage('', firestoreErrorMessage(err, 'save'))
    }
  }

  // Cards just decided keep their place at the top while their moment shows.
  const pendingIds = new Set(pending.map((p) => p.tx.id))
  const items = [
    ...Object.values(done).filter((d) => !pendingIds.has(d.tx.id)),
    ...pending,
  ]
  if (items.length === 0) return null

  return (
    <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)}>
      {header}
      <View style={styles.list}>
      {items.map((item) => (
        <Animated.View key={item.tx.id} exiting={leave} layout={listLayout}>
          {done[item.tx.id] ? (
            <DoneCard entry={done[item.tx.id]} onUndo={() => undo(done[item.tx.id])} />
          ) : (
            <DecisionCard
              item={item}
              busyChoice={busy?.id === item.tx.id ? busy.choice : null}
              disabled={busy !== null}
              onChoose={(choice) => decide(item, choice)}
            />
          )}
        </Animated.View>
      ))}
      </View>
    </Animated.View>
  )
}

// "Netflix · €12.99 · Charged today. Still worth it?" and the four choices.
function DecisionCard({ item, busyChoice, disabled, onChoose }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const { tx, sub } = item
  const today = startOfDay(new Date())
  const daysAgo = Math.round((today - tx.date) / 86400000)
  const when =
    daysAgo <= 0
      ? t('decide.today')
      : daysAgo === 1
        ? t('decide.yesterday')
        : t('decide.on', { date: formatShortDate(tx.date) })
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <SubscriptionAvatar sub={sub} size={40} />
        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={1}>
            {sub.name}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {when} · {t('decide.question')}
          </Text>
        </View>
        <Text style={styles.amount}>{formatMoney(tx.amount, tx.currency)}</Text>
      </View>
      {/* While saving, the buttons stay where they are (no jump): the tapped one shows a
          spinner and is highlighted, the others dim. */}
      <View style={styles.choices}>
        {CHOICES.map((c) => {
          const saving = busyChoice === c.key
          return (
            <Pressable
              key={c.key}
              onPress={() => onChoose(c.key)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={`${t(`decide.choices.${c.key}`)}: ${sub.name}`}
              accessibilityHint={t(`decide.hints.${c.key}`)}
              accessibilityState={{ busy: saving, disabled }}
              style={({ pressed }) => [
                styles.choice,
                saving && styles.choiceSaving,
                (pressed || (disabled && !saving)) && styles.pressed,
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={colors.ink} style={styles.choiceSpinner} />
              ) : (
                <Ionicons name={c.icon} size={16} color={colors.ink} />
              )}
              <Text style={styles.choiceText} numberOfLines={1}>
                {t(`decide.choices.${c.key}`)}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

// The short moment after a decision: celebrates the decision itself, never the spending.
function DoneCard({ entry, onUndo }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const { choice, sub } = entry
  const icon = CHOICES.find((c) => c.key === choice)?.icon ?? 'checkmark'
  const keptUntil = new Date()
  keptUntil.setMonth(keptUntil.getMonth() + KEEP_MONTHS)
  const message = {
    paid: t('decide.done.paid'),
    kept: t('decide.done.kept', { name: sub.name, date: formatShortDate(keptUntil) }),
    later: t('decide.done.later'),
    cancelled: t('decide.done.cancelled', { amount: formatMoney(sub.monthly * 12, sub.currency) }),
  }[choice]
  return (
    // Crossfades in over the question card (same slot), then the icon pops.
    <Animated.View
      entering={FadeIn.duration(240)}
      style={[styles.card, styles.doneCard]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.top}>
        <PopIcon style={styles.doneIcon}>
          <Ionicons name={icon} size={20} color={colors.hero} />
        </PopIcon>
        <View style={styles.body}>
          <Text style={styles.doneTitle}>{message}</Text>
          {choice === 'cancelled' && (
            <Text style={styles.doneNote}>{t('decide.done.cancelledNote', { name: sub.name })}</Text>
          )}
        </View>
        <Pressable onPress={onUndo} hitSlop={10} accessibilityRole="button">
          {({ pressed }) => (
            <Text style={[styles.undo, pressed && styles.pressed]}>{t('decide.undo')}</Text>
          )}
        </Pressable>
      </View>
    </Animated.View>
  )
}

const useStyles = makeStyles((c) => ({
  list: {
    gap: 10,
  },
  card: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
  },
  doneCard: {
    backgroundColor: c.accentSoft,
    borderColor: c.accent,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  body: {
    flex: 1,
  },
  name: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  sub: {
    color: c.stone,
    fontSize: 13,
    marginTop: 2,
  },
  amount: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  choices: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 12,
  },
  // Icon above the label, so four fit side by side on a narrow phone.
  choice: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: 8,
    paddingHorizontal: 2,
    minHeight: 48,
  },
  choiceText: {
    color: c.ink,
    fontSize: 12,
    fontWeight: '600',
  },
  choiceSaving: {
    borderColor: c.accent,
    backgroundColor: c.accentSoft,
  },
  choiceSpinner: {
    height: 16, // same height as the icon it replaces
    transform: [{ scale: 0.8 }],
  },
  doneIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: {
    color: c.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  doneNote: {
    color: c.stone,
    fontSize: 12,
    marginTop: 2,
  },
  undo: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.6,
  },
}))
