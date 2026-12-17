// The user's Paya data, read on the server for Ask Paya, and the read-only tools built on it.
//
// The app saves dates as the user's local midnight (a Firestore Timestamp). The server runs
// in UTC, so every date is first turned into the user's calendar day ("2026-12-17") in their
// time zone, and all date maths is done on whole days (UTC midnights) from then on.
//
// The maths mirrors the app: utils/subscriptions.js (payment dates, monthly amounts),
// utils/spending.js (what was spent and what's still due) and Home (the budget jar).
// If those change, change this too.

const DAY = 24 * 60 * 60 * 1000

// ---------- Dates ----------

export function safeTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz })
    return tz
  } catch {
    return 'Europe/Athens'
  }
}

// Firestore Timestamp / Date → the user's calendar day as a UTC-midnight Date (or null).
function localDay(value, tz) {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null
  if (!date || isNaN(date)) return null
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
  return parseDay(ymd)
}

// "2026-12-17" → UTC-midnight Date (or null).
export function parseDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? ''))
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCMonth() === +m[2] - 1 ? d : null
}

export const iso = (d) => (d ? d.toISOString().slice(0, 10) : null)
const addDays = (d, n) => new Date(d.getTime() + n * DAY)
export const todayIn = (tz) => localDay(new Date(), tz)

// The date of the n-th payment after `first` (n = 0 is `first` itself).
function nthPayment(first, n, cycle, customDays) {
  switch (cycle) {
    case 'weekly':
      return addDays(first, 7 * n)
    case 'monthly':
    case 'yearly': {
      const months = cycle === 'yearly' ? 12 * n : n
      const y = first.getUTCFullYear()
      const m = first.getUTCMonth() + months
      // Keep e.g. "31st" as the last day of shorter months.
      const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
      return new Date(Date.UTC(y, m, Math.min(first.getUTCDate(), lastDay)))
    }
    case 'custom':
      return addDays(first, (Number(customDays) || 30) * n)
    default:
      return first
  }
}

// Every payment date from `first` within [from, to].
function paymentsBetween(first, cycle, customDays, from, to) {
  if (!first) return []
  const dates = []
  for (let n = 0, d = first; d <= to && n < 10000; n += 1, d = nthPayment(first, n, cycle, customDays)) {
    if (d >= from) dates.push(d)
  }
  return dates
}

function nextPayment(first, cycle, customDays, today) {
  if (!first) return null
  let n = 0
  let d = first
  while (d < today && n < 10000) {
    n += 1
    d = nthPayment(first, n, cycle, customDays)
  }
  return d
}

function monthlyAmount(price, cycle, customDays) {
  switch (cycle) {
    case 'weekly':
      return (price * 52) / 12
    case 'yearly':
      return price / 12
    case 'custom':
      return (price * 365.25) / 12 / (Number(customDays) || 30)
    default:
      return price
  }
}

// The budget period containing `day`: starts on `startDay` (1–28) each month.
function periodContaining(day, startDay) {
  const sd = Math.min(28, Math.max(1, Number(startDay) || 1))
  const y = day.getUTCFullYear()
  const month = day.getUTCDate() >= sd ? day.getUTCMonth() : day.getUTCMonth() - 1
  return {
    start: new Date(Date.UTC(y, month, sd)),
    end: new Date(Date.UTC(y, month + 1, sd - 1)),
  }
}

const round2 = (n) => Math.round(n * 100) / 100

// [{ amount, currency }] → { EUR: 12.5 }
function sumByCurrency(entries) {
  const totals = {}
  entries.forEach(({ amount, currency }) => {
    totals[currency] = round2((totals[currency] ?? 0) + (Number(amount) || 0))
  })
  return totals
}

// ---------- Loading ----------

const TX_HISTORY_DAYS = 400 // a bit over a year of transactions is plenty to answer from

