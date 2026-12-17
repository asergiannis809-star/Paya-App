import { useState } from 'react'
import { Modal, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import { locale } from '../../i18n'
import { capitalize } from '../../utils/calendar'

/**
 * Bottom sheet to jump to any month (Calendar → tap the month name): a year with ‹ › to
 * change it, and its twelve months. The month shown now is filled; this month is outlined.
 * `onPick(date)` gets the 1st of the chosen month.
 */
export default function MonthPicker({ visible, month, today, onPick, onClose }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const [year, setYear] = useState(month.getFullYear())
  const [wasVisible, setWasVisible] = useState(visible)

  // Each time it opens, start on the year being shown.
  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (visible) setYear(month.getFullYear())
  }

  const monthName = (m) =>
    capitalize(new Date(year, m, 1).toLocaleDateString(locale(), { month: 'short' }).replace('.', ''))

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

        {/* Year */}
        <View style={styles.yearRow}>
          <Pressable
            onPress={() => setYear((y) => y - 1)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('calendar.previousYear')}
            style={({ pressed }) => [styles.yearButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={18} color={colors.ink} />
          </Pressable>
          <Text style={styles.year}>{year}</Text>
          <Pressable
            onPress={() => setYear((y) => y + 1)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('calendar.nextYear')}
            style={({ pressed }) => [styles.yearButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-forward" size={18} color={colors.ink} />
          </Pressable>
        </View>

        {/* Months */}
        <View style={styles.grid}>
          {Array.from({ length: 12 }, (_, m) => {
            const current = year === month.getFullYear() && m === month.getMonth()
            const isThisMonth = year === today.getFullYear() && m === today.getMonth()
            return (
              <Pressable
                key={m}
                onPress={() => onPick(new Date(year, m, 1))}
                accessibilityRole="button"
                accessibilityState={{ selected: current }}
                style={({ pressed }) => [
                  styles.month,
                  isThisMonth && styles.monthToday,
                  current && styles.monthCurrent,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.monthText, current && styles.monthTextCurrent]}>
                  {monthName(m)}
                </Text>
              </Pressable>
            )
          })}
        </View>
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
  pressed: {
    opacity: 0.7,
  },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  yearButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  year: {
    color: c.ink,
    fontSize: 20,
    fontWeight: '800',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  // Three months per row.
  month: {
    flexBasis: '31%',
    flexGrow: 1,
    height: 52,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: 1.5,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthToday: {
    borderColor: c.ink,
  },
  monthCurrent: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
  monthText: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '600',
  },
  monthTextCurrent: {
    color: c.ivory,
    fontWeight: '800',
  },
}))
