// Small date helpers shared across the app.

// Firestore Timestamp, Date, string or number → Date (null when missing).
export const toDate = (v) => (v?.toDate ? v.toDate() : v ? new Date(v) : null)

// Date → "2026-11-24" (local date; '' when missing). Used for route params and the
// web date input.
export const isoDate = (d) =>
  d
    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    : ''

// "2026-11-24" → Date at local midnight; null if it isn't in that form.
export const parseIsoDate = (text) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof text === 'string' ? text : '')
  return match ? new Date(+match[1], +match[2] - 1, +match[3]) : null
}
