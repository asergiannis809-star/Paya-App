import { createAudioPlayer, setAudioModeAsync } from 'expo-audio'

// Short sound effects (coin clinks for the Home jar). The clinks are synthesised for Paya
// (see assets/sounds), so there's nothing to license.
const CLINKS = [
  require('../assets/sounds/clink1.wav'),
  require('../assets/sounds/clink2.wav'),
  require('../assets/sounds/clink3.wav'),
  require('../assets/sounds/clink4.wav'),
]
const POOL_SIZE = 6 // a few players, so clinks can overlap

let pool = null
let next = 0

// Created on first use, not when the app starts.
function getPool() {
  if (pool) return pool
  // Respect the phone's silent switch, and mix with the user's music instead of stopping it.
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {})
  pool = Array.from({ length: POOL_SIZE }, (_, i) => createAudioPlayer(CLINKS[i % CLINKS.length]))
  return pool
}

// Play one coin clink, at a slightly random volume so a run of them sounds natural.
export function playClink() {
  try {
    const player = getPool()[next]
    next = (next + 1) % POOL_SIZE
    player.volume = 0.2 + Math.random() * 0.18 // about 40% quieter than before
    player.seekTo(0).catch(() => {})
    player.play()
  } catch {
    // Sound is a nice extra: never let it break the app (e.g. a browser blocking audio
    // before the user has tapped the page).
  }
}
