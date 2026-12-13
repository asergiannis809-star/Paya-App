import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../../firebase/config'
import { useAuth } from '../../context/AuthContext'
import { useLocalSearchParams } from 'expo-router'
import SubscriptionForm from '../../components/SubscriptionForm'
import PresetPicker from '../../components/PresetPicker'
import { useT } from '../../context/LanguageContext'
import { makeStyles } from '../../context/ThemeContext'

const TABS = ['popular', 'manual']

// Add subscription, in two ways:
// - Popular: pick a well-known service and plan; name, price, cycle, category and logo
//   are filled in, then the rest of the form is the same as Manual.
// - Manual: the plain form.
export default function AddSubscription() {
  const { user } = useAuth()
  // Opened from the Calendar's + button: start on the day that was selected there.
  const { date } = useLocalSearchParams()
  const [initial] = useState(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof date === 'string' ? date : '')
    return match ? { firstPaymentDate: new Date(+match[1], +match[2] - 1, +match[3]) } : {}
  })
  const { t } = useT()
  const styles = useStyles()
  const [mode, setMode] = useState('popular')
  const [selection, setSelection] = useState(null) // { presetId, planId }
  const [prefill, setPrefill] = useState(null) // { key, values } passed to the form

  const save = (data) =>
    addDoc(collection(db, 'users', user.uid, 'subscriptions'), {
      ...data,
      createdAt: serverTimestamp(),
    })

  const selectPreset = (preset, plan) => {
    setSelection({ presetId: preset.id, planId: plan.id })
    setPrefill({
      key: `${preset.id}:${plan.id}:${Date.now()}`,
      values: {
        presetId: preset.id,
        name: preset.name,
        price: plan.price.toFixed(2),
        currency: 'EUR',
        cycle: 'monthly',
        category: preset.category,
      },
    })
  }

  const switchTab = (next) => {
    if (next === mode) return
    setMode(next)
    // Leaving Popular with a pick: start Manual from a clean name/price, without the logo.
    if (next === 'manual' && selection) {
      setSelection(null)
      setPrefill({
        key: `manual:${Date.now()}`,
        values: { presetId: null, name: '', price: '', category: null },
      })
    }
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((tab) => {
          const active = tab === mode
          return (
            <Pressable
              key={tab}
              onPress={() => switchTab(tab)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.tab, active && styles.tabActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {t(tab === 'popular' ? 'form.tabPopular' : 'form.tabManual')}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {mode === 'popular' && (
        <PresetPicker
          presetId={selection?.presetId}
          planId={selection?.planId}
          onSelect={selectPreset}
        />
      )}
    </View>
  )

  return (
    <SubscriptionForm
      title={t('form.addTitle')}
      subtitle={t('form.addSubtitle')}
      submitLabel={t('form.addSubmit')}
      onSubmit={save}
      initial={initial}
      header={header}
      prefill={prefill}
      fieldsHidden={mode === 'popular' && !selection}
    />
  )
}

const useStyles = makeStyles((c) => ({
  header: {
    marginTop: 20,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 999,
    padding: 4,
    marginBottom: 20,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: c.ink,
  },
  tabText: {
    color: c.stone,
    fontSize: 14,
    fontWeight: '600',
  },
  tabTextActive: {
    color: c.ivory,
    fontWeight: '700',
  },
}))
