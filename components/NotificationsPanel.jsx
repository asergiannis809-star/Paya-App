import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated from 'react-native-reanimated'
import Ionicons from '@expo/vector-icons/Ionicons'
import { router } from 'expo-router'
import { makeStyles, useTheme } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import { locale } from '../i18n'
import { enterFade, enterUp } from '../constants/motion'
import { reminderContent } from '../utils/reminders/plan'
import SubscriptionAvatar from './SubscriptionAvatar'

const DAY_MS = 24 * 60 * 60 * 1000
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

// "Today, 09:00" / "Yesterday, 09:00" / "3 days ago"
const whenText = (at, t) => {
  const days = Math.round((dayStart(new Date()) - dayStart(at)) / DAY_MS)
  const time = at.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
  if (days <= 0) return t('notifications.todayAt', { time })
  if (days === 1) return t('notifications.yesterdayAt', { time })
  return t('notifications.daysAgo', { count: days })
}

/**
 * Small panel under the Home bell with the reminders that went out recently.
 * - `items`: from pastReminders(), newest first
 * - `seenAt`: time the panel was last opened; newer items are marked as new
 * - `remindersEnabled`: Settings → Notifications
 */
export default function NotificationsPanel({ visible, onClose, items, seenAt, remindersEnabled }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { t } = useT()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()

  const open = (path) => {
    onClose()
    router.push(path)
  }

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      {/* Tap outside to close */}
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.done')} />

      <Animated.View
        entering={enterFade()}
        style={[
          styles.panel,
          { top: insets.top + 46, width: Math.min(width - 32, 380) },
        ]}
        accessibilityViewIsModal
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.title}>{t('notifications.panelTitle')}</Text>
            <Text style={styles.subtitle}>{t('notifications.panelSubtitle')}</Text>
          </View>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityLabel={t('common.done')}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Ionicons name="close" size={20} color={colors.stone} />
          </Pressable>
        </View>

        {items.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="notifications-off-outline" size={26} color={colors.stone} />
            <Text style={styles.emptyTitle}>{t('notifications.empty')}</Text>
            <Text style={styles.emptyHint}>
              {remindersEnabled ? t('notifications.emptyHint') : t('notifications.remindersOff')}
            </Text>
          </View>
        ) : (
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {items.map((item, i) => {
              const content = reminderContent(item)
              const isNew = !seenAt || item.at.getTime() > seenAt
              return (
                <Animated.View key={item.id} entering={enterUp(i)}>
                  <Pressable
                    onPress={() => open(`/edit-subscription/${item.sub.id}`)}
                    accessibilityRole="button"
                    accessibilityHint={t('common.openSubscription')}
                    style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                  >
                    <SubscriptionAvatar sub={item.sub} size={36} radius={10} />
                    <View style={styles.itemBody}>
                      <Text style={styles.itemTitle} numberOfLines={1}>{content.title}</Text>
                      <Text style={styles.itemText} numberOfLines={2}>{content.body}</Text>
                      <Text style={styles.itemWhen}>{whenText(item.at, t)}</Text>
                    </View>
                    {isNew && (
                      <View style={styles.newDot} accessibilityLabel={t('notifications.newDot')} />
                    )}
                  </Pressable>
                </Animated.View>
              )
            })}
          </ScrollView>
        )}

        <Pressable
          onPress={() => open('/settings')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.footer, pressed && styles.pressed]}
        >
          <Ionicons name="settings-outline" size={16} color={colors.ink} />
          <Text style={styles.footerText}>{t('notifications.settingsLink')}</Text>
        </Pressable>
      </Animated.View>
    </Modal>
  )
}

const useStyles = makeStyles((c) => ({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: c.backdrop,
  },
  panel: {
    position: 'absolute',
    right: 16,
    maxHeight: '70%',
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
    shadowColor: c.shadow,
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: c.ink,
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    color: c.stone,
    fontSize: 12,
    marginTop: 2,
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    paddingVertical: 4,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  itemBody: {
    flex: 1,
  },
  itemTitle: {
    color: c.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  itemText: {
    color: c.stone,
    fontSize: 13,
    marginTop: 1,
  },
  itemWhen: {
    color: c.stone,
    fontSize: 11,
    marginTop: 4,
  },
  newDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.accent,
    marginTop: 6,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
    gap: 6,
  },
  emptyTitle: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyHint: {
    color: c.stone,
    fontSize: 13,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  footerText: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
}))
