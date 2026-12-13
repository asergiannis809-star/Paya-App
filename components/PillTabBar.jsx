import { Pressable, View } from 'react-native'
import { makeStyles } from '../context/ThemeContext'
import { TAB_BAR_HEIGHT, TAB_BAR_SIDE, useTabBarBottom } from '../constants/layout'

/**
 * Floating, pill-shaped tab bar with icons only, drawn by hand so the icons are spread
 * evenly and centred exactly (the stock bar keeps space for hidden labels and padding).
 * Used as the `tabBar` of the tabs layout; behaves like the stock bar: tap to switch,
 * tap the active tab again for its default action, long-press events, screen-reader labels.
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
  const bottom = useTabBarBottom()

  // Expo Router 58.1+ passes `emitter` + `navigateToTab` to a custom tab bar; older
  // versions passed `navigation`. Support both.
  const emit = (event) => (emitter ?? navigation).emit(event)
  const goTo = (route) =>
    navigateToTab ? navigateToTab(route.key) : navigation.navigate(route.name, route.params)

  return (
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
          <Pressable
            key={route.key}
            onPress={onPress}
            onLongPress={onLongPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? options.title}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            {options.tabBarIcon?.({ focused, color, size: 26 })}
          </Pressable>
        )
      })}
    </View>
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
}))
