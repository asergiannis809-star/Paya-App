import {
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeInUp,
  FadeOut,
  FadeOutLeft,
  FadeOutRight,
  LinearTransition,
  ZoomIn,
} from 'react-native-reanimated'

// Shared motion so every screen moves the same way. Timing-based (not springs) so it
// also works on web. Reanimated follows the phone's "Reduce motion" setting by default.

const STEP = 60 // ms between items in a list
const MAX_STAGGER = 8 // only the first few items are staggered

// Slide up and fade in; `index` staggers the first items of a list. Later items (e.g. rows
// that mount while scrolling) appear without waiting.
export const enterUp = (index = 0) =>
  FadeInDown.duration(380).delay(index <= MAX_STAGGER ? index * STEP : 0)

// Rise from below (buttons, bottom content).
export const enterFromBelow = (delay = 0) => FadeInUp.duration(420).delay(delay)

// Simple fade in.
export const enterFade = (delay = 0) => FadeIn.duration(300).delay(delay)

// Pop in (logos, selected items).
export const enterZoom = (delay = 0) => ZoomIn.duration(450).delay(delay)

export const exitFade = FadeOut.duration(200)

// Paging between months: `direction` 1 = next (content moves left), -1 = previous.
export const pageEnter = (direction) =>
  (direction > 0 ? FadeInRight : FadeInLeft).duration(280)
export const pageExit = (direction) =>
  (direction > 0 ? FadeOutLeft : FadeOutRight).duration(200)

// Smoothly move items into place when one is added or removed.
export const listLayout = LinearTransition.duration(250)
