import { Modal, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'

// What the central + in the tab bar can add. `route` is the screen it opens.
const CHOICES = [
  { key: 'expense', route: '/add-expense', icon: 'receipt-outline' },
  { key: 'subscription', route: '/add-subscription', icon: 'repeat' },
]

/**
 * Bottom sheet opened by the + in the tab bar: "Expense" or "Subscription".
 * `onChoose(route)` is called with the screen to open; `onClose` when dismissed.
 */
export default function AddSheet({ visible, onChoose, onClose }) {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t } = useT()

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('common.cancel')}
      />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.title}>{t('addSheet.title')}</Text>

        {CHOICES.map((c) => (
          <Pressable
            key={c.key}
            onPress={() => onChoose(c.route)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <Ionicons name={c.icon} size={22} color={colors.ink} />
            </View>
            <View style={styles.body}>
              <Text style={styles.rowTitle}>{t(`addSheet.${c.key}`)}</Text>
              <Text style={styles.rowSub}>{t(`addSheet.${c.key}Sub`)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.stone} />
          </Pressable>
        ))}
      </SafeAreaView>
    </Modal>
  )
}

const useStyles = makeStyles((c) => ({
  backdrop: {
    flex: 1,
    backgroundColor: c.backdrop,
  },
  sheet: {
    backgroundColor: c.ivory,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.border,
    marginTop: 8,
    marginBottom: 12,
  },
  title: {
    color: c.ink,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  pressed: {
    opacity: 0.7,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  body: {
    flex: 1,
  },
  rowTitle: {
    color: c.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  rowSub: {
    color: c.stone,
    fontSize: 13,
    marginTop: 2,
  },
}))
