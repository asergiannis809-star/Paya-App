import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import {
  addExpense,
  addIncome,
  clearRecordedPayments,
  deleteTransaction,
  updateExpense,
} from '../hooks/useTransactions'
import { parseIsoDate } from './dates'
import { startOfDay } from './subscriptions'

// Ask Paya's changes (see functions/assistant/actions.js). The server only prepares them;
// they're saved here, from the app, when the user taps Confirm on the card, with the same
// writes the app's own screens make (Add / Edit subscription, Add expense, Home → Add money,
// Settings → Monthly budget). Firestore rules apply as for any other change.

const day = (text) => {
  const date = parseIsoDate(text)
  if (!date) throw new Error(`Bad date ${text}`)
  return Timestamp.fromDate(startOfDay(date))
}

// Subscription fields from an action → the Firestore fields the subscription form saves.
function subscriptionFields(p) {
  const out = {}
  ;['name', 'price', 'currency', 'cycle', 'customDays', 'category', 'paymentMethod', 'notes'].forEach(
    (key) => {
      if (p[key] !== undefined) out[key] = p[key]
    }
  )
  if (p.firstPaymentDate !== undefined) out.firstPaymentDate = day(p.firstPaymentDate)
  if (p.trialEndsAt !== undefined) out.trialEndsAt = p.trialEndsAt ? day(p.trialEndsAt) : null
  if (p.reminderDays !== undefined) {
    out.reminder = { enabled: p.reminderDays !== null, daysBefore: p.reminderDays }
  }
  return out
}

/**
 * Saves one confirmed action. Throws on failure (the card shows the error).
 * `ctx`: { uid, transactions (useTransactions), updateSettings (useUserSettings) }.
 */
export async function runAssistantAction(action, { uid, transactions, updateSettings }) {
  const { type, params } = action
  const subRef = (id) => doc(db, 'users', uid, 'subscriptions', id)
  switch (type) {
    case 'add_subscription':
      await addDoc(collection(db, 'users', uid, 'subscriptions'), {
        ...subscriptionFields(params),
        presetId: null,
        createdAt: serverTimestamp(),
      })
      return
    case 'edit_subscription': {
      const { status, ...changes } = params.changes
      const fields = subscriptionFields(changes)
      if (status) {
        fields.status = status
        fields.statusChangedAt = serverTimestamp()
      }
      await updateDoc(subRef(params.id), { ...fields, updatedAt: serverTimestamp() })
      // New payment dates: this month's recorded payments are recorded again on the new
      // dates (as Edit subscription does).
      if (['firstPaymentDate', 'cycle', 'customDays'].some((k) => changes[k] !== undefined)) {
        const now = new Date()
        await clearRecordedPayments(uid, transactions, params.id, new Date(now.getFullYear(), now.getMonth(), 1))
      }
      return
    }
    case 'delete_subscription':
      await deleteDoc(subRef(params.id))
      return
    case 'add_expense':
      await addExpense(uid, { ...params, date: parseIsoDate(params.date) })
      return
    case 'edit_expense': {
      const tx = transactions.find((t) => t.id === params.id)
      if (!tx) throw new Error('This expense no longer exists.')
      const c = params.changes
      await updateExpense(uid, tx.id, {
        amount: c.amount ?? tx.amount,
        currency: c.currency ?? tx.currency,
        category: c.category ?? tx.category,
        date: c.date ? parseIsoDate(c.date) : tx.date,
        note: c.note ?? tx.note ?? '',
      })
      return
    }
    case 'add_income':
      await addIncome(uid, { ...params, date: parseIsoDate(params.date) })
      return
    case 'edit_income': {
      const c = params.changes
      const fields = { updatedAt: serverTimestamp() }
      if (c.amount !== undefined) fields.amount = Math.round(c.amount * 100) / 100
      if (c.date !== undefined) fields.date = day(c.date)
      if (c.note !== undefined) fields.note = c.note
      await updateDoc(doc(db, 'users', uid, 'transactions', params.id), fields)
      return
    }
    case 'delete_expense':
    case 'delete_income':
      await deleteTransaction(uid, params.id)
      return
    case 'update_budget_settings':
      await updateSettings(params.changes)
      return
    default:
      throw new Error(`Unknown action ${type}`)
  }
}

// Records what the user did with a card ('done' | 'cancelled' | 'failed') on its message in
// the chat, so the chat history shows it and Ask Paya is told on the next message.
export async function setActionStatus(uid, chatId, actionId, status) {
  const ref = doc(db, 'users', uid, 'assistantChats', chatId)
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists()) return
    const display = (snap.data().display ?? []).map((m) =>
      m.actions?.some((a) => a.id === actionId)
        ? { ...m, actions: m.actions.map((a) => (a.id === actionId ? { ...a, status } : a)) }
        : m
    )
    tx.update(ref, { display })
  })
}
