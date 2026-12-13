import { useRef, useState } from 'react'
import { Modal, Pressable, View, useWindowDimensions } from 'react-native'
import Animated from 'react-native-reanimated'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { enterFade } from '../constants/motion'

const ARROW = 10 // size of the little pointer
const GAP = 6 // space between the button and the bubble

/**
 * An ⓘ button that opens a speech bubble with `children`, pointing at the button.
 * Tap anywhere else (or the button again) to close it.
 */
export default function InfoBubble({ children, accessibilityLabel, style, maxWidth = 300 }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { width: screenWidth } = useWindowDimensions()
  const buttonRef = useRef(null)
  const [anchor, setAnchor] = useState(null) // button position on screen while open

  const open = () => {
    buttonRef.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y, w, h }))
  }
  const close = () => setAnchor(null)

  const width = Math.min(screenWidth - 32, maxWidth)
  // Right-align the bubble with the button, but keep it on screen.
  const right = anchor ? Math.max(16, screenWidth - (anchor.x + anchor.w) - 4) : 16
  // Arrow points at the middle of the button.
  const arrowRight = anchor ? screenWidth - (anchor.x + anchor.w / 2) - right - ARROW / 2 - 1 : 12

  return (
    <>
      <Pressable
        ref={buttonRef}
        onPress={anchor ? close : open}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: !!anchor }}
        style={({ pressed }) => [styles.button, style, pressed && styles.pressed]}
      >
        <Ionicons
          name={anchor ? 'information-circle' : 'information-circle-outline'}
          size={22}
          color={colors.stone}
        />
      </Pressable>

      {/* statusBarTranslucent: on Android the popup then uses the same coordinates as
          measureInWindow, so the bubble lines up with the button. */}
      <Modal
        visible={!!anchor}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={close}
      >
        {/* Invisible layer: tapping anywhere outside the bubble closes it */}
        <Pressable style={styles.dismiss} onPress={close} accessibilityLabel={accessibilityLabel} />
        {anchor && (
          <Animated.View
            entering={enterFade()}
            style={[styles.bubble, { top: anchor.y + anchor.h + GAP + ARROW / 2, right, width }]}
            accessibilityViewIsModal
          >
            <View style={[styles.arrow, { right: Math.max(10, arrowRight) }]} />
            {children}
          </Animated.View>
        )}
      </Modal>
    </>
  )
}

const useStyles = makeStyles((c) => ({
  button: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismiss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  bubble: {
    position: 'absolute',
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 16,
    shadowColor: c.shadow,
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  // Little rotated square peeking out of the top edge, pointing at the button.
  arrow: {
    position: 'absolute',
    top: -ARROW / 2 - 1,
    width: ARROW,
    height: ARROW,
    backgroundColor: c.card,
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: c.border,
    transform: [{ rotate: '45deg' }],
  },
  pressed: {
    opacity: 0.6,
  },
}))
