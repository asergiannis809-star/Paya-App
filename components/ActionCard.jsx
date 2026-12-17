import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import { categoryLabel, expenseCategoryLabel, paymentMethodLabel } from '../i18n'
import { cycleLabel, formatMoney, formatShortDate } from '../utils/subscriptions'
import { parseIsoDate } from '../utils/dates'

/**
 * A change Ask Paya prepared, shown under its reply: what will change (old values struck
 * through where it edits something), with Confirm and Cancel. Nothing is saved until Confirm.
 * - `action`: { id, type, params, target, status }, from the server (functions/assistant/actions.js).
 *   status: 'pending' | 'saving' | 'done' | 'cancelled' | 'failed' | 'expired'.
 * - `subscriptions`: the user's subscriptions (to show current values when editing one).
 * - `disabled`: Confirm and Cancel can't be used (Ask Paya is answering).
 * - `error`: why saving failed (shown under it, with Confirm to try again).
 */
export default function ActionCard({ action, subscriptions, disabled, error, onConfirm, onCancel }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const { icon, title, lines, danger } = describe(action, subscriptions, t)
  const { status } = action
  const open = status === 'pending' || status === 'failed'

  return (
    <View style={[styles.card, !open && status !== 'saving' && styles.cardSettled]}>
      <View style={styles.header}>
        <View style={[styles.icon, danger && styles.iconDanger]}>
          <Ionicons name={icon} size={16} color={danger ? colors.ivory : colors.hero} />
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      </View>

      {lines.length > 0 && (
        <View style={styles.lines}>
          {lines.map((line) => (
            <View key={line.label} style={styles.line}>
              <Text style={styles.label}>{line.label}</Text>
              <Text style={styles.value}>
                {line.before != null && line.before !== line.value && (
                  <Text style={styles.before}>{`${line.before}`}</Text>
                )}
                {line.before != null && line.before !== line.value ? '  →  ' : ''}
                {line.value}
              </Text>
            </View>
          ))}
        </View>
      )}

      {error && status === 'failed' && <Text style={styles.error}>{error}</Text>}

      {open ? (
        <View style={styles.buttons}>
          <Pressable
            onPress={onCancel}
            disabled={disabled}
            accessibilityRole="button"
            style={({ pressed }) => [styles.cancel, (pressed || disabled) && styles.pressed]}
          >
            <Text style={styles.cancelText}>{t('assistant.action.cancel')}</Text>
          </Pressable>
          <Pressable
            onPress={onConfirm}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`${t('assistant.action.confirm')}: ${title}`}
            style={({ pressed }) => [
              styles.confirm,
              danger && styles.confirmDanger,
              (pressed || disabled) && styles.pressed,
            ]}
          >
            <Text style={styles.confirmText}>
              {t(status === 'failed' ? 'assistant.action.retry' : 'assistant.action.confirm')}
            </Text>
          </Pressable>
        </View>
      ) : status === 'saving' ? (
        <ActivityIndicator style={styles.saving} color={colors.ink} />
      ) : (
        <View style={styles.result} accessibilityLiveRegion="polite">
          <Ionicons
            name={status === 'done' ? 'checkmark-circle' : status === 'cancelled' ? 'close-circle-outline' : 'time-outline'}
            size={16}
            color={status === 'done' ? colors.ink : colors.stone}
          />
          <Text style={[styles.resultText, status === 'done' && styles.resultDone]}>
            {t(`assistant.action.status.${status}`)}
          </Text>
        </View>
      )}
    </View>
  )
}

// ---- What a card says ----

const money = (amount, currency) => formatMoney(amount, currency)
const date = (text) => (text ? formatShortDate(parseIsoDate(text)) : null)
const reminder = (days, t) =>
  days === null || days === undefined ? t('assistant.field.off') : t('assistant.field.reminderBefore', { when: t(`reminders.${days}`) })

// Lines for subscription fields (`p`), with current values from `sub` when editing.
function subscriptionLines(p, sub, t) {
  const lines = []
  const add = (label, value, before) => lines.push({ label: t(`assistant.field.${label}`), value, before })
  const now = sub ?? {}
  if (p.name !== undefined) add('name', p.name, sub ? now.name : null)
  if (p.price !== undefined || p.currency !== undefined) {
    add(
      'price',
      money(p.price ?? now.price, p.currency ?? now.currency),
      sub ? money(now.price, now.currency) : null
    )
  }
  if (p.cycle !== undefined || p.customDays) {
    add(
      'cycle',
      cycleLabel(p.cycle ?? now.cycle, p.customDays ?? now.customDays),
      sub ? cycleLabel(now.cycle, now.customDays) : null
    )
  }
  if (p.firstPaymentDate !== undefined) {
    add(sub ? 'paymentDate' : 'firstPayment', date(p.firstPaymentDate), sub?.nextDate ? formatShortDate(sub.nextDate) : null)
  }
  if (p.category !== undefined) add('category', categoryLabel(p.category), sub ? categoryLabel(now.category) : null)
  if (p.paymentMethod !== undefined && (sub || p.paymentMethod)) {
    add('paymentMethod', p.paymentMethod ? paymentMethodLabel(p.paymentMethod) : t('assistant.field.none'))
  }
  if (p.trialEndsAt !== undefined && (sub || p.trialEndsAt)) {
    add('trial', p.trialEndsAt ? date(p.trialEndsAt) : t('assistant.field.none'))
  }
  if (p.reminderDays !== undefined) add('reminder', reminder(p.reminderDays, t))
  if (p.notes) add('notes', p.notes)
  if (p.status !== undefined) add('status', t(`assistant.field.statuses.${p.status}`), sub ? t(`assistant.field.statuses.${now.status}`) : null)
  return lines
}

