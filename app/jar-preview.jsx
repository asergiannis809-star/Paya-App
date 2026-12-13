import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Redirect, router } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import MoneyJar from '../components/MoneyJar'
import { makeStyles, useTheme } from '../context/ThemeContext'

// Development only: /jar-preview shows the Home coin jar at any fill level, without real
// subscription data. In a production build this route just goes back to the start screen.
const LEVELS = [
  { label: '0%', fill: 0 },
  { label: '10%', fill: 0.1 },
  { label: '25%', fill: 0.25 },
  { label: '50%', fill: 0.5 },
  { label: '75%', fill: 0.75 },
  { label: '100%', fill: 1 },
  { label: 'Over', fill: 1, overflow: true },
]

export default function JarPreview() {
  const styles = useStyles()
  const { colors } = useTheme()
  const [choice, setChoice] = useState(LEVELS[4])
  // Changing the key remounts the jar, so the coins pile in again from empty.
  const [replay, setReplay] = useState(0)

  if (!__DEV__) return <Redirect href="/" />

  const pick = (level) => {
    setChoice(level)
    setReplay((n) => n + 1)
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            hitSlop={12}
            accessibilityLabel="Back"
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.ink} />
          </Pressable>
          <View>
            <Text style={styles.title}>Jar preview</Text>
            <Text style={styles.subtitle}>Development only · not in the real app</Text>
          </View>
        </View>

        <View style={styles.stage}>
          <MoneyJar
            key={replay}
            sound
            width={240}
            fill={choice.fill}
            overflow={!!choice.overflow}
            accessibilityLabel={`Jar ${choice.label}`}
          />
          <Text style={styles.percent}>{choice.label}</Text>
        </View>

        <View style={styles.chips}>
          {LEVELS.map((level) => {
            const active = level === choice
            return (
              <Pressable
                key={level.label}
                onPress={() => pick(level)}
                style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{level.label}</Text>
              </Pressable>
            )
          })}
        </View>

        <Pressable
          onPress={() => setReplay((n) => n + 1)}
          style={({ pressed }) => [styles.replay, pressed && styles.pressed]}
        >
          <Ionicons name="refresh" size={18} color={colors.ivory} />
          <Text style={styles.replayText}>Replay fill animation</Text>
        </Pressable>

        <Text style={styles.hint}>
          Tip: switch Settings → Dark mode to see the dark coins. Coin colours live in
          constants/theme.js (coinFace, coinEdge, coinShine).
        </Text>
      </ScrollView>
    </SafeAreaView>
  )
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.ivory,
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: c.ink,
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    color: c.stone,
    fontSize: 12,
    marginTop: 2,
  },
  stage: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  percent: {
    color: c.ink,
    fontSize: 40,
    fontWeight: '800',
    marginTop: 16,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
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
    fontSize: 14,
    fontWeight: '600',
  },
  chipTextActive: {
    color: c.ivory,
  },
  replay: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    alignSelf: 'center',
    marginTop: 20,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: c.ink,
  },
  replayText: {
    color: c.ivory,
    fontSize: 15,
    fontWeight: '700',
  },
  hint: {
    color: c.stone,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 24,
  },
  pressed: {
    opacity: 0.7,
  },
}))
