import { View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useTheme } from '../context/ThemeContext'
import { expenseCategory } from '../constants/expenses'

// Round icon for a one-off expense: the category's icon on a soft tint of its colour
// (the expense counterpart of SubscriptionAvatar).
export default function ExpenseIcon({ category, size = 40, radius = size / 2 }) {
  const { dark } = useTheme()
  const c = expenseCategory(category)
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: `${c.color}${dark ? '33' : '22'}`,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={c.icon} size={Math.round(size * 0.5)} color={c.color} />
    </View>
  )
}
