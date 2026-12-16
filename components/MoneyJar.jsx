import { memo, useEffect, useState } from 'react'
import { AccessibilityInfo, View } from 'react-native'
import Svg, { ClipPath, Defs, Ellipse, G, Path, Rect } from 'react-native-svg'
import { useTheme } from '../context/ThemeContext'
import { playClink } from '../utils/sounds'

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
// it is: 0 = just appearing above its spot, 1 = landed.
const Coin = memo(function Coin({ x, y, rx, ry, rotate = 0, drop = 1, face, edge, shine }) {
  const t = COIN_THICKNESS
  const fall = DROP_HEIGHT * (1 - easeOutCubic(drop)) // eases to a gentle landing
  const transform =
    (fall > 0.01 ? `translate(0 ${(-fall).toFixed(2)}) ` : '') +
    (rotate ? `rotate(${rotate.toFixed(1)} ${x.toFixed(2)} ${y.toFixed(2)})` : '')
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
 * fading in as they drop into place. `overflow` puts a couple of extra coins on the rim when
 * the jar is past full. With `sound`, coins clink as they land. The percentage is shown by
 * the caller, next to it.
 */
export default function MoneyJar({
  fill = 0,
  overflow = false,
  sound = false,
  width = 104,
  accessibilityLabel,
}) {
  const { colors } = useTheme()
  const target = Math.max(0, Math.min(1, fill))
  const total = FILL_MS + DROP_MS

  // One shared clock (ms since the fill started) drives every coin; Infinity = finished.
  // (Wrapping SVG elements in Animated would pass native-only props to the DOM on web.)
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    let frame
    let cancelled = false
    setElapsed(0)
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return
        if (reduce || target === 0) {
          setElapsed(Infinity) // "Reduce motion": show the finished pile straight away
          return
        }
        const start = Date.now()
        // Coin clinks: when coins have landed since the last clink, play one (spaced out).
        const landings = sound ? landingTimes(target, overflow) : []
        let landed = 0
        let lastClink = -Infinity
        const tick = () => {
          const now = Date.now() - start
          setElapsed(now >= total + 400 ? Infinity : now)
          let newlyLanded = 0
          while (landed < landings.length && landings[landed] <= now) {
            landed += 1
            newlyLanded += 1
          }
          if (newlyLanded > 0 && now - lastClink >= CLINK_GAP_MS) {
            playClink()
            lastClink = now
          }
          if (now < total + 400) frame = requestAnimationFrame(tick)
        }
        frame = requestAnimationFrame(tick)
      })
    return () => {
      cancelled = true
      if (frame) cancelAnimationFrame(frame)
    }
  }, [target, total, sound, overflow])

  const height = (width * VIEW_H) / VIEW_W
  const coinColors = { face: colors.coinFace, edge: colors.coinEdge, shine: colors.coinShine }

  return (
    <View
      style={{ width, height }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Svg width={width} height={height} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
        <Defs>
          <ClipPath id="jar-body">
            <Path d={BODY} />
          </ClipPath>
        </Defs>

        {/* Glass */}
        <Path d={BODY} fill={colors.ivory} />

        {/* The coin pile, clipped to the jar. Each coin starts falling when the pile's
            surface reaches its spot, bottom layers first. */}
        <G clipPath="url(#jar-body)">
          {COINS.map((c) => {
            if (target === 0 || c.joinsAt > target) return null
            const drop = dropProgress(FILL_MS * fillTimeFor(c.joinsAt / target), elapsed)
            return drop > 0 ? <Coin key={c.id} {...c} drop={drop} {...coinColors} /> : null
          })}
        </G>

        {/* Outline and lid */}
        <Path d={BODY} fill="none" stroke={colors.ink} strokeWidth={3} strokeLinejoin="round" />
        <Rect x={20} y={3} width={60} height={12} rx={3} fill={colors.ink} />

        {/* Past the budget (or last month's total): extra coins drop onto the rim at the end */}
        {overflow && target >= 1 && (
          <G>
            {RIM_COINS.map((c) => {
              const drop = dropProgress(c.start, elapsed)
              return drop > 0 ? (
                <Coin key={c.x} x={c.x} y={c.y} rx={9.5} ry={3.5} rotate={c.rotate} drop={drop} {...coinColors} />
              ) : null
            })}
          </G>
        )}
      </Svg>
    </View>
  )
}
