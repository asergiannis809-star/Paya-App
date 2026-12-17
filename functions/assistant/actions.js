// Ask Paya's change tools. The model never saves anything itself: each change tool is checked
// here and, if valid, becomes an "action" that the app shows as a card with Confirm and
// Cancel. Only when the user taps Confirm does the app save it, with the same code its own
// screens use (utils/assistantActions.js). The model is told the outcome on the next turn.
//
// Lists here must match the app: utils/subscriptions.js (CATEGORIES, PAYMENT_METHODS,
// CURRENCIES, CYCLES, REMINDER_OPTIONS) and constants/expenses.js (EXPENSE_CATEGORIES).

import { randomUUID } from 'node:crypto'
import { iso, parseDay } from './data.js'

export const MAX_ACTIONS_PER_REPLY = 5

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF']
const CYCLES = ['weekly', 'monthly', 'yearly', 'custom']
const SUB_CATEGORIES = [
  'Streaming',
  'Music',
  'Software',
  'Utilities',
  'Health & fitness',
  'News',
  'Gaming',
  'Cloud storage',
  'Other',
]
const PAYMENT_METHODS = [
  'Credit card',
  'Debit card',
  'PayPal',
  'Apple Pay',
  'Google Pay',
  'Bank transfer',
  'Other',
]
const EXPENSE_CATEGORIES = [
  'Groceries',
  'Eating out',
  'Transport',
  'Rent & bills',
  'Shopping',
  'Health',
  'Entertainment',
  'Other',
]
const REMINDER_DAYS = [0, 1, 3, 7]
const STATUSES = ['active', 'paused', 'cancelled']
const BUDGET_MODES = ['fixed', 'income']

// ---------- Tool definitions ----------
// Not `strict`: these have many optional fields, past what strict schemas allow. Every input
// is checked below instead, and a bad one goes back to the model as an error to fix.

