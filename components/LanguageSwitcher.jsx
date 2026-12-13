import { Pressable, Text, View } from 'react-native'
import { makeStyles } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import { LANGUAGES } from '../i18n'

// Compact English / Ελληνικά toggle. Works signed out (saved on the device) and signed in.
export default function LanguageSwitcher({ style }) {
  const styles = useStyles()
  const { lang, changeLanguage } = useT()

  return (
    <View style={[styles.switcher, style]} accessibilityRole="radiogroup">
      {LANGUAGES.map((l) => {
        const active = l.value === lang
        return (
          <Pressable
            key={l.value}
            onPress={() => changeLanguage(l.value).catch(() => {})}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={l.label}
            hitSlop={6}
            style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}
          >
            <Text style={[styles.optionText, active && styles.optionTextActive]}>{l.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const useStyles = makeStyles((c) => ({
  switcher: {
    flexDirection: 'row',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 999,
    padding: 3,
  },
  option: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  optionActive: {
    backgroundColor: c.ink,
  },
  optionText: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '600',
  },
  optionTextActive: {
    color: c.ivory,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
}))
