// Paya Pro: the plans and prices (Greece / EU). No free trial.
// Payments aren't connected yet: the screens show the plans and a checkout, and Subscribe
// says payments are coming soon (nothing is charged).

export const PRO_CURRENCY = 'EUR'

export const PLANS = {
  yearly: { id: 'yearly', price: 19.99, months: 12 },
  monthly: { id: 'monthly', price: 2.99, months: 1 },
}

export const PLAN_ORDER = ['yearly', 'monthly'] // yearly first: the one to push

export const FREE_MESSAGES_PER_MONTH = 15
export const PRO_MESSAGES_PER_DAY = 30

// Yearly per month (€1.67) and how much it saves over 12 monthly payments (44%).
export const perMonth = (plan) => Math.round((plan.price / plan.months) * 100) / 100
export const yearlySavingPercent = () =>
  Math.round((1 - PLANS.yearly.price / (PLANS.monthly.price * 12)) * 100)

// When a plan bought today would next renew.
export const renewalDate = (plan, from = new Date()) => {
  const d = new Date(from)
  d.setMonth(d.getMonth() + plan.months)
  return d
}