const obj = (properties, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const date = (what) => ({ type: 'string', description: `${what}, YYYY-MM-DD.` })
const money = (what) => ({ type: 'number', description: `${what}, greater than 0.` })
const currency = {
  type: 'string',
  enum: CURRENCIES,
  description: "Leave out to use the user's default currency (or the item's current one).",
}
const note = { type: 'string', description: 'Short note, up to 200 characters. Empty string clears it.' }
const subFields = {
  name: { type: 'string', description: 'Service name, e.g. "Netflix".' },
  price: money('Price per billing cycle'),
  currency,
  cycle: { type: 'string', enum: CYCLES },
  custom_days: { type: 'integer', description: 'Days between payments; only with cycle "custom".' },
  first_payment_date: date('Date of a payment (the first one, or any one: the rest follow from it)'),
  category: { type: 'string', enum: SUB_CATEGORIES },
  payment_method: { type: 'string', enum: PAYMENT_METHODS },
  trial_ends: date('When a free trial ends (only if there is one)'),
  notes: { type: 'string', description: 'Notes, up to 300 characters.' },
  reminder_days_before: {
    type: 'integer',
    enum: [-1, ...REMINDER_DAYS],
    description: 'Payment reminder: 0 = on the day, 1, 3 or 7 days before; -1 = no reminder.',
  },
}

const SHOWN =
  ' Nothing is saved until the user taps Confirm on the card this shows them.'

export const ACTION_TOOLS = [
  {
    name: 'add_subscription',
    description:
      'Prepare a new subscription for the user to confirm. Needs at least name, price, cycle and category; ask for anything important you can\'t infer (like the price). Defaults: today as the payment date, a reminder 3 days before.' +
      SHOWN,
    input_schema: obj(subFields, ['name', 'price', 'cycle', 'category']),
  },
  {
    name: 'edit_subscription',
    description:
      'Prepare changes to an existing subscription: give its id (from get_subscriptions) and only the fields that change. `status` pauses, cancels (in Paya only) or resumes it.' +
      SHOWN,
    input_schema: obj(
      {
        subscription_id: { type: 'string' },
        ...subFields,
        trial_ends: { type: 'string', description: 'YYYY-MM-DD, or "none" to remove the free trial.' },
        payment_method: { type: 'string', enum: [...PAYMENT_METHODS, 'none'] },
        status: { type: 'string', enum: STATUSES },
      },
      ['subscription_id']
    ),
  },
  {
    name: 'delete_subscription',
    description:
      'Prepare deleting a subscription (for mistakes or duplicates; to stop one, prefer edit_subscription with status "cancelled", which keeps its history).' +
      SHOWN,
    input_schema: obj({ subscription_id: { type: 'string' } }, ['subscription_id']),
  },
  {
    name: 'add_expense',
    description: 'Prepare a one-off expense (not a subscription). Date defaults to today.' + SHOWN,
    input_schema: obj(
      {
        amount: money('Amount'),
        currency,
        category: { type: 'string', enum: EXPENSE_CATEGORIES },
        date: date('Day of the expense'),
        note,
      },
      ['amount', 'category']
    ),
  },
  {
    name: 'edit_expense',
    description:
      'Prepare changes to an expense: its id (from get_spending) and only the fields that change.' + SHOWN,
    input_schema: obj(
      {
        expense_id: { type: 'string' },
        amount: money('Amount'),
        currency,
        category: { type: 'string', enum: EXPENSE_CATEGORIES },
        date: date('Day of the expense'),
        note,
      },
      ['expense_id']
    ),
  },
  {
    name: 'delete_expense',
    description: 'Prepare deleting an expense (id from get_spending).' + SHOWN,
    input_schema: obj({ expense_id: { type: 'string' } }, ['expense_id']),
  },
  {
    name: 'add_income',
    description:
      "Prepare income for the budget (Home → Add money), like a salary or a bonus. It counts toward the budget period it's dated in. Date defaults to today." +
      SHOWN,
    input_schema: obj({ amount: money('Amount'), currency, date: date('Day received'), note }, ['amount']),
  },
  {
    name: 'edit_income',
    description: 'Prepare changes to income already added: its id (from get_spending or get_budget) and only what changes.' + SHOWN,
    input_schema: obj(
      { income_id: { type: 'string' }, amount: money('Amount'), date: date('Day received'), note },
      ['income_id']
    ),
  },
  {
    name: 'delete_income',
    description: 'Prepare deleting income already added (id from get_spending or get_budget).' + SHOWN,
    input_schema: obj({ income_id: { type: 'string' } }, ['income_id']),
  },
  {
    name: 'update_budget_settings',
    description:
      'Prepare changes to the budget settings: the fixed monthly budget, whether the budget is a fixed amount or only the income logged, the day each budget period starts, and the default currency. Give only what changes.' +
      SHOWN,
    input_schema: obj({
      monthly_budget: money('Fixed monthly budget'),
      remove_monthly_budget: { type: 'boolean', description: 'true to remove the fixed monthly budget.' },
      budget_mode: {
        type: 'string',
        enum: BUDGET_MODES,
        description: '"fixed": the monthly budget plus any income added; "income": only the income logged each period.',
      },
      period_start_day: { type: 'integer', description: 'Day of the month each budget period starts, 1 to 28.' },
      default_currency: { type: 'string', enum: CURRENCIES },
    }),
  },
]

export const ACTION_NAMES = new Set(ACTION_TOOLS.map((tool) => tool.name))

// ---------- Checking ----------

class Invalid extends Error {}
const fail = (message) => {
  throw new Invalid(message)
}

const has = (input, key) => input[key] !== undefined && input[key] !== null

function checkMoney(value, field) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000) fail(`${field} must be a number greater than 0.`)
  return Math.round(n * 100) / 100
}

function checkEnum(value, list, field) {
  if (!list.includes(value)) fail(`${field} must be one of: ${list.join(', ')}.`)
  return value
}

// A date within ten years either way.
function checkDate(value, field, today) {
  const d = parseDay(value)
  if (!d) fail(`${field} must be a date like 2026-12-17.`)
  if (Math.abs(d - today) > 10 * 366 * 24 * 60 * 60 * 1000) fail(`${field} is too far from today.`)
  return iso(d)
}

function checkText(value, field, max) {
  if (typeof value !== 'string') fail(`${field} must be text.`)
  const text = value.trim()
  if (text.length > max) fail(`${field} must be at most ${max} characters.`)
  return text
}

// The fields shared by add_subscription and edit_subscription, checked and normalised.
function subscriptionChanges(input, data, { editing }) {
  const out = {}
  if (has(input, 'name')) {
    out.name = checkText(input.name, 'name', 60)
    if (!out.name) fail('name is empty.')
  }
  if (has(input, 'price')) out.price = checkMoney(input.price, 'price')
  if (has(input, 'currency')) out.currency = checkEnum(input.currency, CURRENCIES, 'currency')
  if (has(input, 'cycle')) out.cycle = checkEnum(input.cycle, CYCLES, 'cycle')
  if (has(input, 'custom_days')) {
    const days = Number(input.custom_days)
    if (!Number.isInteger(days) || days < 1 || days > 3650) fail('custom_days must be a whole number from 1 to 3650.')
    out.customDays = days
  }
  if (has(input, 'first_payment_date')) {
    out.firstPaymentDate = checkDate(input.first_payment_date, 'first_payment_date', data.today)
  }
  if (has(input, 'category')) out.category = checkEnum(input.category, SUB_CATEGORIES, 'category')
  if (has(input, 'payment_method')) {
    out.paymentMethod =
      editing && input.payment_method === 'none'
        ? null
        : checkEnum(input.payment_method, PAYMENT_METHODS, 'payment_method')
  }
  if (has(input, 'trial_ends')) {
    out.trialEndsAt =
      editing && input.trial_ends === 'none' ? null : checkDate(input.trial_ends, 'trial_ends', data.today)
  }
  if (has(input, 'notes')) out.notes = checkText(input.notes, 'notes', 300)
  if (has(input, 'reminder_days_before')) {
    const days = Number(input.reminder_days_before)
    if (days === -1) out.reminderDays = null
    else out.reminderDays = checkEnum(days, REMINDER_DAYS, 'reminder_days_before')
  }
  return out
}

