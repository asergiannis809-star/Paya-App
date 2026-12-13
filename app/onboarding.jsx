import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  PanResponder,
  Platform,
  StyleSheet,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import Animated from 'react-native-reanimated'
import { Timestamp } from 'firebase/firestore'
import Logo from '../components/Logo'
import { PresetLogo } from '../components/SubscriptionAvatar'
import { DateField, FieldLabel } from '../components/FormControls'
import { PRESETS, planLabel, presetById } from '../constants/presets'
import { enterFade, enterFromBelow, enterUp, enterZoom, pageEnter } from '../constants/motion'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import useUserSettings from '../hooks/useUserSettings'
import { CURRENCIES, formatMoney, startOfDay } from '../utils/subscriptions'
import { firestoreErrorMessage, showMessage } from '../utils/feedback'
import { remindersSupported, requestPermission } from '../utils/reminders'

// Steps of onboarding. Reminders are local notifications, so there is no step for them on web.
const STEPS = [
  'welcome',
  'count',
  'currency',
  'subscriptions',
  ...(remindersSupported ? ['reminders'] : []),
  'done',
]

const REMINDER_DAYS = 3 // same default as the Add subscription form

// Answers to "How many subscriptions do you pay for each month?" (saved as the key).
const COUNT_ANSWERS = [
  { key: '1-3', icon: 'leaf-outline' },
  { key: '4-6', icon: 'layers-outline' },
  { key: '7-10', icon: 'albums-outline' },
  { key: '10+', icon: 'flame-outline' },
  { key: 'unsure', icon: 'help-circle-outline' },
]

