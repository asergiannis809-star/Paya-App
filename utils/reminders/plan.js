import { formatDate, formatMoney, paymentsBetween } from '../subscriptions'
import { t } from '../../i18n'

export const REMINDER_HOUR = 9 // local time
export const DECIDE_HOUR = 19 // the payment-day "Paid, keep or cancel?" notification
export const PER_SUBSCRIPTION = 3 // upcoming payments scheduled ahead for each subscription
export const MAX_SCHEDULED = 60 // iOS keeps at most 64 pending local notifications

/**
 * Works out which reminders to schedule: for each subscription with "Remind me" on,
 * the next few payments, `daysBefore` days ahead at 9:00, and on each payment day at 19:00
 * a "Paid, keep or cancel?" nudge (kind 'decide', which opens Home's payment card; not for
 * a subscription the user chose to Keep, until then). Soonest first, capped.
 * Each subscription is expected to have { id, firstDate, cycle, customDays, reminder }.
 */
export function planReminders(subs, now = new Date()) {
  const horizon = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate() + 8)
  const plans = []
  for (const sub of subs) {
    if (!sub.reminder?.enabled || !sub.firstDate) continue
    const daysBefore = Number(sub.reminder.daysBefore) || 0
    let count = 0
    for (const payDate of paymentsBetween(sub.firstDate, sub.cycle, sub.customDays, now, horizon)) {
      const at = new Date(
        payDate.getFullYear(),
        payDate.getMonth(),
        payDate.getDate() - daysBefore,
        REMINDER_HOUR
      )
      if (at <= now) continue
      plans.push({ id: `reminder-${sub.id}-${payDate.getTime()}`, at, sub, payDate, daysBefore })
      const decideAt = new Date(payDate.getFullYear(), payDate.getMonth(), payDate.getDate(), DECIDE_HOUR)
      if (decideAt > now && !(sub.keptUntil && sub.keptUntil > payDate)) {
        plans.push({ id: `decide-${sub.id}-${payDate.getTime()}`, kind: 'decide', at: decideAt, sub, payDate })
      }
      if (++count >= PER_SUBSCRIPTION) break
    }
  }
  return plans.sort((a, b) => a.at - b.at).slice(0, MAX_SCHEDULED)
}

/**
 * Reminders that have already gone out in the last `days` days, newest first. Phones don't
 * keep a readable history of an app's notifications, so this rebuilds it from the same
 * schedule as planReminders: each payment's reminder, `daysBefore` days ahead at 9:00.
 * Skips reminders from before the subscription was added (`createdAt`).
 */
export function pastReminders(subs, now = new Date(), days = 30) {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days)
  const list = []
  for (const sub of subs) {
    if (!sub.reminder?.enabled || !sub.firstDate) continue
    const daysBefore = Number(sub.reminder.daysBefore) || 0
    // A payment up to `daysBefore` days from now may already have had its reminder.
    const until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysBefore)
    for (const payDate of paymentsBetween(sub.firstDate, sub.cycle, sub.customDays, from, until)) {
      const at = new Date(
        payDate.getFullYear(),
        payDate.getMonth(),
        payDate.getDate() - daysBefore,
        REMINDER_HOUR
      )
      if (at > now || at < from) continue
      if (sub.createdAt && at < sub.createdAt) continue
      list.push({ id: `reminder-${sub.id}-${payDate.getTime()}`, at, sub, payDate, daysBefore })
    }
  }
  return list.sort((a, b) => b.at - a.at)
}

// Notification text, in the current language.
export function reminderContent({ kind, sub, payDate, daysBefore }) {
  const name = sub.name
  if (kind === 'decide') {
    return {
      title: t('notifications.decideTitle', { name, amount: formatMoney(sub.price, sub.currency) }),
      body: t('notifications.decideBody'),
      data: { subscriptionId: sub.id, decide: true },
    }
  }
  const title =
    daysBefore === 0
      ? t('notifications.titleToday', { name })
      : daysBefore === 1
        ? t('notifications.titleTomorrow', { name })
        : t('notifications.titleDays', { name, count: daysBefore })
  return {
    title,
    body: t('notifications.body', {
      amount: formatMoney(sub.price, sub.currency),
      date: formatDate(payDate),
    }),
    data: { subscriptionId: sub.id },
  }
}
