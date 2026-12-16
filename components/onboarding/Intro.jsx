import { useMemo, useRef, useState } from 'react'
import { PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated from 'react-native-reanimated'
import { makeStyles } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { enterFade } from '../../constants/motion'
import { CalendarArt, CardsArt, JarArt, LogoArt } from './IntroArt'

// The slides, in order. The last one ("Let's get started") leads into the questions.
const SLIDES = [
  { key: 'track', Art: CardsArt },
  { key: 'total', Art: JarArt },
  { key: 'remind', Art: CalendarArt },
  { key: 'setup', Art: LogoArt },
]
const LAST = SLIDES.length - 1

const CONTROLS_HEIGHT = 132 // room kept free at the bottom of each slide for dots + button

/**
 * Full-screen intro at the start of onboarding: swipeable slides, each filling the whole
 * screen with artwork and a big title. "Next" moves through them; "Skip" jumps to the last
 * one; the last one's "Let's go" calls `onDone` (on to the questions).
 * `initialPage`: where to start (the last slide when coming back from the questions).
 */
export default function Intro({ initialPage = 0, onDone }) {
  const styles = useStyles()
  const { t } = useT()
  const insets = useSafeAreaInsets()
  const scroller = useRef(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [page, setPage] = useState(initialPage)
  const pageRef = useRef(page)
  pageRef.current = page

  const goTo = (i) => {
    scroller.current?.scrollTo({ x: i * size.width, animated: true })
    setPage(i)
  }
  const next = () => (page === LAST ? onDone() : goTo(page + 1))

  // Phones swipe with touch (the ScrollView pages by itself). Desktop browsers have no
  // touch, so a mouse drag pages the slides there.
  const mouseDrag = useMemo(
    () =>
      Platform.OS !== 'web'
        ? {}
        : PanResponder.create({
            onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
            onPanResponderRelease: (_, g) => {
              if (Math.abs(g.dx) < 40) return
              const target = pageRef.current + (g.dx < 0 ? 1 : -1)
              goTo(Math.min(Math.max(target, 0), LAST))
            },
          }).panHandlers,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [size.width]
  )

  // Artwork size: as wide as the screen allows, but leaving room for the text.
  const artSize = Math.min(size.width - 56, size.height * 0.42, 420)

  return (
    <View
      style={styles.container}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout
        setSize({ width, height })
        // Start on `initialPage` once the width is known.
        requestAnimationFrame(() =>
          scroller.current?.scrollTo({ x: pageRef.current * width, animated: false })
        )
      }}
    >
      {size.width > 0 && (
        <ScrollView
          {...mouseDrag}
          ref={scroller}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          style={StyleSheet.absoluteFill}
          onScroll={(e) => {
            const i = Math.round(e.nativeEvent.contentOffset.x / size.width)
            if (i !== pageRef.current && i >= 0 && i <= LAST) setPage(i)
          }}
        >
          {SLIDES.map(({ key, Art }, i) => {
            const setup = key === 'setup'
            return (
              <View
                key={key}
                style={[
                  styles.slide,
                  {
                    width: size.width,
                    height: size.height,
                    paddingTop: insets.top + 64,
                    paddingBottom: insets.bottom + CONTROLS_HEIGHT,
                  },
                ]}
              >
                <View style={styles.art}>
                  <Art size={artSize} active={i === page} />
                </View>
                {setup ? (
                  // The last slide: just one big line.
                  <Text style={styles.bigTitle}>{t('onboarding.welcome.getStarted')}</Text>
                ) : (
                  <>
                    <Text style={styles.title}>{t(`onboarding.welcome.points.${key}.title`)}</Text>
                    <Text style={styles.text}>{t(`onboarding.welcome.points.${key}.text`)}</Text>
                  </>
                )}
              </View>
            )
          })}
        </ScrollView>
      )}

      {/* Skip, top right (not on the last slide) */}
      <View style={[styles.topBar, { top: insets.top + 12 }]} pointerEvents="box-none">
        {page < LAST && (
          <Pressable
            onPress={() => goTo(LAST)}
            hitSlop={12}
            accessibilityRole="button"
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Text style={styles.skip}>{t('onboarding.skip')}</Text>
          </Pressable>
        )}
      </View>

      {/* Dots and the button, over the bottom of the slides */}
      <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <Pressable
              key={s.key}
              onPress={() => goTo(i)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('onboarding.welcome.slide', { n: i + 1, total: SLIDES.length })}
              accessibilityState={{ selected: i === page }}
            >
              <View style={[styles.dot, i === page && styles.dotActive]} />
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={next}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, page === LAST && styles.buttonLast, pressed && styles.pressed]}
        >
          <Animated.Text
            key={page === LAST ? 'go' : 'next'}
            entering={enterFade()}
            style={[styles.buttonText, page === LAST && styles.buttonTextLast]}
          >
            {page === LAST ? t('onboarding.welcome.cta') : t('onboarding.next')}
          </Animated.Text>
        </Pressable>
      </View>
    </View>
  )
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.ivory,
  },
  slide: {
    backgroundColor: c.ivory,
    paddingHorizontal: 28,
    userSelect: 'none', // web: dragging moves the slides instead of selecting text
    cursor: 'grab',
  },
  art: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 0,
  },
  title: {
    color: c.ink,
    fontSize: 34,
    fontWeight: '800',
    lineHeight: 40,
    marginTop: 24,
  },
  bigTitle: {
    color: c.ink,
    fontSize: 44,
    fontWeight: '900',
    lineHeight: 50,
    marginTop: 24,
  },
  text: {
    color: c.stone,
    fontSize: 17,
    lineHeight: 24,
    marginTop: 10,
  },
  topBar: {
    position: 'absolute',
    right: 24,
    left: 24,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  skip: {
    color: c.stone,
    fontSize: 15,
    fontWeight: '600',
  },
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 28,
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.border,
  },
  dotActive: {
    width: 24,
    backgroundColor: c.accent,
  },
  button: {
    height: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.ink,
  },
  // "Let's go" on the last slide stands out in gold.
  buttonLast: {
    backgroundColor: c.accent,
  },
  buttonText: {
    color: c.ivory,
    fontSize: 17,
    fontWeight: '700',
  },
  buttonTextLast: {
    color: c.hero,
  },
  pressed: {
    opacity: 0.7,
  },
}))
