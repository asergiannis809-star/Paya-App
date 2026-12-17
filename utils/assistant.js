import { httpsCallable } from 'firebase/functions'
import { collection, doc, getDocs, writeBatch } from 'firebase/firestore'
import { db, functions } from '../firebase/config'
import { toDate } from './dates'

// Ask Paya: talks to the askPaya Cloud Function (functions/index.js), which holds the AI key,
// reads the user's data on the server and saves each chat in two documents with the same id:
// users/{uid}/assistantChats/{id} (what the app shows) and users/{uid}/assistantApi/{id}
// (the full AI conversation, never read by the app).

const call = httpsCallable(functions, 'askPaya', { timeout: 120000 })

// The phone's time zone, so "today" and payment dates match what the user sees.
const deviceTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null
  } catch {
    return null
  }
}

// Sends one message. Leave chatId out to start a new chat.
// Returns { chatId, reply, actions (change cards), remainingToday }.
export async function askPaya({ chatId, message, language }) {
  const { data } = await call({ chatId: chatId ?? null, message, language, timeZone: deviceTimeZone() })
  return data
}

// Why a call failed, as a key under assistant.errors in the translations.
export function assistantErrorKey(err) {
  const reason = err?.details?.reason
  if (reason === 'daily-limit') return 'limit'
  if (reason === 'chat-full' || reason === 'chat-missing') return 'full'
  if (reason === 'busy') return 'busy'
  if (err?.code === 'functions/unavailable' || err?.code === 'functions/deadline-exceeded') return 'unavailable'
  return 'generic'
}

// A chat document → what the screens use.
export const toChat = (snap) => {
  const data = snap.data()
  return {
    id: snap.id,
    title: data.title ?? '',
    preview: data.preview ?? '',
    messageCount: data.messageCount ?? data.display?.length ?? 0,
    updatedAt: toDate(data.updatedAt),
    messages: (data.display ?? []).map((m, i) => ({
      id: `${snap.id}-${i}`,
      role: m.role === 'user' ? 'user' : 'assistant',
      text: String(m.text ?? ''),
      actions: m.actions ?? [], // change cards (see utils/assistantActions.js)
    })),
  }
}

export const chatsCollection = (uid) => collection(db, 'users', uid, 'assistantChats')

// Deletes chats (both of each chat's documents).
export async function deleteChats(uid, chatIds) {
  for (let i = 0; i < chatIds.length; i += 200) {
    const batch = writeBatch(db)
    chatIds.slice(i, i + 200).forEach((id) => {
      batch.delete(doc(db, 'users', uid, 'assistantChats', id))
      batch.delete(doc(db, 'users', uid, 'assistantApi', id))
    })
    await batch.commit()
  }
}

export async function deleteAllChats(uid) {
  const snapshot = await getDocs(chatsCollection(uid))
  await deleteChats(uid, snapshot.docs.map((d) => d.id))
}
