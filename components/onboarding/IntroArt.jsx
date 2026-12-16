import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Ellipse, G, Rect, Text as SvgText } from 'react-native-svg'
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  Keyframe,
  ZoomIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import Ionicons from '@expo/vector-icons/Ionicons'
import MoneyJar from '../MoneyJar'
import Logo from '../Logo'
import { useTheme } from '../../context/ThemeContext'

// Animated artwork for the onboarding intro slides, drawn in code so it stays sharp at any
// size and follows the theme. Every drawing shares one 260 × 220 canvas, so the slides line
// up; `size` is the drawing's width on screen.
//
// Each slide's art is mounted when its slide is shown (`active`), so its pieces animate in
// every time: they fade, slide or pop in one after another, and a few keep moving gently
// (coins float, the payment day pulses, the bell wiggles, the logo's glow breathes).
// The pieces are separate Views (not animated SVG props), which works the same on web.
// Reanimated follows the phone's "Reduce motion" setting.

const VIEW_W = 260
const VIEW_H = 220

const box = (size) => ({ width: size, height: (size * VIEW_H) / VIEW_W })

// ---------- Building blocks ----------

// A full-canvas SVG layer that animates in with `entering`.
function Layer({ size, entering, children }) {
  return (
    <Animated.View entering={entering} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg {...box(size)} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
        {children}
      </Svg>
    </Animated.View>
  )
}

// A small piece of the canvas (centre cx, cy; w × h canvas units) in its own View, so it
// can move, scale or rotate around its own centre. Children are drawn in canvas units.
function Spot({ size, cx, cy, w, h, entering, loopStyle, children }) {
  const s = size / VIEW_W
  return (
    <Animated.View
      entering={entering}
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (cx - w / 2) * s,
        top: (cy - h / 2) * s,
        width: w * s,
        height: h * s,
      }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, loopStyle]}>
        <Svg width={w * s} height={h * s} viewBox={`${cx - w / 2} ${cy - h / 2} ${w} ${h}`}>
          {children}
        </Svg>
      </Animated.View>
    </Animated.View>
  )
}

