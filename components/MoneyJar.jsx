import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Pressable, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Svg, { ClipPath, Defs, Ellipse, G, Path, Rect } from 'react-native-svg'
import { useTheme } from '../context/ThemeContext'
import { playClink, playLoseClink } from '../utils/sounds'

// Square-ish jar drawn in a 100 × 110 box: short neck, quick shoulders, straight sides and
// gently rounded bottom corners. The body (below the neck) is what fills up.
const VIEW_W = 100
const VIEW_H = 110
const BODY =
  'M28 14 L28 20 C17 21 12 24 12 31 L12 96 C12 102 16 106 22 106 L78 106 C84 106 88 102 88 96 L88 31 C88 24 83 21 72 20 L72 14 Z'
const FILL_TOP = 20 // where the jar counts as full (bottom of the neck)
const FILL_BOTTOM = 106

// ---- The coin pile ----
// Flat coins seen slightly from above, in loosely staggered layers. The layout is made once
// with a fixed seed, so the pile looks the same every time.
const COIN_THICKNESS = 2.6

const seededRandom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const COINS = (() => {
  const rnd = seededRandom(7)
  const coins = []
  for (let row = 0, y = 101.5; y > FILL_TOP - 5; row += 1, y -= 4.7) {
    for (let x = 14 + (row % 2 ? 9 : 0); x < 92; x += 17.5 + rnd() * 2) {
      // Messy on purpose: every coin is tilted a little, and about 1 in 5 lies properly
      // askew, so the pile looks like coins dropped in rather than neat rows.
      const askew = rnd() < 0.2
      const coin = {
        id: coins.length, // React key (not called `key`: the coin's fields are spread into <Coin>)
        x: x + (rnd() - 0.5) * 6,
        y: y + (rnd() - 0.5) * 2.8,
        rx: 9.2 + rnd() * 1.6,
        ry: 3.2 + rnd() * 0.7,
        rotate: (rnd() - 0.5) * (askew ? 70 : 28), // degrees
      }
      // The fill level at which this coin joins the pile. At fill level L the top of the pile
      // is at FILL_BOTTOM - L × (jar height) + 5d², a gentle mound that's higher in the middle.
      const d = (coin.x - 50) / 38
      coin.joinsAt = Math.max(0, (FILL_BOTTOM + 5 * d * d - coin.y) / (FILL_BOTTOM - FILL_TOP))
      coins.push(coin)
    }
  }
  return coins // bottom layers first, so higher coins are drawn on top
})()

// ---- Animation timing ----
// The pile builds over FILL_MS; each coin then takes DROP_MS to fall into place. It fades
// in during the first FADE_PART of its fall (a quick, subtle fade), then just drops.
const FILL_MS = 1100
const DROP_MS = 450
const FADE_PART = 0.3 // ≈ 135 ms
const DROP_HEIGHT = 14 // how far above its spot a coin starts falling (jar units)
const easeOutCubic = (u) => 1 - (1 - u) ** 3
// Inverse of easeOutCubic: at what point of the fill a given level is reached.
const fillTimeFor = (fraction) => 1 - Math.cbrt(1 - Math.min(1, Math.max(0, fraction)))