// Loads everything the tools need, once per request.
export async function loadUserData(db, uid, tz) {
  const today = todayIn(tz)
  const since = new Date(Date.now() - TX_HISTORY_DAYS * DAY)
  const userRef = db.collection('users').doc(uid)
  const [userSnap, subsSnap, txSnap] = await Promise.all([
    userRef.get(),
    userRef.collection('subscriptions').get(),
    userRef.collection('transactions').where('date', '>=', since).get(),
  ])

  const subscriptions = subsSnap.docs.map((snap) => {
    const d = snap.data()
    const cycle = String(d.cycle ?? 'monthly').toLowerCase()
    const customDays = Number(d.customDays) || 30
    const price = Number(d.price) || 0
    const first = localDay(d.firstPaymentDate, tz) ?? localDay(d.nextDate, tz)
    const status = ['paused', 'cancelled'].includes(d.status) ? d.status : 'active'
    return {
      id: snap.id,
      name: String(d.name || 'Untitled'),
      category: d.category ?? 'Other',
      price,
      currency: d.currency ?? 'EUR',
      cycle,
      customDays,
      monthly: monthlyAmount(price, cycle, customDays),
      first,
      next: status === 'active' ? nextPayment(first, cycle, customDays, today) : null,
      status,
      statusChangedAt: localDay(d.statusChangedAt, tz),
      trialEndsAt: localDay(d.trialEndsAt, tz),
      reminder: d.reminder?.enabled ? { daysBefore: Number(d.reminder.daysBefore) || 0 } : null,
      paymentMethod: d.paymentMethod ?? null,
      addedOn: localDay(d.createdAt, tz),
    }
  })

  const transactions = txSnap.docs
    .map((snap) => {
      const d = snap.data()
      return {
        id: snap.id,
        type: ['income', 'subscription', 'saving'].includes(d.type) ? d.type : 'expense',
        amount: Number(d.amount) || 0,
        currency: d.currency ?? 'EUR',
        category: d.category ?? 'Other',
        date: localDay(d.date, tz),
        note: d.note ?? '',
        subscriptionId: d.subscriptionId ?? null,
        name: d.name ?? '',
        status: d.status === 'skipped' ? 'skipped' : 'paid',
      }
    })
    .filter((tx) => tx.date)

  const s = userSnap.data()?.settings ?? {}
  const settings = {
    defaultCurrency: s.defaultCurrency ?? 'EUR',
    monthlyBudget: s.monthlyBudget?.amount > 0 ? s.monthlyBudget : null,
    budgetMode: s.budgetMode === 'income' ? 'income' : 'fixed',
    periodStartDay: Number(s.periodStartDay) || 1,
    remindersEnabled: s.remindersEnabled !== false,
  }

  return { today, subscriptions, transactions, settings }
}

// ---------- Spending (mirrors utils/spending.js) ----------

// Entries in [from, to]: recorded expenses and subscription payments, plus subscription
// payments projected from today on (only where none is recorded yet). Skipped payments
// (the user said they didn't go out) are left out.
function spendingBetween(data, from, to) {
  const { subscriptions, transactions, today } = data
  const subsById = new Map(subscriptions.map((s) => [s.id, s]))
  const recorded = new Set()
  const out = []

  transactions.forEach((tx) => {
    if (tx.type === 'subscription') recorded.add(`${tx.subscriptionId}|${iso(tx.date)}`)
    if (tx.date < from || tx.date > to) return
    if (tx.type === 'expense') {
      out.push({ kind: 'expense', id: tx.id, date: tx.date, amount: tx.amount, currency: tx.currency, category: tx.category, note: tx.note })
    } else if (tx.type === 'subscription' && tx.status !== 'skipped') {
      const sub = subsById.get(tx.subscriptionId)
      out.push({
        kind: 'subscription',
        date: tx.date,
        amount: tx.amount,
        currency: tx.currency,
        name: sub?.name ?? tx.name,
        category: sub?.category ?? tx.category,
      })
    }
  })

  const start = from > today ? from : today
  if (start <= to) {
    subscriptions.forEach((sub) => {
      if (sub.status !== 'active') return
      paymentsBetween(sub.first, sub.cycle, sub.customDays, start, to).forEach((date) => {
        if (recorded.has(`${sub.id}|${iso(date)}`)) return
        out.push({
          kind: 'subscription',
          projected: true,
          date,
          amount: sub.price,
          currency: sub.currency,
          name: sub.name,
          category: sub.category,
        })
      })
    })
  }
  return out
}

// ---------- Tools ----------

const describeSub = (s) => ({
  id: s.id,
  name: s.name,
  status: s.status,
  price: s.price,
  currency: s.currency,
  cycle: s.cycle === 'custom' ? `every ${s.customDays} days` : s.cycle,
  monthly_equivalent: round2(s.monthly),
  category: s.category,
  next_payment: iso(s.next),
  first_payment: iso(s.first),
  trial_ends: iso(s.trialEndsAt),
  reminder: s.reminder ? `${s.reminder.daysBefore} day(s) before` : 'off',
  payment_method: s.paymentMethod,
  added_on: iso(s.addedOn),
  status_changed_on: iso(s.statusChangedAt),
})

function getSubscriptions(data, { status }) {
  const list = data.subscriptions
    .filter((s) => status === 'all' || s.status === status)
    .sort((a, b) => (a.next ?? Infinity) - (b.next ?? Infinity) || a.name.localeCompare(b.name))
  const active = data.subscriptions.filter((s) => s.status === 'active')
  return {
    count: list.length,
    subscriptions: list.map(describeSub),
    active_monthly_total: sumByCurrency(active.map((s) => ({ amount: s.monthly, currency: s.currency }))),
    active_yearly_total: sumByCurrency(active.map((s) => ({ amount: s.monthly * 12, currency: s.currency }))),
    reminders_switched_on_in_settings: data.settings.remindersEnabled,
  }
}

function getUpcomingPayments(data, { days }) {
  const n = Math.min(365, Math.max(1, Math.round(days)))
  const to = addDays(data.today, n - 1)
  const payments = spendingBetween(data, data.today, to)
    .filter((e) => e.kind === 'subscription' && e.projected)
    .sort((a, b) => a.date - b.date)
  const trials = data.subscriptions
    .filter((s) => s.status === 'active' && s.trialEndsAt && s.trialEndsAt >= data.today && s.trialEndsAt <= to)
    .map((s) => ({ name: s.name, trial_ends: iso(s.trialEndsAt) }))
  return {
    from: iso(data.today),
    to: iso(to),
    payments: payments.map((p) => ({ date: iso(p.date), name: p.name, amount: p.amount, currency: p.currency })),
    total: sumByCurrency(payments),
    trials_ending: trials,
  }
}

