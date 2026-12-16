// Everyday spending categories for one-off expenses (separate from the subscription
// categories in utils/subscriptions.js). `key` is the value saved in Firestore, so it stays
// in English; the label comes from the translations: expenseCategoryLabel(key).
// `icon` is an Ionicons name; `color` tints the chip and (later) charts.
export const EXPENSE_CATEGORIES = [
  { key: 'Groceries', icon: 'cart-outline', color: '#5E8B6A' },
  { key: 'Eating out', icon: 'restaurant-outline', color: '#D9534F' },
  { key: 'Transport', icon: 'bus-outline', color: '#6FA8C7' },
  { key: 'Rent & bills', icon: 'home-outline', color: '#C9A23A' },
  { key: 'Shopping', icon: 'bag-handle-outline', color: '#B8A6E0' },
  { key: 'Health', icon: 'medkit-outline', color: '#5FA89A' },
  { key: 'Entertainment', icon: 'film-outline', color: '#C98A5E' },
  { key: 'Other', icon: 'ellipsis-horizontal', color: '#8C8780' },
]

export const expenseCategory = (key) =>
  EXPENSE_CATEGORIES.find((c) => c.key === key) ?? EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1]