// One coin: its rim (the thickness, seen below the face), the face, and a small shine,
// tilted by `rotate` degrees around its centre. `drop` (0–1) is how far through its fall
// it is: 0 = just appearing above its spot, 1 = landed. `dx`, `dy`, `spin`: how far the
// coin is knocked about while the jar is shaken.
const Coin = memo(function Coin({ x, y, rx, ry, rotate = 0, drop = 1, dx = 0, dy = 0, spin = 0, face, edge, shine }) {
  const t = COIN_THICKNESS
  const fall = DROP_HEIGHT * (1 - easeOutCubic(drop)) // eases to a gentle landing
  const shiftY = dy - fall
  const angle = rotate + spin
  const transform =
    (Math.abs(dx) > 0.01 || Math.abs(shiftY) > 0.01 ? `translate(${dx.toFixed(2)} ${shiftY.toFixed(2)}) ` : '') +
    (angle ? `rotate(${angle.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})` : '')
  return (
    <G transform={transform || undefined} opacity={drop < FADE_PART ? drop / FADE_PART : undefined}>
      <Path
        d={`M${x - rx} ${y} L${x - rx} ${y + t} A${rx} ${ry} 0 0 0 ${x + rx} ${y + t} L${x + rx} ${y} Z`}
        fill={edge}
      />
      <Ellipse cx={x} cy={y} rx={rx} ry={ry} fill={face} />
      <Ellipse cx={x - rx * 0.25} cy={y - ry * 0.25} rx={rx * 0.45} ry={ry * 0.35} fill={shine} />
    </G>
  )
})

// How far through its fall a coin is, `elapsed` ms into the animation.
const dropProgress = (startMs, elapsed) => Math.min(1, Math.max(0, (elapsed - startMs) / DROP_MS))

// The extra coins that drop onto the rim when the jar is past full.
const RIM_COINS = [
  { x: 79, y: 15, rotate: -12, start: FILL_MS },
  { x: 87, y: 19.5, rotate: 22, start: FILL_MS + 140 },
]

const CLINK_GAP_MS = 65 // at most one clink this often: a patter, not a roar

// ---- Losing coins (the level went down, e.g. an expense was added) ----
// The coins above the new level vanish one at a time, top of the pile first, each one
// instantly (no fade: they're taken out, not melting). A short pause first, so the screen
// has settled and the user sees it happen.
const LOSE_DELAY_MS = 250
const LOSE_GAP_MS = 45 // between two coins disappearing...
const LOSE_MAX_MS = 650 // ...squeezed so a big drop still takes at most this long
const LOSE_CLINK_GAP_MS = 90 // the lower clinks: a few, clearly separate

// When each coin between `to` and `from` disappears (ms into the animation), by coin id:
// the highest coins (the top of the pile) first.
const removalTimes = (from, to) => {
  const leaving = COINS.filter((c) => c.joinsAt > to && c.joinsAt <= from).sort(
    (a, b) => b.joinsAt - a.joinsAt
  )
  const gap = leaving.length > 1 ? Math.min(LOSE_GAP_MS, LOSE_MAX_MS / (leaving.length - 1)) : 0
  const times = {}
  leaving.forEach((c, i) => {
    times[c.id] = LOSE_DELAY_MS + i * gap
  })
  return times
}

// ---- Gaining coins (the level went up from a part-full jar, e.g. money came back) ----
// Only the new coins drop in, bottom of the new layer first; the pile already there stays.
const GAIN_DELAY_MS = 250
const GAIN_GAP_MS = 45
const GAIN_MAX_MS = 650

// When each coin between `from` and `to` starts falling (ms into the animation), by coin id.
const additionTimes = (from, to) => {
  const coming = COINS.filter((c) => c.joinsAt > from && c.joinsAt <= to).sort(
    (a, b) => a.joinsAt - b.joinsAt
  )
  const gap = coming.length > 1 ? Math.min(GAIN_GAP_MS, GAIN_MAX_MS / (coming.length - 1)) : 0
  const times = {}
  coming.forEach((c, i) => {
    times[c.id] = GAIN_DELAY_MS + i * gap
  })
  return times
}

// ---- Set-aside coins changing colour ----
// When money set aside for subscriptions is freed (one is cancelled, paused or deleted), its
// bronze coins turn gold one at a time, top of the bronze layer first, each blending over
// TINT_MS. When more is set aside, gold coins turn bronze the same way, bottom first.
const TINT_DELAY_MS = 300
const TINT_GAP_MS = 55
const TINT_MAX_MS = 800
const TINT_MS = 260