// 0 → 1 → 0 … forever, eased (for floating, pulsing, wiggling).
function useLoop(duration, delay = 0) {
  const v = useSharedValue(0)
  useEffect(() => {
    v.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true)
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return v
}

// A gold coin with a € on it (canvas units).
function Coin({ cx, cy, r, c }) {
  return (
    <G>
      <Circle cx={cx} cy={cy + r * 0.18} r={r} fill={c.coinEdge} />
      <Circle cx={cx} cy={cy} r={r} fill={c.coinFace} />
      <Circle cx={cx} cy={cy} r={r * 0.72} fill="none" stroke={c.coinEdge} strokeWidth={1.5} />
      <SvgText
        x={cx}
        y={cy + r * 0.36}
        fontSize={r * 1.05}
        fontWeight="800"
        fill={c.coinEdge}
        textAnchor="middle"
      >
        €
      </SvgText>
    </G>
  )
}

// A coin that pops in after `delay` ms, then floats up and down.
function FloatingCoin({ size, cx, cy, r, delay = 0, drift = 6 }) {
  const { colors: c } = useTheme()
  const t = useLoop(1600 + r * 40, delay)
  const float = useAnimatedStyle(() => ({
    transform: [{ translateY: -drift * t.value * (size / VIEW_W) }, { rotate: `${t.value * 8 - 4}deg` }],
  }))
  return (
    <Spot
      size={size}
      cx={cx}
      cy={cy + r * 0.1}
      w={r * 2.4}
      h={r * 2.6}
      entering={ZoomIn.duration(400).delay(delay)}
      loopStyle={float}
    >
      <Coin cx={cx} cy={cy} r={r} c={c} />
    </Spot>
  )
}

// One row on a card: a round "logo" and two text lines (the price pill is animated apart).
function CardRow({ y, color, c }) {
  return (
    <G>
      <Circle cx={62} cy={y} r={15} fill={color} />
      <Rect x={88} y={y - 11} width={74} height={9} rx={4.5} fill={c.ink} opacity={0.85} />
      <Rect x={88} y={y + 4} width={48} height={7} rx={3.5} fill={c.stone} opacity={0.6} />
    </G>
  )
}

// ---------- Slides ----------

// Slide 1: a stack of cards (subscriptions, bills, expenses) with coins around them.
// The cards slide in from the sides and below, the rows fade in, the prices pop.
export function CardsArt({ size, active }) {
  const { colors: c } = useTheme()
  if (!active) return <View style={box(size)} />
  return (
    <View style={box(size)}>
      <Layer size={size} entering={FadeInLeft.duration(450)}>
        <G transform="rotate(-9 130 110)">
          <Rect x={44} y={36} width={176} height={112} rx={18} fill={c.border} />
          <Circle cx={74} cy={64} r={11} fill={c.stone} opacity={0.3} />
          <Rect x={94} y={58} width={70} height={8} rx={4} fill={c.stone} opacity={0.3} />
        </G>
      </Layer>
      <Layer size={size} entering={FadeInRight.duration(450).delay(120)}>
        <G transform="rotate(5 130 110)">
          <Rect x={40} y={52} width={180} height={112} rx={18} fill={c.card} stroke={c.border} strokeWidth={1.5} />
        </G>
      </Layer>
      <Layer size={size} entering={FadeInDown.duration(500).delay(240)}>
        <Rect x={30} y={78} width={200} height={118} rx={20} fill={c.card} stroke={c.border} strokeWidth={1.5} />
        <Rect x={50} y={136} width={160} height={1.5} fill={c.border} />
      </Layer>
      <Layer size={size} entering={FadeIn.duration(350).delay(520)}>
        <CardRow y={112} color="#E50914" c={c} />
      </Layer>
      <Layer size={size} entering={FadeIn.duration(350).delay(660)}>
        <CardRow y={162} color="#1DB954" c={c} />
      </Layer>
      <Spot size={size} cx={196} cy={112} w={44} h={24} entering={ZoomIn.duration(300).delay(760)}>
        <Rect x={176} y={102} width={40} height={20} rx={10} fill={c.accent} />
      </Spot>
      <Spot size={size} cx={196} cy={162} w={44} h={24} entering={ZoomIn.duration(300).delay(880)}>
        <Rect x={176} y={152} width={40} height={20} rx={10} fill={c.accent} />
      </Spot>
      <FloatingCoin size={size} cx={222} cy={44} r={17} delay={950} />
      <FloatingCoin size={size} cx={34} cy={34} r={11} delay={1080} drift={4} />
    </View>
  )
}

// Slide 2: the Home jar itself, filling up with coins, with a couple of coins floating by.
export function JarArt({ size, active }) {
  if (!active) return <View style={box(size)} />
  return (
    <View style={[box(size), styles.center]}>
      <MoneyJar width={size * 0.56} fill={0.72} sound={false} />
      <FloatingCoin size={size} cx={52} cy={60} r={12} delay={600} />
      <FloatingCoin size={size} cx={212} cy={150} r={15} delay={900} drift={5} />
    </View>
  )
}

// Slide 3: a calendar with a payment day marked, and a reminder bell.
// The calendar rises in, the days fade in, the payment day pops and pulses, the bell rings.
export function CalendarArt({ size, active }) {
  const { colors: c } = useTheme()
  const pulse = useLoop(900, 900)
  const ring = useLoop(260, 1200)
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.value * 0.14 }] }))
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${ring.value * 24 - 12}deg` }] }))
  if (!active) return <View style={box(size)} />

  const s = size / VIEW_W
  const dayX = (col) => 60 + col * 23.3
  const dayY = (row) => 110 + row * 26
  return (
    <View style={box(size)}>
      <Layer size={size} entering={FadeInDown.duration(500)}>
        <Rect x={36} y={44} width={188} height={164} rx={20} fill={c.card} stroke={c.border} strokeWidth={1.5} />
        <Rect x={36} y={44} width={188} height={44} rx={20} fill={c.accent} />
        <Rect x={36} y={68} width={188} height={20} fill={c.accent} />
        <Rect x={80} y={32} width={10} height={26} rx={5} fill={c.ink} />
        <Rect x={170} y={32} width={10} height={26} rx={5} fill={c.ink} />
      </Layer>
      {/* Days, a row at a time */}
      {[0, 1, 2, 3].map((row) => (
        <Layer key={row} size={size} entering={FadeIn.duration(300).delay(300 + row * 90)}>
          {Array.from({ length: 7 }).map((_, col) =>
            (row === 1 && col === 4) || (row === 2 && col === 1) ? null : (
              <Circle key={col} cx={dayX(col)} cy={dayY(row)} r={4.5} fill={c.stone} opacity={0.45} />
            )
          )}
        </Layer>
      ))}
      {/* Today */}
      <Spot size={size} cx={dayX(1)} cy={dayY(2)} w={26} h={26} entering={ZoomIn.duration(300).delay(650)}>
        <Circle cx={dayX(1)} cy={dayY(2)} r={11} fill="none" stroke={c.ink} strokeWidth={2} />
      </Spot>
      {/* The payment day: pops in, then pulses */}
      <Spot
        size={size}
        cx={dayX(4)}
        cy={dayY(1)}
        w={30}
        h={30}
        entering={ZoomIn.duration(350).delay(750)}
        loopStyle={pulseStyle}
      >
        <Circle cx={dayX(4)} cy={dayY(1)} r={12} fill={c.accent} />
        <Circle cx={dayX(4)} cy={dayY(1)} r={4.5} fill={c.ink} />
      </Spot>
      {/* The bell: pops in, then rings (wiggles) */}
      <Animated.View
        entering={ZoomIn.duration(350).delay(950)}
        pointerEvents="none"
        style={[
          styles.bell,
          { left: (218 - 27) * s, top: (48 - 27) * s, width: 54 * s, height: 54 * s, borderRadius: 27 * s },
          { backgroundColor: c.ivory },
        ]}
      >
        <View style={[styles.bellInner, { width: 46 * s, height: 46 * s, borderRadius: 23 * s }]}>
          <Animated.View style={ringStyle}>
            <Ionicons name="notifications" size={24 * s} color="#FFFFFF" />
          </Animated.View>
        </View>
      </Animated.View>
    </View>
  )
}

// Slide 4 ("Let's get started"): the logo on a soft gold glow that breathes, coins around.
export function LogoArt({ size, active }) {
  const { colors: c } = useTheme()
  const breathe = useLoop(1800)
  const glowStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + breathe.value * 0.07 }] }))
  if (!active) return <View style={box(size)} />
  return (
    <View style={[box(size), styles.center]}>
      <Spot size={size} cx={130} cy={110} w={212} h={212} entering={FadeIn.duration(600)} loopStyle={glowStyle}>
        <Ellipse cx={130} cy={110} rx={104} ry={104} fill={c.accent} opacity={0.08} />
        <Ellipse cx={130} cy={110} rx={78} ry={78} fill={c.accent} opacity={0.12} />
      </Spot>
      <Animated.View entering={ZoomIn.duration(450).delay(150)}>
        <Logo size={size * 0.42} />
      </Animated.View>
      <FloatingCoin size={size} cx={42} cy={58} r={12} delay={450} />
      <FloatingCoin size={size} cx={222} cy={170} r={15} delay={600} drift={5} />
    </View>
  )
}

// A slow, endless 0 → 1 turn (linear), for the start screen's orbit ring.
function useSpin(duration) {
  const v = useSharedValue(0)
  useEffect(() => {
    v.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return v
}

// The logo lands: fades in from slightly small (never from nothing), strong ease-out.
const logoLand = (delay) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.86 }] },
    100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.bezier(0.23, 1, 0.32, 1) },
  })
    .duration(650)
    .delay(delay)

// Start screen hero: the logo on a breathing gold glow, a dashed orbit ring turning slowly,
// and coins that pop in one after another, then float. With "Reduce motion" on, the pieces
// still fade in but nothing keeps moving.
export function StartArt({ size }) {
  const { colors: c } = useTheme()
  const reduced = useReducedMotion()
  const breathe = useLoop(2400)
  const spin = useSpin(30000)
  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduced ? 1 : 1 + breathe.value * 0.06 }],
    opacity: reduced ? 1 : 0.85 + breathe.value * 0.15,
  }))
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: reduced ? '0deg' : `${spin.value * 360}deg` }],
  }))

  return (
    <View style={[box(size), styles.center]}>
      <Spot size={size} cx={130} cy={110} w={220} h={220} entering={FadeIn.duration(800)} loopStyle={glowStyle}>
        <Circle cx={130} cy={110} r={108} fill={c.accent} opacity={0.07} />
        <Circle cx={130} cy={110} r={84} fill={c.accent} opacity={0.11} />
        <Circle cx={130} cy={110} r={62} fill={c.accent} opacity={0.14} />
      </Spot>
      <Spot size={size} cx={130} cy={110} w={220} h={220} entering={FadeIn.duration(900).delay(250)} loopStyle={ringStyle}>
        <Circle
          cx={130}
          cy={110}
          r={98}
          fill="none"
          stroke={c.coinEdge}
          strokeOpacity={0.35}
          strokeWidth={1.2}
          strokeDasharray="2 7"
          strokeLinecap="round"
        />
        <Circle cx={130} cy={12} r={3.2} fill={c.accent} />
        <Circle cx={228} cy={110} r={2.2} fill={c.accent} opacity={0.7} />
      </Spot>
      <Animated.View entering={logoLand(120)}>
        <Logo size={size * 0.44} />
      </Animated.View>
      <FloatingCoin size={size} cx={44} cy={52} r={13} delay={480} />
      <FloatingCoin size={size} cx={224} cy={64} r={10} delay={580} drift={5} />
      <FloatingCoin size={size} cx={216} cy={176} r={16} delay={680} drift={4} />
      <FloatingCoin size={size} cx={52} cy={170} r={9} delay={780} drift={6} />
    </View>
  )
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bell: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellInner: {
    backgroundColor: '#D9534F',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