// Shown once, right after creating an account, before the main pages.
// Nothing is saved until the last step (or Skip), in a single write.
// `preview` (development only, /onboarding-preview): runs without an account and saves nothing.
export default function Onboarding({ preview = false }) {
  const { colors } = useTheme()
  const { t, lang } = useT()
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { settings, completeOnboarding } = useUserSettings()

  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState(1)
  const [currency, setCurrency] = useState(settings.defaultCurrency)
  const [reminders, setReminders] = useState(true)
  const [subscriptionCount, setSubscriptionCount] = useState(null) // a COUNT_ANSWERS key
  // Picked services, in the order they were picked: { presetId, planId, nextDate }
  const [picks, setPicks] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const advanceTimer = useRef(null)
  const indexRef = useRef(index)
  indexRef.current = index
  useEffect(() => () => clearTimeout(advanceTimer.current), [])

  const step = STEPS[index]
  const isLast = index === STEPS.length - 1
  // "Let's go" unlocks once the welcome cards have been swiped to the last one
  // (and stays unlocked when coming back with Back).
  const [welcomeSeen, setWelcomeSeen] = useState(false)
  const locked = step === 'welcome' && !welcomeSeen

  const go = (delta) => {
    setError('')
    setDirection(delta)
    setIndex((i) => Math.min(Math.max(i + delta, 0), STEPS.length - 1))
  }

  const togglePreset = (preset) =>
    setPicks((list) =>
      list.some((p) => p.presetId === preset.id)
        ? list.filter((p) => p.presetId !== preset.id)
        : [...list, { presetId: preset.id, planId: preset.plans[0].id, nextDate: startOfDay(new Date()) }]
    )

  const updatePick = (presetId, changes) =>
    setPicks((list) => list.map((p) => (p.presetId === presetId ? { ...p, ...changes } : p)))

  // Picks with their service and plan looked up.
  const chosen = useMemo(
    () =>
      picks.map((p) => {
        const preset = presetById(p.presetId)
        const plan = preset.plans.find((pl) => pl.id === p.planId) ?? preset.plans[0]
        return { ...p, preset, plan }
      }),
    [picks]
  )
  const monthlyTotal = chosen.reduce((sum, c) => sum + c.plan.price, 0)

  // Picking an answer moves on by itself after a short beat, so the choice is seen.
  const answerCount = (key) => {
    setSubscriptionCount(key)
    clearTimeout(advanceTimer.current)
    advanceTimer.current = setTimeout(() => {
      if (STEPS[indexRef.current] === 'count') go(1)
    }, 350)
  }

  const chooseReminders = async (on) => {
    setReminders(on)
    // Ask for notification permission when the choice is made, so the system prompt
    // makes sense in context. A "no" here only means reminders can't be shown yet.
    if (on) await requestPermission().catch(() => {})
  }

  // `withPicks` false (Skip): keep the choices made so far, but add no subscriptions.
  const finish = async (withPicks = true) => {
    if (saving) return
    setError('')
    setSaving(true)
    const save = preview ? previewSave : completeOnboarding
    try {
      await save({
        settings: { defaultCurrency: currency, remindersEnabled: reminders },
        answers: { subscriptionCount },
        subscriptions: withPicks
          ? chosen.map(({ preset, plan, nextDate }) => ({
              // Same fields the Add subscription form saves (prices are in EUR there too).
              name: preset.name,
              price: plan.price,
              currency: 'EUR',
              cycle: 'monthly',
              customDays: null,
              firstPaymentDate: Timestamp.fromDate(startOfDay(nextDate)),
              category: preset.category,
              paymentMethod: null,
              trialEndsAt: null,
              notes: '',
              reminder: { enabled: true, daysBefore: REMINDER_DAYS },
              presetId: preset.id,
            }))
          : [],
      })
      // The root layout now sees onboarding as done and opens Home.
      if (preview) {
        // Start over, so the flow can be run again.
        setSaving(false)
        setDirection(-1)
        setIndex(0)
        setPicks([])
        setSubscriptionCount(null)
        setWelcomeSeen(false)
      }
    } catch (err) {
      console.warn('Failed to finish onboarding', err?.code, err?.message)
      setError(firestoreErrorMessage(err, 'save'))
      setSaving(false)
    }
  }

  const primaryLabel = {
    welcome: t('onboarding.welcome.cta'),
    subscriptions: picks.length ? t('onboarding.continue') : t('onboarding.subscriptions.later'),
    done: t('onboarding.done.cta'),
  }[step] ?? t('onboarding.continue')

  return (
    // Insets keep the top bar clear of the notch/status bar and the button clear of the
    // home indicator; the extra padding gives room on devices (and web) with no insets.
    <View
      style={[
        styles.container,
        { paddingLeft: insets.left, paddingRight: insets.right },
      ]}
    >
      {/* Top bar: back, progress, skip */}
      <View style={[styles.topBar, { marginTop: insets.top + 12 }]}>
        <View style={styles.topSide}>
          {index > 0 && !saving && (
            <Pressable
              onPress={() => go(-1)}
              accessibilityRole="button"
              accessibilityLabel={t('onboarding.back')}
              hitSlop={12}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
          )}
        </View>

        <View
          style={styles.progress}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 1, max: STEPS.length, now: index + 1 }}
        >
          {STEPS.map((s, i) => (
            <View key={s} style={[styles.progressDot, i <= index && styles.progressDotActive]} />
          ))}
        </View>

        <View style={[styles.topSide, styles.topSideRight]}>
          {!isLast && (
            <Pressable
              onPress={() => finish(false)}
              disabled={saving}
              accessibilityRole="button"
              hitSlop={12}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Text style={styles.skip}>{t('onboarding.skip')}</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Welcome fills the screen exactly (its carousel takes the free height), so it doesn't
          scroll; the other steps scroll when their content is taller than the screen. */}
      <Body welcome={step === 'welcome'}>
        {/* Keyed by step: each step slides in from the side it comes from. */}
        <Animated.View
          key={step}
          entering={index === 0 && direction > 0 ? enterFade() : pageEnter(direction)}
          style={styles.stepWrap}
        >
          {step === 'welcome' && <WelcomeStep onReachEnd={() => setWelcomeSeen(true)} />}

          {step === 'count' && (
            <>
              <StepHeader icon="repeat-outline" title={t('onboarding.count.title')} text={t('onboarding.count.text')} />
              <View style={styles.list}>
                {COUNT_ANSWERS.map((a, i) => {
                  const active = a.key === subscriptionCount
                  return (
                    <Animated.View key={a.key} entering={enterUp(i + 1)}>
                      <Pressable
                        onPress={() => answerCount(a.key)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
                      >
                        <View style={[styles.symbol, active && styles.symbolActive]}>
                          <Ionicons name={a.icon} size={20} color={active ? colors.ivory : colors.ink} />
                        </View>
                        <View style={styles.optionBody}>
                          <Text style={styles.optionTitle}>{t(`onboarding.count.answers.${a.key}`)}</Text>
                        </View>
                        <Radio active={active} />
                      </Pressable>
                    </Animated.View>
                  )
                })}
              </View>
            </>
          )}

          {step === 'currency' && (
            <>
              <StepHeader icon="cash-outline" title={t('onboarding.currency.title')} text={t('onboarding.currency.text')} />
              <View style={styles.list}>
                {CURRENCIES.map((c, i) => {
                  const active = c.code === currency
                  return (
                    <Animated.View key={c.code} entering={enterUp(i + 1)}>
                      <Pressable
                        onPress={() => setCurrency(c.code)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
                      >
                        <View style={[styles.symbol, active && styles.symbolActive]}>
                          <Text style={[styles.symbolText, active && styles.symbolTextActive]}>
                            {c.symbol.trim()}
                          </Text>
                        </View>
                        <View style={styles.optionBody}>
                          <Text style={styles.optionTitle}>{t(`onboarding.currency.names.${c.code}`)}</Text>
                          <Text style={styles.optionSub}>{c.code}</Text>
                        </View>
                        <Radio active={active} />
                      </Pressable>
                    </Animated.View>
                  )
                })}
              </View>
              <Text style={styles.hint}>{t('onboarding.changeLater')}</Text>
            </>
          )}

          {step === 'subscriptions' && (
            <>
              <StepHeader icon="albums-outline" title={t('onboarding.subscriptions.title')} text={t('onboarding.subscriptions.text')} />
              <View style={styles.grid}>
                {PRESETS.map((preset) => {
                  const active = picks.some((p) => p.presetId === preset.id)
                  return (
                    <Pressable
                      key={preset.id}
                      onPress={() => togglePreset(preset)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: active }}
                      accessibilityLabel={preset.name}
                      style={({ pressed }) => [styles.tile, active && styles.tileActive, pressed && styles.pressed]}
                    >
                      <PresetLogo preset={preset} size={44} radius={12} />
                      <Text style={[styles.tileName, active && styles.tileNameActive]} numberOfLines={2}>
                        {preset.name}
                      </Text>
                      {active && (
                        <Animated.View entering={enterZoom()} style={styles.tileCheck}>
                          <Ionicons name="checkmark" size={12} color={colors.ivory} />
                        </Animated.View>
                      )}
                    </Pressable>
                  )
                })}
              </View>

              {chosen.length > 0 && (
                <View style={styles.picks}>
                  <FieldLabel>{t('onboarding.subscriptions.yourPicks')}</FieldLabel>
                  {chosen.map(({ preset, plan, nextDate }) => (
                    <Animated.View key={preset.id} entering={enterUp(0)} style={styles.pickCard}>
                      <View style={styles.pickHeader}>
                        <PresetLogo preset={preset} size={36} radius={10} />
                        <Text style={styles.pickName} numberOfLines={1}>{preset.name}</Text>
                        <Text style={styles.pickPrice}>{formatMoney(plan.price, 'EUR')}</Text>
                      </View>

                      {preset.plans.length > 1 && (
                        <View style={styles.chips}>
                          {preset.plans.map((pl) => {
                            const active = pl.id === plan.id
                            return (
                              <Pressable
                                key={pl.id}
                                onPress={() => updatePick(preset.id, { planId: pl.id })}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: active }}
                                style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                              >
                                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                                  {planLabel(pl, lang)}
                                </Text>
                              </Pressable>
                            )
                          })}
                        </View>
                      )}

                      <Text style={styles.pickLabel}>{t('onboarding.subscriptions.nextPayment')}</Text>
                      <DateField
                        value={nextDate}
                        minimumDate={startOfDay(new Date())}
                        title={t('onboarding.subscriptions.nextPayment')}
                        onChange={(d) => d && updatePick(preset.id, { nextDate: d })}
                      />
                    </Animated.View>
                  ))}
                  <Text style={styles.hint}>{t('form.typicalPrice')}</Text>
                </View>
              )}
            </>
          )}

          {step === 'reminders' && (
            <>
              <StepHeader icon="notifications-outline" title={t('onboarding.reminders.title')} text={t('onboarding.reminders.text', { days: REMINDER_DAYS })} />
              <View style={styles.list}>
                {[true, false].map((on, i) => {
                  const active = reminders === on
                  return (
                    <Animated.View key={String(on)} entering={enterUp(i + 1)}>
                      <Pressable
                        onPress={() => chooseReminders(on)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
                      >
                        <Ionicons
                          name={on ? 'notifications' : 'notifications-off-outline'}
                          size={22}
                          color={colors.ink}
                          style={styles.optionIcon}
                        />
                        <View style={styles.optionBody}>
                          <Text style={styles.optionTitle}>
                            {t(on ? 'onboarding.reminders.yes' : 'onboarding.reminders.no')}
                          </Text>
                          <Text style={styles.optionSub}>
                            {t(on ? 'onboarding.reminders.yesSub' : 'onboarding.reminders.noSub')}
                          </Text>
                        </View>
                        <Radio active={active} />
                      </Pressable>
                    </Animated.View>
                  )
                })}
              </View>
              <Text style={styles.hint}>{t('onboarding.changeLater')}</Text>
            </>
          )}

          {step === 'done' && (
            <View style={styles.center}>
              <Animated.View entering={enterZoom()} style={styles.doneBadge}>
                <Ionicons name="checkmark" size={40} color={colors.heroText} />
              </Animated.View>
              <Animated.Text entering={enterUp(1)} style={[styles.bigTitle, styles.centerText]}>
                {t('onboarding.done.title')}
              </Animated.Text>
              <Animated.Text entering={enterUp(2)} style={[styles.lead, styles.centerText]}>
                {chosen.length
                  ? t('onboarding.done.summary', { count: chosen.length, total: formatMoney(monthlyTotal, 'EUR') })
                  : t('onboarding.done.empty')}
              </Animated.Text>
              {chosen.length > 0 && (
                <Animated.View entering={enterUp(3)} style={styles.doneLogos}>
                  {chosen.map(({ preset }) => (
                    <PresetLogo key={preset.id} preset={preset} size={40} radius={12} />
                  ))}
                </Animated.View>
              )}
            </View>
          )}
        </Animated.View>
      </Body>

      {/* Bottom button */}
      <Animated.View
        entering={enterFromBelow(300)}
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]}
      >
        {!!error && (
          <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text>
        )}
        {locked && (
          <Animated.Text entering={enterFade()} style={styles.lockHint}>
            {t('onboarding.welcome.swipeHint')}
          </Animated.Text>
        )}
        <Pressable
          onPress={() => (isLast ? finish() : go(1))}
          disabled={saving || locked}
          accessibilityRole="button"
          accessibilityState={{ disabled: saving || locked }}
          style={({ pressed }) => [
            styles.button,
            locked && styles.buttonLocked,
            (pressed || saving) && styles.pressed,
          ]}
        >
          {saving ? (
            <ActivityIndicator color={colors.ivory} />
          ) : (
            <Text style={styles.buttonText}>{primaryLabel}</Text>
          )}
        </Pressable>
      </Animated.View>
    </View>
  )
}