// When each coin between the two set-aside levels starts changing colour, by coin id.
const tintTimes = (from, to) => {
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  const freeing = to < from
  const changing = COINS.filter((c) => c.joinsAt > lo && c.joinsAt <= hi).sort((a, b) =>
    freeing ? b.joinsAt - a.joinsAt : a.joinsAt - b.joinsAt
  )
  const gap = changing.length > 1 ? Math.min(TINT_GAP_MS, TINT_MAX_MS / (changing.length - 1)) : 0
  const times = {}
  changing.forEach((c, i) => {
    times[c.id] = TINT_DELAY_MS + i * gap
  })
  return times
}

// Blend two '#RRGGBB' colours (u: 0 → a, 1 → b).
const mixHex = (a, b, u) => {
  if (u <= 0) return a
  if (u >= 1) return b
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  if (Number.isNaN(pa) || Number.isNaN(pb) || a.length !== 7 || b.length !== 7) return u < 0.5 ? a : b
  const ch = (shift) => {
    const x = (pa >> shift) & 255
    const y = (pb >> shift) & 255
    return Math.round(x + (y - x) * u)
  }
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`
}
const mixColors = (a, b, u) => ({
  face: mixHex(a.face, b.face, u),
  edge: mixHex(a.edge, b.edge, u),
  shine: mixHex(a.shine, b.shine, u),
})

// ---- Shaking (tap the jar) ----
// The jar rocks around its base through these angles (degrees), each swing smaller, like a
// real jar settling. The coins lag a little behind it (inertia): higher coins slide further,
// and every coin rattles, hops and turns a little as it goes. A clink on each swing.
const SHAKE_SWINGS = [7, -5.5, 3.8, -2.4, 1.3, -0.5, 0]
const SWING_MS = [85, 120, 115, 110, 105, 100, 95]
const SHAKE_MS = SWING_MS.reduce((a, b) => a + b, 0) + 120 // + the coins settling
const COIN_LAG_MS = 45
// When each swing reaches its far point (ms), for the clinks.
const SWING_ENDS = SWING_MS.reduce((ends, ms) => [...ends, (ends.at(-1) ?? 0) + ms], [])

// The jar's angle `ms` into a shake (`dir` 1 or -1), matching the animation on screen.
function tiltAt(ms, dir) {
  let from = 0
  let start = 0
  for (let i = 0; i < SHAKE_SWINGS.length; i += 1) {
    const end = start + SWING_MS[i]
    if (ms <= end) {
      const u = Math.max(0, (ms - start) / SWING_MS[i])
      const eased = (1 - Math.cos(Math.PI * u)) / 2 // ease in-out
      return dir * (from + (SHAKE_SWINGS[i] - from) * eased)
    }
    from = SHAKE_SWINGS[i]
    start = end
  }
  return 0
}

// How a coin is knocked about `ms` into a shake → { dx, dy, spin }.
function rattle(coin, ms, dir) {
  if (ms == null || ms >= SHAKE_MS) return null
  const decay = Math.exp(-ms / 260)
  const lift = Math.max(0, Math.min(1, (FILL_BOTTOM - coin.y) / (FILL_BOTTOM - FILL_TOP))) // 0 bottom → 1 top
  const lagged = tiltAt(ms - COIN_LAG_MS, dir)
  const phase = coin.id * 1.7
  const wobble = Math.sin((ms / 1000) * 2 * Math.PI * (11 + (coin.id % 5)) + phase) * decay
  return {
    dx: -lagged * (0.15 + 0.35 * lift) + wobble * 0.7, // slides against the tilt
    dy: -Math.abs(wobble) * (0.6 + 0.8 * lift), // little hops
    spin: wobble * 9,
  }
}

// When each coin lands (ms into the animation), soonest first.
const landingTimes = (target, overflow) => {
  if (target === 0) return []
  const times = COINS.filter((c) => c.joinsAt <= target).map(
    (c) => FILL_MS * fillTimeFor(c.joinsAt / target) + DROP_MS
  )
  if (overflow && target >= 1) RIM_COINS.forEach((c) => times.push(c.start + DROP_MS))
  return times.sort((a, b) => a - b)
}

/**
 * A simple jar that fills up with a pile of coins to `fill` (0–1). Coins fall in one by one,
 * fading in as they drop into place. When `fill` goes down (money spent from the budget),
 * the coins above the new level disappear one by one instead, top first, with a lower clink;
 * when it goes up again (money back), only the new coins drop in on top.
 * `reserved` (0–1, at most `fill`): the bottom of the pile that's already spoken for (budget
 * that subscriptions still due will take); those coins are a darker bronze. When it changes,
 * the coins in between turn gold (freed) or bronze (set aside) one by one.
 * `overflow` puts a couple of extra coins on the rim when the jar is past full. With `sound`,
 * coins clink as they land or leave. `active`: whether the jar is on screen; while it isn't
 * (e.g. Home is behind the Add expense screen), changes wait, and play once it's back. The
 * percentage is shown by the caller, next to it. Tap it and it shakes, the coins rattling
 * inside (with `sound`, clinking).
 */
export default function MoneyJar({
  fill = 0,
  reserved = 0,
  overflow = false,
  sound = false,
  active = true,
  width = 104,
  accessibilityLabel,
}) {
  const { colors } = useTheme()
  const target = Math.max(0, Math.min(1, fill))

  // What's being shown: filling up from empty to `to`, or losing coins from `from` down to
  // `to`. null before the first animation starts.
  const [anim, setAnim] = useState(null)
  // One shared clock (ms since the animation started) drives every coin; Infinity = done.
  // (Wrapping SVG elements in Animated would pass native-only props to the DOM on web.)
  const [elapsed, setElapsed] = useState(0)
  const settled = useRef(null) // the level the jar last animated to

  // Shake: the jar's tilt runs on the UI thread; the coins follow a clock (ms into the shake).
  const reduceMotion = useReducedMotion()
  const tilt = useSharedValue(0)
  const [shaking, setShaking] = useState(null) // { ms, dir } while shaking
  const shakeFrame = useRef(null)
  useEffect(() => () => cancelAnimationFrame(shakeFrame.current), [])
  const tiltStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${tilt.get()}deg` }],
  }))

  const shake = () => {
    if (reduceMotion) {
      if (sound) playClink(0.8) // no movement, just the sound of coins
      return
    }
    const dir = Math.random() < 0.5 ? 1 : -1
    tilt.set(
      withSequence(
        ...SHAKE_SWINGS.map((angle, i) =>
          withTiming(angle * dir, { duration: SWING_MS[i], easing: Easing.inOut(Easing.sin) })
        )
      )
    )
    cancelAnimationFrame(shakeFrame.current)
    const start = Date.now()
    let swing = 0
    const tick = () => {
      const ms = Date.now() - start
      setShaking(ms >= SHAKE_MS ? null : { ms, dir })
      // A clink at the far end of each of the first swings, quieter each time.
      if (sound && swing < 4 && ms >= SWING_ENDS[swing]) {
        playClink(1 - swing * 0.22)
        swing += 1
      }
      if (ms < SHAKE_MS) shakeFrame.current = requestAnimationFrame(tick)
    }
    shakeFrame.current = requestAnimationFrame(tick)
  }

  useEffect(() => {
    if (!active || settled.current === target) return
    let frame
    let cancelled = false
    let done = false
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return
        const from = settled.current
        settled.current = target
        // Down: coins leave. Up from a part-full jar: only the new coins drop in. Otherwise
        // (first time, or from empty): the whole pile fills up.
        const mode = from !== null && target < from ? 'lose' : from > 0 ? 'gain' : 'fill'
        setAnim({ mode, from: from ?? 0, to: target })
        if (reduce || (mode === 'fill' && target === 0)) {
          // "Reduce motion": show the new level straight away (one clink for a loss).
          if (reduce && sound && mode === 'lose') playLoseClink()
          setElapsed(Infinity)
          done = true
          return
        }
        setElapsed(0)
        // When coins land (filling) or leave (losing), soonest first; each batch of them
        // plays one clink, spaced out.
        const events =
          mode === 'lose'
            ? Object.values(removalTimes(from, target)).sort((a, b) => a - b)
            : mode === 'gain'
              ? Object.values(additionTimes(from, target))
                  .map((ms) => ms + DROP_MS)
                  .sort((a, b) => a - b)
              : landingTimes(target, overflow)
        const total =
          mode === 'lose'
            ? (events.at(-1) ?? 0) + 100
            : mode === 'gain'
              ? (events.at(-1) ?? 0) + 200
              : FILL_MS + DROP_MS + 400
        const gap = mode === 'lose' ? LOSE_CLINK_GAP_MS : CLINK_GAP_MS
        const play = mode === 'lose' ? playLoseClink : playClink
        const start = Date.now()
        let passed = 0
        let lastClink = -Infinity
        const tick = () => {
          const now = Date.now() - start
          setElapsed(now >= total ? Infinity : now)
          let fresh = 0
          while (passed < events.length && events[passed] <= now) {
            passed += 1
            fresh += 1
          }
          if (sound && fresh > 0 && now - lastClink >= gap) {
            play()
            lastClink = now
          }
          if (now < total) frame = requestAnimationFrame(tick)
          else done = true
        }
        frame = requestAnimationFrame(tick)
      })
    return () => {
      cancelled = true
      if (frame) cancelAnimationFrame(frame)
      if (!done) setElapsed(Infinity) // interrupted: jump to the finished pile
    }
  }, [target, active, sound, overflow])

  // Set-aside level changing: { from, to } and its own clock (ms; Infinity = done).
  const reservedTarget = Math.max(0, Math.min(1, reserved))
  const [tint, setTint] = useState(null)
  const [tintMs, setTintMs] = useState(Infinity)
  const tintSettled = useRef(null)
  useEffect(() => {
    if (!active || tintSettled.current === reservedTarget) return
    const from = tintSettled.current
    tintSettled.current = reservedTarget
    // The first time (the jar appearing), the colours are simply there.
    if (from === null) return
    let frame
    let cancelled = false
    let done = false
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return
        setTint({ from, to: reservedTarget })
        if (reduce) {
          setTintMs(Infinity)
          done = true
          return
        }
        const events = Object.values(tintTimes(from, reservedTarget)).sort((a, b) => a - b)
        if (events.length === 0) {
          setTintMs(Infinity)
          done = true
          return
        }
        setTintMs(0)
        const total = events.at(-1) + TINT_MS + 50
        const start = Date.now()
        let passed = 0
        let lastClink = -Infinity
        const tick = () => {
          const now = Date.now() - start
          setTintMs(now >= total ? Infinity : now)
          let fresh = 0
          while (passed < events.length && events[passed] <= now) {
            passed += 1
            fresh += 1
          }
          // Freed money: soft, bright clinks, a few and clearly apart.
          if (sound && fresh > 0 && reservedTarget < from && now - lastClink >= LOSE_CLINK_GAP_MS) {
            playClink(0.6)
            lastClink = now
          }
          if (now < total) frame = requestAnimationFrame(tick)
          else done = true
        }
        frame = requestAnimationFrame(tick)
      })
    return () => {
      cancelled = true
      if (frame) cancelAnimationFrame(frame)
      if (!done) setTintMs(Infinity)
    }
  }, [reservedTarget, active, sound])
  const tintAt = useMemo(() => (tint ? tintTimes(tint.from, tint.to) : {}), [tint])

  const removeAt = useMemo(
    () => (anim?.mode === 'lose' ? removalTimes(anim.from, anim.to) : {}),
    [anim]
  )
  const addAt = useMemo(
    () => (anim?.mode === 'gain' ? additionTimes(anim.from, anim.to) : {}),
    [anim]
  )

  const height = (width * VIEW_H) / VIEW_W
  const coinColors = { face: colors.coinFace, edge: colors.coinEdge, shine: colors.coinShine }
  const reservedColors = { face: colors.reservedFace, edge: colors.reservedEdge, shine: colors.reservedShine }
  const reservedLevel = Math.max(0, Math.min(reserved, anim?.to ?? 0))
  const level = anim?.to ?? 0
  const losing = anim?.mode === 'lose'

  // A coin's colours: bronze if it's set aside, gold if not; while the set-aside level is
  // changing, the coins in between blend from one to the other at their moment.
  const coinColorsFor = (c) => {
    const start = tintAt[c.id]
    if (start !== undefined && tintMs !== Infinity) {
      const toGold = tint.to < tint.from
      const u = Math.min(1, Math.max(0, (tintMs - start) / TINT_MS))
      return toGold ? mixColors(reservedColors, coinColors, u) : mixColors(coinColors, reservedColors, u)
    }
    return reservedLevel > 0 && c.joinsAt <= reservedLevel ? reservedColors : coinColors
  }

  // How far through its fall a pile coin is (0 = not there yet, 1 = in place), or null when
  // it isn't in the jar.
  const coinDrop = (c) => {
    if (!anim) return null
    if (losing) {
      if (c.joinsAt <= level) return 1
      if (c.joinsAt > anim.from) return null
      return elapsed < removeAt[c.id] ? 1 : null // still there until its moment, then gone
    }
    if (anim.mode === 'gain') {
      if (c.joinsAt <= anim.from) return 1 // already in the jar
      if (c.joinsAt > level) return null
      return dropProgress(addAt[c.id], elapsed)
    }
    if (level === 0 || c.joinsAt > level) return null
    return dropProgress(FILL_MS * fillTimeFor(c.joinsAt / level), elapsed)
  }

  return (
    <View
      style={{ width, height }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Pressable onPress={shake} accessible={false}>
      {/* Tilts around the middle of its base. */}
      <Animated.View style={[{ width, height, transformOrigin: '50% 96%' }, tiltStyle]}>
      <Svg width={width} height={height} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
        <Defs>
          <ClipPath id="jar-body">
            <Path d={BODY} />
          </ClipPath>
        </Defs>

        {/* Glass */}
        <Path d={BODY} fill={colors.ivory} />

        {/* The coin pile, clipped to the jar. Filling, each coin starts falling when the
            pile's surface reaches its spot, bottom layers first. */}
        <G clipPath="url(#jar-body)">
          {COINS.map((c) => {
            const drop = coinDrop(c)
            const colorsFor = coinColorsFor(c)
            const knock = shaking ? rattle(c, shaking.ms, shaking.dir) : null
            return drop > 0 ? <Coin key={c.id} {...c} drop={drop} {...knock} {...colorsFor} /> : null
          })}
        </G>

        {/* Outline and lid */}
        <Path d={BODY} fill="none" stroke={colors.ink} strokeWidth={3} strokeLinejoin="round" />
        <Rect x={20} y={3} width={60} height={12} rx={3} fill={colors.ink} />

        {/* Past the budget (or last month's total): extra coins drop onto the rim at the end */}
        {overflow && level >= 1 && (
          <G>
            {RIM_COINS.map((c) => {
              const drop = losing
                ? 1
                : anim.mode === 'gain'
                  ? anim.from >= 1
                    ? 1
                    : dropProgress(GAIN_DELAY_MS + GAIN_MAX_MS + (c.start - FILL_MS), elapsed)
                  : dropProgress(c.start, elapsed)
              return drop > 0 ? (
                <Coin key={c.x} x={c.x} y={c.y} rx={9.5} ry={3.5} rotate={c.rotate} drop={drop} {...coinColors} />
              ) : null
            })}
          </G>
        )}
      </Svg>
      </Animated.View>
      </Pressable>
    </View>
  )
}