const MAX_LISTED = 80

function getSpending(data, { from, to }) {
  const lo = parseDay(from)
  const hi = parseDay(to)
  if (!lo || !hi) return { error: 'from and to must be dates like 2026-12-01' }
  if (hi < lo) return { error: '`to` is before `from`' }
  const entries = spendingBetween(data, lo, hi).sort((a, b) => b.date - a.date)

  const byCategory = {}
  const bySubscription = {}
  entries.forEach((e) => {
    const key = `${e.category} (${e.currency})`
    byCategory[key] = round2((byCategory[key] ?? 0) + e.amount)
    if (e.kind === 'subscription') {
      const k = `${e.name} (${e.currency})`
      bySubscription[k] = round2((bySubscription[k] ?? 0) + e.amount)
    }
  })
  const past = entries.filter((e) => !e.projected)
  const expenses = entries.filter((e) => e.kind === 'expense')
  return {
    from: iso(lo),
    to: iso(hi),
    total: sumByCurrency(entries),
    spent_so_far: sumByCurrency(past),
    still_due: sumByCurrency(entries.filter((e) => e.projected)),
    subscriptions_total: sumByCurrency(entries.filter((e) => e.kind === 'subscription')),
    expenses_total: sumByCurrency(expenses),
    by_category: byCategory,
    by_subscription: bySubscription,
    expenses: expenses.slice(0, MAX_LISTED).map((e) => ({
      id: e.id,
      date: iso(e.date),
      amount: e.amount,
      currency: e.currency,
      category: e.category,
      note: e.note || undefined,
    })),
    expenses_not_listed: Math.max(0, expenses.length - MAX_LISTED),
    // Money added to the budget (income) in these dates: not spending, listed for editing.
    income_added: incomeBetween(data, lo, hi),
    oldest_data_available: iso(addDays(data.today, -TX_HISTORY_DAYS + 1)),
  }
}

// Income (Home → Add money) dated within [from, to], newest first.
function incomeBetween(data, from, to) {
  return data.transactions
    .filter((tx) => tx.type === 'income' && tx.date >= from && tx.date <= to)
    .sort((a, b) => b.date - a.date)
    .slice(0, MAX_LISTED)
    .map((tx) => ({ id: tx.id, date: iso(tx.date), amount: tx.amount, currency: tx.currency, note: tx.note || undefined }))
}

// Mirrors the jar on Home.
function getBudget(data) {
  const { settings, today, transactions } = data
  const period = periodContaining(today, settings.periodStartDay)
  const spending = spendingBetween(data, period.start, period.end)
  const incomeMode = settings.budgetMode === 'income'
  const budget = incomeMode
    ? { amount: 0, currency: settings.defaultCurrency }
    : settings.monthlyBudget
  const main = budget?.currency ?? settings.defaultCurrency
  const income = sumByCurrency(
    transactions.filter((tx) => tx.type === 'income' && tx.date >= period.start && tx.date <= period.end)
  )[main] ?? 0
  const paid = sumByCurrency(spending.filter((e) => e.date <= today))[main] ?? 0
  const due = sumByCurrency(spending.filter((e) => e.date > today))[main] ?? 0
  const savings = sumByCurrency(transactions.filter((tx) => tx.type === 'saving'))

  const result = {
    period: { from: iso(period.start), to: iso(period.end), days_left: Math.round((period.end - today) / DAY) + 1 },
    currency: main,
    budget_mode: incomeMode ? 'based on income logged this period' : 'fixed monthly budget',
    spent_so_far: round2(paid),
    subscriptions_still_due_this_period: round2(due),
    savings_jar_total: savings,
    period_starts_on_day: settings.periodStartDay,
    default_currency: settings.defaultCurrency,
    income_entries_this_period: incomeBetween(data, period.start, period.end),
  }
  if (!budget) {
    result.budget = null
    result.note = 'No monthly budget is set (Settings → Monthly budget).'
  } else {
    const total = round2(budget.amount + income)
    result.monthly_budget = incomeMode ? null : budget.amount
    result.income_added_this_period = round2(income)
    result.budget_this_period = total
    result.left_to_spend = round2(Math.max(0, total - paid))
    result.over_budget_by = paid > total ? round2(paid - total) : 0
    result.left_after_due_subscriptions = round2(total - paid - due)
  }
  return result
}

export function runTool(name, input, data) {
  switch (name) {
    case 'get_subscriptions':
      return getSubscriptions(data, input)
    case 'get_upcoming_payments':
      return getUpcomingPayments(data, input)
    case 'get_spending':
      return getSpending(data, input)
    case 'get_budget':
      return getBudget(data)
    default:
      return { error: `Unknown tool ${name}` }
  }
}