function Body({ welcome, children }) {
  const styles = useStyles()
  if (welcome) return <View style={[styles.content, styles.fill]}>{children}</View>
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  )
}

// Preview mode: show what would be saved instead of saving it.
async function previewSave(payload) {
  await new Promise((r) => setTimeout(r, 600)) // feel the busy state
  console.log('[onboarding preview] would save:', JSON.stringify(payload, null, 2))
  showMessage(
    'Preview finished',
    `Nothing was saved.\n\nAnswers: ${JSON.stringify(payload.answers)}\nSettings: ${JSON.stringify(payload.settings)}\nSubscriptions: ${payload.subscriptions.map((s) => s.name).join(', ') || 'none'}`
  )
}

// `onReachEnd`: called once the last card has been shown.
function WelcomeStep({ onReachEnd }) {
  const { colors } = useTheme()
  const { t } = useT()
  const styles = useStyles()
  const points = [
    { icon: 'wallet-outline', key: 'track' },
    { icon: 'stats-chart-outline', key: 'total' },
    { icon: 'notifications-outline', key: 'remind' },
  ]
  return (
    <View style={styles.fill}>
      <Animated.View entering={enterZoom()} style={styles.welcomeLogo}>
        <Logo size={80} />
      </Animated.View>
      <Animated.Text entering={enterUp(1)} style={[styles.bigTitle, styles.centerText]}>
        {t('onboarding.welcome.title')}
      </Animated.Text>
      <Animated.Text entering={enterUp(2)} style={[styles.lead, styles.centerText]}>
        {t('onboarding.welcome.text')}
      </Animated.Text>
      {/* The carousel takes all the height left between the title and the button. */}
      <Animated.View entering={enterUp(3)} style={styles.fill}>
        <Carousel
          items={points}
          onReachEnd={onReachEnd}
          renderItem={(p) => (
            <View style={styles.slide}>
              <View style={styles.slideIcon}>
                <Ionicons name={p.icon} size={40} color={colors.accent} />
              </View>
              <Text style={styles.slideTitle}>{t(`onboarding.welcome.points.${p.key}.title`)}</Text>
              <Text style={styles.slideText}>{t(`onboarding.welcome.points.${p.key}.text`)}</Text>
            </View>
          )}
        />
      </Animated.View>
    </View>
  )
}

