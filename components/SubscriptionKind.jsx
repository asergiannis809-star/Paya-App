import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import PresetPicker from './PresetPicker'
import { presetById } from '../constants/presets'
import { useT } from '../context/LanguageContext'
import { makeStyles } from '../context/ThemeContext'

const TABS = ['popular', 'manual']

/**
 * The Popular / Manual choice at the top of the Add and Edit subscription forms.
 * - Popular: a service from Paya's list (Netflix, Spotify…) and its plan; picking one fills
 *   in the name, price, cycle, category and logo.
 * - Manual: a subscription the user describes themselves (no logo).
 *
 * `initial`: the subscription being edited ({ presetId, price }), or {} when adding.
 * `keepOnManual`: when switching from a picked service to Manual, keep its name and price
 *   (editing) instead of starting from a clean form (adding).
 *
 * Returns the props for SubscriptionForm: { header, prefill, fieldsHidden }.
 */
export default function useSubscriptionKind({ initial = {}, keepOnManual = false } = {}) {
  const { t } = useT()
  const styles = useStyles()
  const startPreset = presetById(initial.presetId)

  const [mode, setMode] = useState(initial.presetId || !keepOnManual ? 'popular' : 'manual')
  // { presetId, planId }. When editing, the plan whose price matches (if any).
  const [selection, setSelection] = useState(() =>
    startPreset
      ? {
          presetId: startPreset.id,
          planId: startPreset.plans.find((p) => p.price === Number(initial.price))?.id ?? null,
        }
      : null
  )
  const [prefill, setPrefill] = useState(null) // { key, values } passed to the form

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
    // Leaving Popular with a pick: Manual has no logo. Adding starts from a clean name and
    // price; editing keeps them.
    if (next === 'manual' && selection) {
      setSelection(null)
      setPrefill({
        key: `manual:${Date.now()}`,
        values: keepOnManual
          ? { presetId: null }
          : { presetId: null, name: '', price: '', category: null },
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

  return { header, prefill, fieldsHidden: mode === 'popular' && !selection }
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
