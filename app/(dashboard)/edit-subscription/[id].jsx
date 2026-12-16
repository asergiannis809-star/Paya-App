import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { deleteDoc, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../context/AuthContext'
import SubscriptionForm from '../../../components/SubscriptionForm'
import useSubscriptionKind from '../../../components/SubscriptionKind'
import { useT } from '../../../context/LanguageContext'
import { firestoreErrorMessage } from '../../../utils/feedback'
import { makeStyles, useTheme } from '../../../context/ThemeContext'
import { isoDate, toDate } from '../../../utils/dates'
import { startOfDay } from '../../../utils/subscriptions'
import useTransactions, { clearRecordedPayments } from '../../../hooks/useTransactions'

export default function EditSubscription() {
  const { colors } = useTheme()
  const styles = useStyles()
  const { t } = useT()
  const { id } = useLocalSearchParams()
  const { user } = useAuth()
  const { transactions } = useTransactions()
  const [initial, setInitial] = useState(null)
  const [error, setError] = useState('')

  const ref = doc(db, 'users', user.uid, 'subscriptions', String(id))

  // Load the subscription once, then fill the form with it.
  useEffect(() => {
    let cancelled = false
    getDoc(ref)
      .then((snap) => {
        if (cancelled) return
        if (!snap.exists()) return setError(t('errors.notFound'))
        const data = snap.data()
        setInitial({
          ...data,
          // Older/hand-made docs may use "Monthly" instead of "monthly".
          cycle: String(data.cycle ?? 'monthly').toLowerCase(),
          firstPaymentDate: toDate(data.firstPaymentDate) ?? toDate(data.nextDate),
          trialEndsAt: toDate(data.trialEndsAt),
          status: ['paused', 'cancelled'].includes(data.status) ? data.status : 'active',
          statusChangedAt: toDate(data.statusChangedAt),
        })
      })
      .catch((err) => !cancelled && setError(firestoreErrorMessage(err, 'load')))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user.uid])

  if (error || !initial) {
    return (
      <View style={styles.center}>
        {error ? (
          <>
            <Text style={styles.error}>{error}</Text>
            <Pressable onPress={() => router.back()} style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <Text style={styles.back}>{t('common.goBack')}</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={colors.ink} />
        )}
      </View>
    )
  }

  return (
    <EditForm
      initial={initial}
      onSubmit={async (data) => {
        await updateDoc(ref, { ...data, updatedAt: serverTimestamp() })
        // New payment dates (first date or billing cycle changed): this month's recorded
        // payments are cleared, so they're recorded again on the new dates. Earlier months
        // stay as they were: they're history.
        const scheduleChanged =
          isoDate(startOfDay(data.firstPaymentDate.toDate())) !==
            isoDate(initial.firstPaymentDate ? startOfDay(initial.firstPaymentDate) : null) ||
          data.cycle !== initial.cycle ||
          (data.customDays ?? null) !== (initial.customDays ?? null)
        if (scheduleChanged) {
          const now = new Date()
          await clearRecordedPayments(
            user.uid,
            transactions,
            String(id),
            new Date(now.getFullYear(), now.getMonth(), 1)
          )
        }
      }}
      // Pause / cancel / resume: no payments or reminders while it's stopped. It stays in the
      // list (and its payments in History), so it can be resumed.
      onChangeStatus={(status) =>
        updateDoc(ref, { status, statusChangedAt: serverTimestamp(), updatedAt: serverTimestamp() })
      }
      // Delete is for mistakes. Its recorded payments stay in History and past months' totals.
      onDelete={() => deleteDoc(ref)}
    />
  )
}

// The form, once the subscription has loaded. The Popular / Manual tabs at the top show
// which kind it is: a service from Paya's list (with its plan), or one typed in by hand.
// Switching converts it (to Manual: keeps the name and price, drops the logo).
function EditForm({ initial, onSubmit, onChangeStatus, onDelete }) {
  const { t } = useT()
  const { header, prefill, fieldsHidden } = useSubscriptionKind({ initial, keepOnManual: true })
  return (
    <SubscriptionForm
      title={t('form.editTitle')}
      subtitle={t('form.editSubtitle')}
      submitLabel={t('form.editSubmit')}
      initial={initial}
      header={header}
      prefill={prefill}
      fieldsHidden={fieldsHidden}
      onSubmit={onSubmit}
      status={initial.status}
      statusChangedAt={initial.statusChangedAt}
      onChangeStatus={onChangeStatus}
      onDelete={onDelete}
    />
  )
}

const useStyles = makeStyles((c) => ({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.ivory,
    padding: 24,
  },
  error: {
    color: c.error,
    fontSize: 15,
    textAlign: 'center',
  },
  back: {
    color: c.ink,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 16,
  },
}))