// Horizontal, swipeable cards with page dots, filling the height it is given.
// `onReachEnd` is called when the last card is shown (by swiping or tapping a dot).
function Carousel({ items, renderItem, onReachEnd }) {
  const styles = useStyles()
  const { t } = useT()
  const scroller = useRef(null)
  const [width, setWidth] = useState(0)
  const [height, setHeight] = useState(0) // of the scrolling area; each page fills it
  const [page, setPage] = useState(0)

  const show = (i) => {
    setPage(i)
    if (i === items.length - 1) onReachEnd?.()
  }

  const goTo = (i) => {
    scroller.current?.scrollTo({ x: i * width, animated: true })
    show(i)
  }

  // Phones swipe with touch (the ScrollView pages by itself). Desktop browsers have no
  // touch, so a mouse drag pages the cards there.
  const pageRef = useRef(page)
  pageRef.current = page
  const mouseDrag = useMemo(
    () =>
      Platform.OS !== 'web'
        ? {}
        : PanResponder.create({
            onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
            onPanResponderRelease: (_, g) => {
              if (Math.abs(g.dx) < 40) return
              const next = pageRef.current + (g.dx < 0 ? 1 : -1)
              goTo(Math.min(Math.max(next, 0), items.length - 1))
            },
          }).panHandlers,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [width, items.length]
  )

  return (
    <View style={styles.fill}>
      {/* This box takes the free height; the cards are laid over it (absolutely), so their
          size never feeds back into the measurement. */}
      <View
        style={styles.fill}
        onLayout={(e) => {
          setWidth(e.nativeEvent.layout.width)
          setHeight(e.nativeEvent.layout.height)
        }}
      >
        <ScrollView
          {...mouseDrag}
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          style={StyleSheet.absoluteFill}
          onScroll={(e) => {
            if (!width) return
            const i = Math.round(e.nativeEvent.contentOffset.x / width)
            if (i !== pageRef.current && i >= 0 && i < items.length) show(i)
          }}
        >
          {items.map((item) => (
            <View key={item.key} style={[styles.carouselPage, { width, height }]}>
              {renderItem(item)}
            </View>
          ))}
        </ScrollView>
      </View>

      <View style={styles.dots}>
        {items.map((item, i) => (
          <Pressable
            key={item.key}
            onPress={() => goTo(i)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('onboarding.welcome.slide', { n: i + 1, total: items.length })}
            accessibilityState={{ selected: i === page }}
          >
            <View style={[styles.dot, i === page && styles.dotActive]} />
          </Pressable>
        ))}
      </View>
    </View>
  )
}

