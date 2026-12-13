import { Text, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { useTheme } from '../context/ThemeContext'
import { avatarColors } from '../constants/theme'
import { presetById } from '../constants/presets'

// A preset's logo in white. `icon` is one path on a 24×24 grid, or
// { viewBox, paths, fillRule } for logos drawn on other grids (e.g. wide wordmarks).
function PresetGlyph({ icon, size, scale = 0.56 }) {
  const { viewBox = '0 0 24 24', paths = [icon], fillRule } = typeof icon === 'string' ? {} : icon
  const [, , vbWidth, vbHeight] = viewBox.split(/\s+/).map(Number)
  // Fit inside a square of size × scale, keeping the logo's proportions.
  const box = size * scale
  const ratio = vbWidth / vbHeight
  const width = Math.round(ratio >= 1 ? box : box * ratio)
  const height = Math.round(ratio >= 1 ? box / ratio : box)
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      {paths.map((d, i) => (
        <Path key={i} d={d} fill="#FFFFFF" fillRule={fillRule} />
      ))}
    </Svg>
  )
}

// Brand tile for a preset service: its logo (or short label) in white on the brand colour.
export function PresetLogo({ preset, size = 40, radius = size / 2 }) {
  const { dark, colors } = useTheme()
  const markSize = Math.round(size * (preset.mark?.length > 3 ? 0.26 : preset.mark?.length === 3 ? 0.3 : 0.36))
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: preset.color,
        alignItems: 'center',
        justifyContent: 'center',
        // Black brand tiles (Apple TV) need an edge on the dark background.
        borderWidth: dark && preset.color === '#000000' ? 1 : 0,
        borderColor: colors.border,
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {preset.icon ? (
        <PresetGlyph icon={preset.icon} size={size} scale={preset.iconScale} />
      ) : (
        <Text
          style={{ color: '#FFFFFF', fontWeight: '800', fontSize: markSize, letterSpacing: -0.3 }}
          numberOfLines={1}
        >
          {preset.mark}
        </Text>
      )}
    </View>
  )
}

/**
 * Avatar for a subscription: the service's logo when it was added from Popular
 * (`presetId`), otherwise the first letter of its name in its colour.
 */
export default function SubscriptionAvatar({ sub, size = 40, radius = size / 2 }) {
  const { dark, colors } = useTheme()
  const preset = presetById(sub.presetId)
  if (preset) return <PresetLogo preset={preset} size={size} radius={radius} />

  const { bg, fg } = avatarColors(sub, dark, colors)
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={{ color: fg, fontSize: Math.round(size * 0.4), fontWeight: '700' }}>
        {(sub.name ?? '?').charAt(0)}
      </Text>
    </View>
  )
}
