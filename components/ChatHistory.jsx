import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import Animated, { FadeIn } from 'react-native-reanimated'
import Ionicons from '@expo/vector-icons/Ionicons'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import { chatsCollection, deleteAllChats, deleteChats, toChat } from '../utils/assistant'
import { formatShortDate } from '../utils/subscriptions'
import { confirmAsync, showMessage } from '../utils/feedback'

const MAX_CHATS = 50

// Ask Paya's past chats, newest first (Ask Paya → clock icon). Tap one to continue it;
// the bin deletes one, "Delete all chats" deletes them all.
// `onOpen(chat)` gets the chat with its messages; `onDeleted(ids)` is told what was deleted.
export default function ChatHistory({ uid, currentChatId, onOpen, onDeleted }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const [chats, setChats] = useState(null) // null while loading
  const [failed, setFailed] = useState(false)

  useEffect(
    () =>
      onSnapshot(
        query(chatsCollection(uid), orderBy('updatedAt', 'desc'), limit(MAX_CHATS)),
        (snapshot) => {
          setChats(snapshot.docs.map(toChat))
          setFailed(false)
        },
        (err) => {
          console.warn('Failed to load Ask Paya chats', err?.code, err?.message)
          setFailed(true)
          setChats([])
        }
      ),
    [uid]
  )

  const remove = async (chat) => {
    const ok = await confirmAsync(t('assistant.deleteChatTitle'), chat.title || t('assistant.title'))
    if (!ok) return
    try {
      await deleteChats(uid, [chat.id])
      onDeleted([chat.id])
    } catch (err) {
      console.warn('Failed to delete chat', err?.code, err?.message)
      showMessage(t('assistant.deleteFailed'), t('common.tryAgain'))
    }
  }

  const removeAll = async () => {
    const ok = await confirmAsync(t('assistant.deleteAllTitle'), t('assistant.deleteAllMessage'))
    if (!ok) return
    try {
      const ids = (chats ?? []).map((c) => c.id)
      await deleteAllChats(uid)
      onDeleted(ids)
    } catch (err) {
      console.warn('Failed to delete chats', err?.code, err?.message)
      showMessage(t('assistant.deleteFailed'), t('common.tryAgain'))
    }
  }

  if (chats === null) {
    return <ActivityIndicator color={colors.ink} style={styles.loading} />
  }

  if (chats.length === 0) {
    return (
      <View style={styles.empty}>
        <Ionicons name="chatbubbles-outline" size={36} color={colors.stone} />
        <Text style={styles.emptyText}>
          {failed ? t('assistant.historyFailed') : t('assistant.historyEmpty')}
        </Text>
      </View>
    )
  }

  return (
    <ScrollView contentContainerStyle={styles.list}>
      {chats.map((chat) => (
        <Animated.View key={chat.id} entering={FadeIn.duration(200)}>
          <Pressable
            onPress={() => onOpen(chat)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              chat.id === currentChatId && styles.rowCurrent,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {chat.title || t('assistant.title')}
              </Text>
              {!!chat.preview && (
                <Text style={styles.rowPreview} numberOfLines={2}>
                  {chat.preview}
                </Text>
              )}
              <Text style={styles.rowMeta}>
                {formatShortDate(chat.updatedAt)} · {t('assistant.messages', { count: chat.messageCount })}
              </Text>
            </View>
            <Pressable
              onPress={() => remove(chat)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('assistant.deleteChat')}
              style={({ pressed }) => [styles.bin, pressed && styles.pressed]}
            >
              <Ionicons name="trash-outline" size={18} color={colors.stone} />
            </Pressable>
          </Pressable>
        </Animated.View>
      ))}

      <Pressable
        onPress={removeAll}
        hitSlop={8}
        accessibilityRole="button"
        style={({ pressed }) => [styles.deleteAll, pressed && styles.pressed]}
      >
        <Text style={styles.deleteAllText}>{t('assistant.deleteAll')}</Text>
      </Pressable>
    </ScrollView>
  )
}

const useStyles = makeStyles((c) => ({
  loading: {
    marginTop: 40,
  },
  pressed: {
    opacity: 0.6,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  emptyText: {
    color: c.stone,
    fontSize: 15,
    textAlign: 'center',
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 8,
  },
  rowCurrent: {
    borderColor: c.accent,
  },
  rowBody: {
    flex: 1,
  },
  rowTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '600',
  },
  rowPreview: {
    color: c.stone,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  rowMeta: {
    color: c.stone,
    fontSize: 12,
    marginTop: 6,
  },
  bin: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteAll: {
    alignSelf: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  deleteAllText: {
    color: c.error,
    fontSize: 14,
    fontWeight: '600',
  },
}))