function StepHeader({ icon, title, text }) {
  const { colors } = useTheme()
  const styles = useStyles()
  return (
    <View style={styles.stepHeader}>
      <Animated.View entering={enterZoom()} style={styles.stepIcon}>
        <Ionicons name={icon} size={24} color={colors.accent} />
      </Animated.View>
      <Text style={styles.bigTitle}>{title}</Text>
      <Text style={styles.lead}>{text}</Text>
    </View>
  )
}

function Radio({ active }) {
  const styles = useStyles()
  return (
    <View style={[styles.radio, active && styles.radioActive]}>
      {active && <View style={styles.radioDot} />}
    </View>
  )
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.ivory,
  },
  pressed: {
    opacity: 0.7,
  },

  // Top bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    height: 44,
  },
  topSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  topSideRight: {
    justifyContent: 'flex-end',
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
  },
  progress: {
    flexDirection: 'row',
    gap: 6,
  },
  progressDot: {
    width: 18,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.border,
  },
  progressDotActive: {
    backgroundColor: c.ink,
  },
  skip: {
    color: c.stone,
    fontSize: 15,
    fontWeight: '600',
  },

  // Content
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 24,
  },
  center: {
    flexGrow: 1,
    alignItems: 'center',
    paddingTop: 48,
  },
  centerText: {
    textAlign: 'center',
  },
  bigTitle: {
    color: c.ink,
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'left',
  },
  lead: {
    color: c.stone,
    fontSize: 16,
    lineHeight: 22,
    marginTop: 8,
  },
  hint: {
    color: c.stone,
    fontSize: 13,
    marginTop: 14,
  },

  // Welcome
  welcomeLogo: {
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 20,
  },
  // Welcome carousel
  fill: {
    flex: 1,
    minHeight: 0, // web: let it shrink to the space it is given instead of its content's height
  },
  stepWrap: {
    flexGrow: 1,
  },
  carouselPage: {
    paddingTop: 24,
    paddingHorizontal: 2, // keeps the card border visible at the page edges
  },
  slide: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 24,
    paddingVertical: 32,
    paddingHorizontal: 24,
    userSelect: 'none', // web: dragging moves the cards instead of selecting text
    cursor: 'grab',
  },
  slideIcon: {
    width: 88,
    height: 88,
    borderRadius: 26,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  slideTitle: {
    color: c.ink,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  slideText: {
    color: c.stone,
    fontSize: 16,
    lineHeight: 22,
    marginTop: 8,
    textAlign: 'center',
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.border,
  },
  dotActive: {
    width: 22,
    backgroundColor: c.ink,
  },

  // Step header
  stepHeader: {
    marginBottom: 24,
  },
  stepIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },

  // Options (currency, reminders)
  list: {
    gap: 10,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderWidth: 1.5,
    borderColor: c.border,
    borderRadius: 16,
    padding: 14,
    minHeight: 68,
  },
  optionActive: {
    borderColor: c.ink,
  },
  optionIcon: {
    marginRight: 14,
  },
  optionBody: {
    flex: 1,
  },
  optionTitle: {
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  optionSub: {
    color: c.stone,
    fontSize: 13,
    marginTop: 2,
  },
  symbol: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.ivory,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  symbolActive: {
    backgroundColor: c.ink,
  },
  symbolText: {
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  symbolTextActive: {
    color: c.ivory,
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

  // Services grid
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    width: '31%',
    flexGrow: 1,
    maxWidth: '32%',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 6,
    backgroundColor: c.card,
    borderWidth: 1.5,
    borderColor: c.border,
    borderRadius: 14,
  },
  tileActive: {
    borderColor: c.ink,
  },
  tileName: {
    color: c.stone,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  tileNameActive: {
    color: c.ink,
    fontWeight: '700',
  },
  tileCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: c.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Picked services
  picks: {
    marginTop: 28,
  },
  pickCard: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  pickHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pickName: {
    flex: 1,
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  pickPrice: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  pickLabel: {
    color: c.stone,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: 14,
    marginBottom: 6,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.ivory,
  },
  chipActive: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
  chipText: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextActive: {
    color: c.ivory,
  },

  // Done
  doneBadge: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: c.hero,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  doneLogos: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 24,
  },

  // Footer
  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
    backgroundColor: c.ivory,
  },
  error: {
    color: c.error,
    fontSize: 14,
    marginBottom: 10,
    textAlign: 'center',
  },
  button: {
    backgroundColor: c.ink,
    borderRadius: 12,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLocked: {
    opacity: 0.3,
  },
  lockHint: {
    color: c.stone,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 10,
  },
  buttonText: {
    color: c.ivory,
    fontSize: 17,
    fontWeight: '700',
  },
}))
