import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { defineSecret } from 'firebase-functions/params'
import { logger } from 'firebase-functions'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import Anthropic from '@anthropic-ai/sdk'
import { SYSTEM_PROMPT, TOOLS } from './assistant/prompt.js'
import { iso, loadUserData, runTool, safeTimeZone, todayIn } from './assistant/data.js'
import { ACTION_NAMES, describeOutcomes, prepareAction, waitingResult } from './assistant/actions.js'

initializeApp()
const db = getFirestore()

// Set once with: firebase functions:secrets:set ANTHROPIC_API_KEY
// It lives in Google Secret Manager and is only ever seen by this function, never by the app.
const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY')

// Claude Haiku 5.5: fast and about 40× cheaper than Opus (around €0.001 per message), and
// enough for reading the user's data and answering briefly. For deeper answers, use
// 'claude-opus-5-5' (and add back server-side fallbacks, which Haiku doesn't have).
const MODEL = 'claude-haiku-5-5'
const DAILY_LIMIT = 30 // messages per user per day
const MAX_MESSAGE_LENGTH = 1000
const MAX_TURNS = 40 // messages per chat before the app has to start a new one
const MAX_CHAT_SIZE = 600_000 // characters of saved history (a Firestore doc holds about 1 MB)
const MAX_TOOL_ROUNDS = 6

const LANGUAGES = { en: 'English', el: 'Greek' }