const findSub = (data, id) =>
  data.subscriptions.find((s) => s.id === id) ?? fail('No subscription with that id. Use get_subscriptions to find it.')
const findTx = (data, id, type, tool) =>
  data.transactions.find((tx) => tx.id === id && tx.type === type) ??
  fail(`No ${type} with that id. Use ${tool} to find it.`)

// What a tool asks for → { type, params, target? } (params as the app expects them; dates
// as YYYY-MM-DD). Throws Invalid with a message for the model.
function prepare(name, input, data) {
  const def = data.settings.defaultCurrency
  switch (name) {
    case 'add_subscription': {
      const p = subscriptionChanges(input, data, { editing: false })
      ;['name', 'price', 'cycle', 'category'].forEach((k) => p[k] === undefined && fail(`${k} is required.`))
      if (p.cycle === 'custom' && !p.customDays) fail('custom_days is required with cycle "custom".')
      return {
        type: name,
        params: {
          name: p.name,
          price: p.price,
          currency: p.currency ?? def,
          cycle: p.cycle,
          customDays: p.cycle === 'custom' ? p.customDays : null,
          firstPaymentDate: p.firstPaymentDate ?? iso(data.today),
          category: p.category,
          paymentMethod: p.paymentMethod ?? null,
          trialEndsAt: p.trialEndsAt ?? null,
          notes: p.notes ?? '',
          reminderDays: p.reminderDays === undefined ? 3 : p.reminderDays,
        },
      }
    }
    case 'edit_subscription': {
      const sub = findSub(data, input.subscription_id)
      const changes = subscriptionChanges(input, data, { editing: true })
      if (has(input, 'status')) changes.status = checkEnum(input.status, STATUSES, 'status')
      const cycle = changes.cycle ?? sub.cycle
      if (cycle === 'custom' && !changes.customDays && sub.cycle !== 'custom') {
        fail('custom_days is required when switching to cycle "custom".')
      }
      if (changes.cycle && changes.cycle !== 'custom') changes.customDays = null
      if (!Object.keys(changes).length) fail('Nothing to change: give at least one field.')
      return { type: name, params: { id: sub.id, changes }, target: { name: sub.name } }
    }
    case 'delete_subscription': {
      const sub = findSub(data, input.subscription_id)
      return { type: name, params: { id: sub.id }, target: { name: sub.name } }
    }
    case 'add_expense':
      return {
        type: name,
        params: {
          amount: checkMoney(input.amount, 'amount'),
          currency: has(input, 'currency') ? checkEnum(input.currency, CURRENCIES, 'currency') : def,
          category: checkEnum(input.category, EXPENSE_CATEGORIES, 'category'),
          date: has(input, 'date') ? checkDate(input.date, 'date', data.today) : iso(data.today),
          note: has(input, 'note') ? checkText(input.note, 'note', 200) : '',
        },
      }
    case 'edit_expense': {
      const tx = findTx(data, input.expense_id, 'expense', 'get_spending')
      const changes = {}
      if (has(input, 'amount')) changes.amount = checkMoney(input.amount, 'amount')
      if (has(input, 'currency')) changes.currency = checkEnum(input.currency, CURRENCIES, 'currency')
      if (has(input, 'category')) changes.category = checkEnum(input.category, EXPENSE_CATEGORIES, 'category')
      if (has(input, 'date')) changes.date = checkDate(input.date, 'date', data.today)
      if (has(input, 'note')) changes.note = checkText(input.note, 'note', 200)
      if (!Object.keys(changes).length) fail('Nothing to change: give at least one field.')
      return { type: name, params: { id: tx.id, changes }, target: expenseTarget(tx) }
    }
    case 'delete_expense': {
      const tx = findTx(data, input.expense_id, 'expense', 'get_spending')
      return { type: name, params: { id: tx.id }, target: expenseTarget(tx) }
    }
    case 'add_income':
      return {
        type: name,
        params: {
          amount: checkMoney(input.amount, 'amount'),
          currency: has(input, 'currency') ? checkEnum(input.currency, CURRENCIES, 'currency') : budgetCurrency(data),
          date: has(input, 'date') ? checkDate(input.date, 'date', data.today) : iso(data.today),
          note: has(input, 'note') ? checkText(input.note, 'note', 200) : '',
        },
      }
    case 'edit_income': {
      const tx = findTx(data, input.income_id, 'income', 'get_spending')
      const changes = {}
      if (has(input, 'amount')) changes.amount = checkMoney(input.amount, 'amount')
      if (has(input, 'date')) changes.date = checkDate(input.date, 'date', data.today)
      if (has(input, 'note')) changes.note = checkText(input.note, 'note', 200)
      if (!Object.keys(changes).length) fail('Nothing to change: give at least one field.')
      return { type: name, params: { id: tx.id, changes }, target: incomeTarget(tx) }
    }
    case 'delete_income': {
      const tx = findTx(data, input.income_id, 'income', 'get_spending')
      return { type: name, params: { id: tx.id }, target: incomeTarget(tx) }
    }
    case 'update_budget_settings': {
      const changes = {}
      if (has(input, 'monthly_budget') && input.remove_monthly_budget === true) {
        fail('Give monthly_budget or remove_monthly_budget, not both.')
      }
      if (has(input, 'monthly_budget')) {
        changes.monthlyBudget = {
          amount: checkMoney(input.monthly_budget, 'monthly_budget'),
          currency: data.settings.monthlyBudget?.currency ?? input.default_currency ?? def,
        }
      }
      if (input.remove_monthly_budget === true) changes.monthlyBudget = null
      if (has(input, 'budget_mode')) changes.budgetMode = checkEnum(input.budget_mode, BUDGET_MODES, 'budget_mode')
      if (has(input, 'period_start_day')) {
        const day = Number(input.period_start_day)
        if (!Number.isInteger(day) || day < 1 || day > 28) fail('period_start_day must be 1 to 28.')
        changes.periodStartDay = day
      }
      if (has(input, 'default_currency')) {
        changes.defaultCurrency = checkEnum(input.default_currency, CURRENCIES, 'default_currency')
      }
      if (!Object.keys(changes).length) fail('Nothing to change: give at least one setting.')
      return {
        type: name,
        params: { changes },
        target: {
          monthlyBudget: data.settings.monthlyBudget,
          budgetMode: data.settings.budgetMode,
          periodStartDay: data.settings.periodStartDay,
          defaultCurrency: data.settings.defaultCurrency,
        },
      }
    }
    default:
      return fail(`Unknown tool ${name}`)
  }
}