// Lines for an expense or income: new values (`c`), current ones (`before`) when editing.
function moneyLines(c, before, t, { category = true } = {}) {
  const lines = []
  const add = (label, value, was) => lines.push({ label: t(`assistant.field.${label}`), value, before: was })
  const b = before ?? {}
  if (c.amount !== undefined || c.currency !== undefined) {
    add('amount', money(c.amount ?? b.amount, c.currency ?? b.currency), before ? money(b.amount, b.currency) : null)
  }
  if (category && c.category !== undefined) {
    add('category', expenseCategoryLabel(c.category), before ? expenseCategoryLabel(b.category) : null)
  }
  if (c.date !== undefined) add('date', date(c.date), before ? date(b.date) : null)
  if (c.note) add('note', c.note, before?.note || null)
  return lines
}

function describe(action, subscriptions, t) {
  const { type, params = {}, target = {} } = action
  const title = (key, values) => t(`assistant.action.titles.${key}`, values)
  switch (type) {
    case 'add_subscription':
      return { icon: 'add', title: title('addSubscription'), lines: subscriptionLines(params, null, t) }
    case 'edit_subscription': {
      const sub = subscriptions.find((s) => s.id === params.id)
      const name = sub?.name ?? target.name ?? ''
      const keys = Object.keys(params.changes ?? {})
      // Only pausing, cancelling or resuming: say so in the title.
      if (keys.length === 1 && keys[0] === 'status') {
        const status = params.changes.status
        return {
          icon: status === 'active' ? 'play' : status === 'paused' ? 'pause' : 'stop',
          title: title(status === 'active' ? 'resume' : status === 'paused' ? 'pause' : 'cancel', { name }),
          lines: [],
          danger: status === 'cancelled',
        }
      }
      return { icon: 'create-outline', title: title('editSubscription', { name }), lines: subscriptionLines(params.changes, sub, t) }
    }
    case 'delete_subscription': {
      const name = subscriptions.find((s) => s.id === params.id)?.name ?? target.name ?? ''
      return { icon: 'trash-outline', title: title('deleteSubscription', { name }), lines: [], danger: true }
    }
    case 'add_expense':
      return { icon: 'add', title: title('addExpense'), lines: moneyLines(params, null, t) }
    case 'edit_expense':
      return { icon: 'create-outline', title: title('editExpense'), lines: moneyLines(params.changes ?? {}, target, t) }
    case 'delete_expense':
      return { icon: 'trash-outline', title: title('deleteExpense'), lines: moneyLines(target, null, t), danger: true }
    case 'add_income':
      return { icon: 'add', title: title('addIncome'), lines: moneyLines(params, null, t, { category: false }) }
    case 'edit_income':
      return {
        icon: 'create-outline',
        title: title('editIncome'),
        lines: moneyLines(params.changes ?? {}, target, t, { category: false }),
      }
    case 'delete_income':
      return {
        icon: 'trash-outline',
        title: title('deleteIncome'),
        lines: moneyLines(target, null, t, { category: false }),
        danger: true,
      }
    case 'update_budget_settings': {
      const c = params.changes ?? {}
      const lines = []
      const add = (label, value, before) => lines.push({ label: t(`assistant.field.${label}`), value, before })
      if (c.monthlyBudget !== undefined) {
        const was = target.monthlyBudget ? money(target.monthlyBudget.amount, target.monthlyBudget.currency) : t('assistant.field.none')
        add('monthlyBudget', c.monthlyBudget ? money(c.monthlyBudget.amount, c.monthlyBudget.currency) : t('assistant.field.none'), was)
      }
      if (c.budgetMode !== undefined) {
        add('budgetMode', t(`assistant.field.modes.${c.budgetMode}`), target.budgetMode ? t(`assistant.field.modes.${target.budgetMode}`) : null)
      }
      if (c.periodStartDay !== undefined) add('periodStart', String(c.periodStartDay), target.periodStartDay ? String(target.periodStartDay) : null)
      if (c.defaultCurrency !== undefined) add('defaultCurrency', c.defaultCurrency, target.defaultCurrency ?? null)
      return { icon: 'wallet-outline', title: title('budgetSettings'), lines }
    }
    default:
      return { icon: 'help-outline', title: type, lines: [] }
  }
}

const useStyles = makeStyles((c) => ({
  card: {
    alignSelf: 'stretch',
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    padding: 14,
    marginTop: 8,
    marginRight: 24,
  },
  cardSettled: {
    opacity: 0.75,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDanger: {
    backgroundColor: c.error,
  },
  title: {
    flex: 1,
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  lines: {
    marginTop: 10,
    gap: 6,
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  label: {
    color: c.stone,
    fontSize: 13,
  },
  value: {
    flexShrink: 1,
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
  },
  before: {
    color: c.stone,
    fontWeight: '400',
    textDecorationLine: 'line-through',
  },
  error: {
    color: c.error,
    fontSize: 13,
    marginTop: 10,
  },
  buttons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  cancel: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: 11,
    alignItems: 'center',
  },
  cancelText: {
    color: c.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  confirm: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: c.ink,
    paddingVertical: 11,
    alignItems: 'center',
  },
  confirmDanger: {
    backgroundColor: c.error,
  },
  confirmText: {
    color: c.ivory,
    fontSize: 14,
    fontWeight: '700',
  },
  saving: {
    marginTop: 14,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  resultText: {
    color: c.stone,
    fontSize: 13,
    fontWeight: '600',
  },
  resultDone: {
    color: c.ink,
  },
  pressed: {
    opacity: 0.6,
  },
}))
