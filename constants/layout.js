import { useSafeAreaInsets } from 'react-native-safe-area-context'

// Floating pill-shaped tab bar (see app/(dashboard)/(tabs)/_layout.jsx).
export const TAB_BAR_HEIGHT = 64
export const TAB_BAR_GAP = 12 // space between the bar and the bottom edge / home indicator
export const TAB_BAR_SIDE = 24 // space between the bar and the screen sides

// Distance of the floating bar from the bottom of the screen.
export const useTabBarBottom = () => useSafeAreaInsets().bottom + TAB_BAR_GAP

// Bottom padding for a tab screen's scroll content, so its last items can scroll clear
// of the floating bar.
export const useTabBarSpace = () => useTabBarBottom() + TAB_BAR_HEIGHT + 20
