import { formatShortDate, startOfDay } from './subscriptions'

// Budget periods. A period starts on the same day every month (Settings → Period starts on,
// 1–28, e.g. payday) and ends the day before that day next month. With day 1 a period is
// simply a calendar month.

export const PERIOD_START_DAYS = Array.from({ length: 28 }, (_, i) => i + 1)

const clampDay = (day) => Math.min(28, Math.max(1, Number(day) || 1))

// The period a date falls in: { start, end } (whole days, both included).
export function periodContaining(date, startDay = 1) {
  const d = startOfDay(date)
  const sd = clampDay(startDay)
  const month = d.getDate() >= sd ? d.getMonth() : d.getMonth() - 1
  return {
    start: new Date(d.getFullYear(), month, sd),
    end: new Date(d.getFullYear(), month + 1, sd - 1), // day 0 = last day of the month
  }
}

// The period before `period`.
export const previousPeriod = (period, startDay = 1) =>
  periodContaining(
    new Date(period.start.getFullYear(), period.start.getMonth(), period.start.getDate() - 1),
    startDay
  )

// "25 Nov – 24 Dec"
export const formatPeriod = ({ start, end }) => `${formatShortDate(start)} – ${formatShortDate(end)}`
