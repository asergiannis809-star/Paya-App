import { Pressable, Text, View } from 'react-native'
import { makeStyles } from '../context/ThemeContext'
import { useT } from '../context/LanguageContext'
import { PRESETS, planLabel } from '../constants/presets'
import { formatMoney } from '../utils/subscriptions'
import { FieldLabel } from './FormControls'
import { PresetLogo } from './SubscriptionAvatar'
import Animated from 'react-native-reanimated'
import { enterUp } from '../constants/motion'

/**
 * Grid of popular services, then (once one is picked) its plans.
 * - `presetId`, `planId`: current selection
 * - `onSelect(preset, plan)`: called when a service or plan is picked
 */
export default function PresetPicker({ presetId, planId, onSelect }) {
  const styles = useStyles()
  const { t, lang } = useT()
  const selected = PRESETS.find((p) => p.id === presetId)

  return (
    <View>
      <FieldLabel>{t('form.chooseService')}</FieldLabel>
      <View style={styles.grid}>
        {PRESETS.map((preset) => {
          const active = preset.id === presetId
          return (
            <Pressable
              key={preset.id}
              onPress={() => onSelect(preset, preset.plans[0])}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={preset.name}
              style={({ pressed }) => [styles.tile, active && styles.tileActive, pressed && styles.pressed]}
            >
              <PresetLogo preset={preset} size={44} radius={12} />
              <Text style={[styles.tileName, active && styles.tileNameActive]} numberOfLines={2}>
                {preset.name}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {selected && selected.plans.length > 1 && (
        <Animated.View key={selected.id} entering={enterUp(0)} style={styles.plans}>
          <FieldLabel>{t('form.plan')}</FieldLabel>
          <View style={styles.planChips}>
            {selected.plans.map((plan) => {
              const active = plan.id === planId
              return (
                <Pressable
                  key={plan.id}
                  onPress={() => onSelect(selected, plan)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {planLabel(plan, lang)} · {formatMoney(plan.price, 'EUR')}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </Animated.View>
      )}

      {selected && <Text style={styles.hint}>{t('form.typicalPrice')}</Text>}
    </View>
  )
}

const useStyles = makeStyles((c) => ({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    width: '31%',
    flexGrow: 1,
    maxWidth: '32%',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 6,
    backgroundColor: c.card,
    borderWidth: 1.5,
    borderColor: c.border,
    borderRadius: 14,
  },
  tileActive: {
    borderColor: c.ink,
  },
  tileName: {
    color: c.stone,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  tileNameActive: {
    color: c.ink,
    fontWeight: '700',
  },
  plans: {
    marginTop: 20,
  },
  planChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  chipActive: {
    backgroundColor: c.ink,
    borderColor: c.ink,
  },
  chipText: {
    color: c.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextActive: {
    color: c.ivory,
  },
  hint: {
    color: c.stone,
    fontSize: 12,
    marginTop: 10,
  },
  pressed: {
    opacity: 0.7,
  },
}))