// Ask Paya: the app sends one message (and the chat it belongs to); this answers it.
//
// Each chat is saved in two documents with the same id:
//   users/{uid}/assistantChats/{chatId}: what the app shows (small, so the chat list loads
//     fast): title, preview (start of the last reply), display: [{ role, text, at }],
//     createdAt, updatedAt.
//   users/{uid}/assistantApi/{chatId}: { api }, the full conversation exactly as sent to and
//     returned by Claude (JSON). It's only ever appended to and replayed unchanged, which
//     the model requires. The app never reads it.
// Only this function creates them. The user can read and delete them, and the app updates
// one thing: the status of a change card in `display` when they tap Confirm or Cancel.
//
// Changes: the model's change tools (assistant/actions.js) save nothing. Each becomes an
// action ({ id, type, params, target, status: 'pending' }) returned with the reply and kept
// on its message in `display`; the app shows it as a card, and saves it only if the user
// taps Confirm. On the next message, the model is told what happened to each one.
export const askPaya = onCall(
  {
    region: 'europe-west1',
    secrets: [ANTHROPIC_API_KEY],
    timeoutSeconds: 120,
    memory: '512MiB',
    maxInstances: 10,
  },
  async (request) => {
    const uid = request.auth?.uid
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to use Ask Paya.')

    // ----- Input -----
    const { chatId: givenChatId, message: rawMessage, language: rawLanguage, timeZone } =
      request.data ?? {}
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : ''
    if (!message || message.length > MAX_MESSAGE_LENGTH) {
      throw new HttpsError('invalid-argument', `Message must be 1–${MAX_MESSAGE_LENGTH} characters.`)
    }
    if (givenChatId != null && !/^[A-Za-z0-9]{10,40}$/.test(givenChatId)) {
      throw new HttpsError('invalid-argument', 'Bad chat id.')
    }
    const language = LANGUAGES[rawLanguage] ? rawLanguage : 'en'
    const tz = safeTimeZone(typeof timeZone === 'string' ? timeZone : 'Europe/Athens')

    const userRef = db.collection('users').doc(uid)
    const chatRef = givenChatId
      ? userRef.collection('assistantChats').doc(givenChatId)
      : userRef.collection('assistantChats').doc()
    const apiRef = userRef.collection('assistantApi').doc(chatRef.id)

    // ----- Daily limit (counted per day in the user's time zone) -----
    const usageRef = userRef.collection('assistantUsage').doc(iso(todayIn(tz)))
    const usedToday = await db.runTransaction(async (tx) => {
      const used = (await tx.get(usageRef)).data()?.count ?? 0
      if (used >= DAILY_LIMIT) return null // over the limit: nothing counted
      tx.set(usageRef, { count: used + 1, updatedAt: Timestamp.now() }, { merge: true })
      return used + 1
    })
    if (usedToday === null) {
      throw new HttpsError('resource-exhausted', 'Daily limit reached.', { reason: 'daily-limit' })
    }

    // ----- History -----
    let history = []
    let display = []
    let createdAt = Timestamp.now()
    if (givenChatId) {
      const [snap, apiSnap] = await Promise.all([chatRef.get(), apiRef.get()])
      if (!snap.exists) throw new HttpsError('not-found', 'Chat not found.', { reason: 'chat-missing' })
      const chat = snap.data()
      // Chats from the first version kept the conversation in the chat document itself.
      const api = apiSnap.data()?.api ?? chat.api ?? '[]'
      if ((chat.display?.length ?? 0) >= MAX_TURNS * 2 || api.length > MAX_CHAT_SIZE) {
        throw new HttpsError('failed-precondition', 'This chat is full.', { reason: 'chat-full' })
      }
      history = JSON.parse(api)
      display = chat.display ?? []
      createdAt = chat.createdAt ?? createdAt
    }

    // The change cards from the last reply: tell the model what the user did with them, and
    // expire any left unanswered (their cards can't be confirmed any more).
    const lastReply = display.findLast((m) => m.role === 'assistant')
    const outcomes = describeOutcomes(lastReply?.actions)
    if (lastReply?.actions?.length) {
      display = display.map((m) =>
        m === lastReply
          ? { ...m, actions: m.actions.map((a) => (a.status === 'pending' ? { ...a, status: 'expired' } : a)) }
          : m
      )
    }

    const data = await loadUserData(db, uid, tz)
    const weekday = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(data.today)

    // Per-turn facts go in a system message after the user's message (not in the cached
    // system prompt above, so the cache keeps working).
    const messages = [
      ...history,
      { role: 'user', content: message },
      {
        role: 'system',
        content:
          `Today is ${weekday} (${iso(data.today)}) in the user's time zone (${tz}). App language: ${LANGUAGES[language]}. Default currency: ${data.settings.defaultCurrency}.` +
          (outcomes ? `\n\n${outcomes}` : ''),
      },
    ]

    // ----- Ask Claude, running the tools it asks for -----
    // Read tools answer from `data`; change tools only prepare actions for the user to confirm.
    const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() })
    const actions = []
    let response
    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        response = await client.messages.create({
          model: MODEL,
          max_tokens: 16000,
          system: SYSTEM_PROMPT,
          tools: TOOLS,
          messages,
          output_config: { effort: 'low' }, // chat: quick answers are enough
          cache_control: { type: 'ephemeral' },
        })
        logger.info('askPaya usage', { uid, round, stop: response.stop_reason, usage: response.usage })
        messages.push({ role: 'assistant', content: response.content })
        if (response.stop_reason !== 'tool_use') break

        const results = response.content
          .filter((block) => block.type === 'tool_use')
          .map((block) => {
            let result
            try {
              if (ACTION_NAMES.has(block.name)) {
                const { action, error } = prepareAction(block.name, block.input, data, actions.length)
                if (action) actions.push(action)
                result = action ? waitingResult(action) : { error }
              } else {
                result = runTool(block.name, block.input ?? {}, data)
              }
            } catch (err) {
              logger.error('askPaya tool failed', { tool: block.name, err: String(err) })
              result = { error: 'This tool failed. Answer without it if you can.' }
            }
            return {
              type: 'tool_result',
              tool_use_id: block.id,
              content: JSON.stringify(result),
              ...(result?.error ? { is_error: true } : {}),
            }
          })
        messages.push({ role: 'user', content: results })
      }
    } catch (err) {
      logger.error('askPaya Claude call failed', {
        uid,
        status: err instanceof Anthropic.APIError ? err.status : null,
        err: String(err),
      })
      if (err instanceof Anthropic.RateLimitError) {
        throw new HttpsError('resource-exhausted', 'Ask Paya is busy, try again in a minute.', { reason: 'busy' })
      }
      throw new HttpsError('unavailable', 'Ask Paya is unavailable right now.', { reason: 'unavailable' })
    }

    // ----- Reply -----
    let reply = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim()
    if (response.stop_reason === 'refusal') {
      reply = FALLBACK_REPLY[language]
      actions.length = 0 // nothing from a refused reply
    } else if (!reply) {
      reply = actions.length ? PREPARED_REPLY[language] : FALLBACK_REPLY[language]
    }

    const now = Timestamp.now()
    const newDisplay = [
      ...display,
      { role: 'user', text: message, at: now },
      { role: 'assistant', text: reply, at: now, ...(actions.length ? { actions } : {}) },
    ]
    const batch = db.batch()
    batch.set(apiRef, { api: JSON.stringify(messages), updatedAt: now })
    batch.set(chatRef, {
      display: newDisplay,
      title: display[0]?.text?.slice(0, 80) ?? message.slice(0, 80),
      preview: reply.slice(0, 140),
      messageCount: newDisplay.length,
      model: MODEL,
      createdAt,
      updatedAt: now,
    })
    await batch.commit()

    return {
      chatId: chatRef.id,
      reply,
      actions,
      remainingToday: Math.max(0, DAILY_LIMIT - usedToday),
    }
  }
)

const FALLBACK_REPLY = {
  en: "Sorry, I can't help with that one. Ask me about your subscriptions, spending or budget.",
  el: 'Συγγνώμη, δεν μπορώ να βοηθήσω με αυτό. Ρώτησέ με για τις συνδρομές, τα έξοδα ή τον προϋπολογισμό σου.',
}

// When the model prepared changes but wrote nothing.
const PREPARED_REPLY = {
  en: "Here's what I prepared. Check it and tap Confirm to save it.",
  el: 'Αυτό ετοίμασα. Έλεγξέ το και πάτα Επιβεβαίωση για να αποθηκευτεί.',
}
