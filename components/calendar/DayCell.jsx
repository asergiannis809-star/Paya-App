import { Pressable, Text, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import SubscriptionAvatar from '../SubscriptionAvatar'
import ExpenseIcon from '../ExpenseIcon'

const MAX_ICONS = 2 // icons per day box; the rest show as "+N"
const ICON_SIZE = 20

// One day of the month as a rounded box: the number at the top, icons of that day's
// subscription payments and expenses at the bottom.
// `date` is null for the blank boxes before/after the month. `trialEnds`: a free trial ends
// that day (a small hourglass next to the number). `level` 0–3: how heavy the day is compared
// with the month's busiest day; busier days get a deeper gold.
export default function DayCell({ date, payments, level = 0, trialEnds, isToday, isSelected, isPast, onPress }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  if (!date) return <View style={[styles.cell, styles.cellEmpty]} />
  const shown = payments.slice(0, MAX_ICONS)
  const extra = payments.length - shown.length
  const hasPayments = payments.length > 0
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={
        t('calendar.dayA11y', { day: date.getDate(), count: payments.length }) +
        (trialEnds ? `, ${t('calendar.trialEnds')}` : '')
      }
      style={({ pressed }) => [
        styles.cell,
        hasPayments && styles.cellPayments,
        level === 2 && styles.cellLevel2,
        level === 3 && styles.cellLevel3,
        isToday && styles.cellToday,
        isSelected && styles.cellSelected,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.topRow}>
        <Text
          style={[
            styles.dayText,
            isPast && styles.dayTextPast,
            isToday && styles.dayTextToday,
            isSelected && styles.dayTextSelected,
          ]}
        >
          {date.getDate()}
        </Text>
        {trialEnds && (
          <Ionicons
            name="hourglass"
            size={10}
            color={isSelected ? colors.ivory : colors.accent}
            style={styles.trialMark}
          />
        )}
      </View>
      {/* Round icons of what's paid or due that day, overlapping like avatars. */}
      <View style={styles.icons}>
        {shown.map((p, i) => (
          <View
            key={p.key}
            style={[
              styles.iconRing,
              i > 0 && styles.iconOverlap,
              hasPayments && styles.iconRingPayments,
              isSelected && styles.iconRingSelected,
            ]}
          >
            {p.kind === 'expense' ? (
              <ExpenseIcon category={p.tx.category} size={ICON_SIZE} />
            ) : (
              <SubscriptionAvatar sub={p.sub} size={ICON_SIZE} radius={ICON_SIZE / 2} />
            )}
          </View>
        ))}
        {extra > 0 && (
          <Text style={[styles.moreIcons, isSelected && styles.moreIconsSelected]}>+{extra}</Text>
        )}
      </View>
    </Pressable>
  )
}

const useStyles = makeStyles((c) => ({
  cell: {
    flex: 1,
    minHeight: 60,
    borderRadius: 10,
    paddingTop: 5,
    paddingHorizontal: 5,
    paddingBottom: 6,
    justifyContent: 'space-between',
    backgroundColor: c.ivory,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  cellEmpty: {
    backgroundColor: 'transparent',
  },
  cellPayments: {
    backgroundColor: c.accentSoft,
  },
  // Busier days: the accent at higher opacity (hex alpha on the 6-digit accent).
  cellLevel2: {
    backgroundColor: `${c.accent}40`,
  },
  cellLevel3: {
    backgroundColor: `${c.accent}70`,
  },
  cellToday: {
    borderColor: c.ink,
  },
  cellSelected: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  trialMark: {
    marginTop: 1,
  },
  dayText: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  dayTextPast: {
    color: c.stone,
  },
  dayTextToday: {
    color: c.ink,
    fontWeight: '800',
  },
  dayTextSelected: {
    color: c.ivory,
    fontWeight: '800',
  },
  icons: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: ICON_SIZE + 3,
  },
  // Thin ring in the box's colour, so overlapping icons stay distinct.
  iconRing: {
    borderRadius: ICON_SIZE,
    borderWidth: 1.5,
    borderColor: c.ivory,
  },
  iconRingPayments: {
    borderColor: c.card,
  },
  iconRingSelected: {
    borderColor: c.ink,
  },
  iconOverlap: {
    marginLeft: -8,
  },
  moreIcons: {
    color: c.stone,
    fontSize: 9,
    fontWeight: '800',
    marginLeft: 2,
  },
  moreIconsSelected: {
    color: c.ivory,
  },
  pressed: {
    opacity: 0.7,
  },
}))
