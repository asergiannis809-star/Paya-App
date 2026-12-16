import { Pressable, Text, View } from 'react-native'
import { makeStyles } from '../../context/ThemeContext'
import { useT } from '../../context/LanguageContext'
import SubscriptionAvatar from '../SubscriptionAvatar'
import ExpenseIcon from '../ExpenseIcon'

const MAX_ICONS = 2 // icons per day box; the rest show as "+N"
const ICON_SIZE = 20

// One day of the month as a rounded box: the number at the top, icons of that day's
// subscription payments and expenses at the bottom.
// `date` is null for the blank boxes before/after the month.
export default function DayCell({ date, payments, isToday, isSelected, isPast, onPress }) {
  const styles = useStyles()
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
      accessibilityLabel={t('calendar.dayA11y', { day: date.getDate(), count: payments.length })}
      style={({ pressed }) => [
        styles.cell,
        hasPayments && styles.cellPayments,
        isToday && styles.cellToday,
        isSelected && styles.cellSelected,
        pressed && styles.pressed,
      ]}
    >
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
  cellToday: {
    borderColor: c.ink,
  },
  cellSelected: {
    backgroundColor: c.ink,
    borderColor: c.ink,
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
