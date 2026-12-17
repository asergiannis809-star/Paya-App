import { createAudioPlayer, setAudioModeAsync } from 'expo-audio'

// Short sound effects (coin clinks for the Home jar). The clinks are synthesised for Paya
// (see assets/sounds), so there's nothing to license. The "-low" files are the same clinks
// five semitones down (resampled, so they're lower on every platform): coins leaving the jar.
const CLINKS = [
  require('../assets/sounds/clink1.wav'),
  require('../assets/sounds/clink2.wav'),
  require('../assets/sounds/clink3.wav'),
  require('../assets/sounds/clink4.wav'),
]
const LOW_CLINKS = [
  require('../assets/sounds/clink1-low.wav'),
  require('../assets/sounds/clink2-low.wav'),
  require('../assets/sounds/clink3-low.wav'),
  require('../assets/sounds/clink4-low.wav'),
]
const POOL_SIZE = 6 // a few players per sound, so clinks can overlap

// A round-robin pool of players for a set of sounds, created on first use (not when the app
// starts).
function makePool(sources) {
  let players = null
  let next = 0
  return (volume) => {
    try {
      if (!players) {
        // Respect the phone's silent switch, and mix with the user's music instead of
        // stopping it.
        setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(
          () => {}
        )
        players = Array.from({ length: POOL_SIZE }, (_, i) =>
          createAudioPlayer(sources[i % sources.length])
        )
      }
      const player = players[next]
      next = (next + 1) % POOL_SIZE
      player.volume = volume
      player.seekTo(0).catch(() => {})
      player.play()
    } catch {
      // Sound is a nice extra: never let it break the app (e.g. a browser blocking audio
      // before the user has tapped the page).
    }
  }
}

const playHigh = makePool(CLINKS)
const playLow = makePool(LOW_CLINKS)

// One coin clink (a coin landing), at a slightly random volume so a run sounds natural.
// `scale` makes it quieter (e.g. a shake settling down).
export function playClink(scale = 1) {
  playHigh((0.2 + Math.random() * 0.18) * scale)
}

// The lower clink: a coin taken out of the jar.
export function playLoseClink() {
  playLow(0.22 + Math.random() * 0.18)
}
