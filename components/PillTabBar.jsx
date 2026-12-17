import { Fragment, useState } from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import useUserSettings from '../hooks/useUserSettings'
import { TAB_BAR_HEIGHT, TAB_BAR_SIDE, useTabBarBottom } from '../constants/layout'
import AddSheet from './AddSheet'

// The + sits next to this tab: after it (Calendar · Home · + · Settings) or, with
// Settings → Add button position set to 'left', before it (Calendar · + · Home · Settings).
const ADD_NEXT_TO = 'home'

/**
 * Floating, pill-shaped tab bar with icons only, drawn by hand so the icons are spread
 * evenly and centred exactly (the stock bar keeps space for hidden labels and padding).
 * Used as the `tabBar` of the tabs layout; behaves like the stock bar: tap to switch,
 * tap the active tab again for its default action, long-press events, screen-reader labels.
 * Also holds the raised + button, which opens a sheet: add an expense or a subscription.
 */
export default function PillTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  navigation,
  activeTint,
  inactiveTint,
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const bottom = useTabBarBottom()
  const [addOpen, setAddOpen] = useState(false)
  const { settings } = useUserSettings()
  const addOnLeft = settings.addButtonSide === 'left'

  const openAdd = (route) => {
    setAddOpen(false)
    router.push(route)
  }

  // Expo Router 58.1+ passes `emitter` + `navigateToTab` to a custom tab bar; older
  // versions passed `navigation`. Support both.
  const emit = (event) => (emitter ?? navigation).emit(event)
  const goTo = (route) =>
    navigateToTab ? navigateToTab(route.key) : navigation.navigate(route.name, route.params)

  const addButton = (
    <View style={styles.item}>
      <Pressable
        onPress={() => setAddOpen(true)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t('addSheet.title')}
        style={({ pressed }) => [styles.add, pressed && styles.addPressed]}
      >
        <Ionicons name="add" size={30} color={colors.hero} />
      </Pressable>
    </View>
  )

  return (
    <>
    <View style={[styles.bar, { bottom }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key]
        if (options.href === null) return null // hidden route
        const focused = state.index === index
        const color = focused ? activeTint : inactiveTint

        const onPress = () => {
          const event = emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
          if (!focused && !event.defaultPrevented) goTo(route)
        }
        const onLongPress = () => emit({ type: 'tabLongPress', target: route.key })

        return (
          <Fragment key={route.key}>
          {route.name === ADD_NEXT_TO && addOnLeft && addButton}
          <Pressable
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? options.title}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            {options.tabBarIcon?.({ focused, color, size: 26 })}
          </Pressable>
          {route.name === ADD_NEXT_TO && !addOnLeft && addButton}
          </Fragment>
        )
      })}
    </View>
    <AddSheet visible={addOpen} onChoose={openAdd} onClose={() => setAddOpen(false)} />
    </>
  )
}

const useStyles = makeStyles((c) => ({
  bar: {
    position: 'absolute',
    left: TAB_BAR_SIDE,
    right: TAB_BAR_SIDE,
    height: TAB_BAR_HEIGHT,
    borderRadius: TAB_BAR_HEIGHT / 2,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: c.shadow,
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  // Each tab takes an equal share of the bar; its icon sits dead centre.
  item: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  // Raised + : a circle in the app's gold accent that lifts a little above the bar.
  // The + itself uses `hero`, which stays dark in both themes, so it reads on the gold.
  add: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateY: -12 }],
    borderWidth: 4,
    borderColor: c.ivory,
    shadowColor: c.shadow,
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 12,
  },
  addPressed: {
    opacity: 0.8,
    transform: [{ translateY: -12 }, { scale: 0.94 }],
  },
}))