const budgetCurrency = (data) => data.settings.monthlyBudget?.currency ?? data.settings.defaultCurrency

// What the card shows about the item being changed (its current values).
const expenseTarget = (tx) => ({
  amount: tx.amount,
  currency: tx.currency,
  category: tx.category,
  date: iso(tx.date),
  note: tx.note,
})
const incomeTarget = (tx) => ({ amount: tx.amount, currency: tx.currency, date: iso(tx.date), note: tx.note })

// Runs a change tool. Returns { action } (to show the user) or { error } (for the model).
export function prepareAction(name, input, data, countSoFar) {
  if (countSoFar >= MAX_ACTIONS_PER_REPLY) {
    return { error: `At most ${MAX_ACTIONS_PER_REPLY} changes per reply. Tell the user to confirm these first.` }
  }
  try {
    const prepared = prepare(name, input ?? {}, data)
    return { action: { id: randomUUID(), ...prepared, status: 'pending' } }
  } catch (err) {
    if (err instanceof Invalid) return { error: err.message }
    throw err
  }
}

// What the model sees after a change tool: not saved, waiting for the user.
export const waitingResult = (action) => ({
  status: 'shown_to_user_waiting_for_confirm',
  saved: false,
  prepared: { type: action.type, ...action.params },
})

// The outcome of the previous reply's cards, for the model (per-turn system message).
const OUTCOME = {
  done: 'the user confirmed it and it was saved',
  cancelled: 'the user cancelled it (nothing saved)',
  failed: 'the user confirmed it but saving failed (nothing saved)',
  pending: 'the user did not answer it before writing again (nothing saved; the card has expired)',
}
export function describeOutcomes(actions) {
  if (!actions?.length) return ''
  const lines = actions.map((a) => {
    const what = a.target?.name ?? a.params?.name ?? ''
    return `- ${a.type}${what ? ` (${what})` : ''}: ${OUTCOME[a.status] ?? OUTCOME.pending}`
  })
  return `What happened to the changes you prepared in your last reply:\n${lines.join('\n')}`
}
