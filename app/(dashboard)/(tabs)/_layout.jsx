import { Tabs } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTheme } from '../../../context/ThemeContext'
import { useT } from '../../../context/LanguageContext'
import PillTabBar from '../../../components/PillTabBar'

// Home is the default tab: used when opening the app from a link or redirect, and where
// the back button returns to. (Replaces the deprecated `initialRouteName`.)
export const unstable_settings = {
  anchor: 'home',
}

// Order in the bar (Home in the middle). Filled icon for the active tab, outline for the
// others.
const TABS = [
  { name: 'calendar', icon: 'calendar-clear', iconOff: 'calendar-clear-outline' },
  { name: 'home', icon: 'home', iconOff: 'home-outline' },
  { name: 'settings', icon: 'settings', iconOff: 'settings-outline' },
]

// Floating, pill-shaped navigation bar with icons only (names are still read out by
// screen readers); drawn by components/PillTabBar. Tab screens pad their content with
// useTabBarSpace() to clear it.
export default function TabsLayout() {
  const { colors } = useTheme()
  const { t } = useT()
  return (
    <Tabs
      backBehavior="initialRoute" // required for `anchor` on tabs
      tabBar={(props) => (
        <PillTabBar {...props} activeTint={colors.ink} inactiveTint={colors.stone} />
      )}
      screenOptions={{
        headerShown: false,
        // Switching tabs slides the screen slightly towards the tab you picked.
        animation: 'shift',
        sceneStyle: { backgroundColor: colors.ivory },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(`tabs.${tab.name}`),
            tabBarAccessibilityLabel: t(`tabs.${tab.name}`),
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? tab.icon : tab.iconOff} size={26} color={color} />
            ),
          }}
        />
      ))}
    </Tabs>
  )
}
