import { useState } from 'react'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../../firebase/config'
import { useAuth } from '../../context/AuthContext'
import { useLocalSearchParams } from 'expo-router'
import SubscriptionForm from '../../components/SubscriptionForm'
import useSubscriptionKind from '../../components/SubscriptionKind'
import { useT } from '../../context/LanguageContext'
import { parseIsoDate } from '../../utils/dates'

// Add subscription, in two ways (the Popular / Manual tabs, see SubscriptionKind):
// - Popular: pick a well-known service and plan; name, price, cycle, category and logo
//   are filled in, then the rest of the form is the same as Manual.
// - Manual: the plain form.
export default function AddSubscription() {
  const { user } = useAuth()
  // Opened with ?date=2026-12-16: start on that day.
  const { date } = useLocalSearchParams()
  const [initial] = useState(() => {
    const day = parseIsoDate(date)
    return day ? { firstPaymentDate: day } : {}
  })
  const { t } = useT()
  const { header, prefill, fieldsHidden } = useSubscriptionKind()

  const save = (data) =>
    addDoc(collection(db, 'users', user.uid, 'subscriptions'), {
      ...data,
      createdAt: serverTimestamp(),
    })

  return (
    <SubscriptionForm
      title={t('form.addTitle')}
      subtitle={t('form.addSubtitle')}
      submitLabel={t('form.addSubmit')}
      onSubmit={save}
      initial={initial}
      header={header}
      prefill={prefill}
      fieldsHidden={fieldsHidden}
    />
  )
}
