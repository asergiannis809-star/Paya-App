import LanguageSwitcher from '../components/LanguageSwitcher';
import { StartArt } from '../components/onboarding/IntroArt';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Stack, router } from 'expo-router';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { makeStyles } from '../context/ThemeContext';
import { useT } from '../context/LanguageContext';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

// Text and button rise in after the hero: one beat behind the logo, 80ms apart.
const rise = (delay) => FadeInDown.duration(520).delay(delay).easing(EASE_OUT);

// app/index.jsx is the first screen the app opens (route "/"), shown only when signed out;
// a signed-in user is sent to Home by the root layout.
export default function StartScreen() {
  const { t } = useT();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // The hero fills the width, but leaves room for the text on short phones.
  const artSize = Math.min(width - 32, height * 0.48, 380);

  // Press feedback: shrink a touch on press-in, back on release.
  const scale = useSharedValue(1);
  const buttonStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const press = (to) => () => scale.set(withTiming(to, { duration: 120, easing: EASE_OUT }));

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom + 24 }]}>
      <Stack.Screen options={{ headerShown: false, title: 'Paya' }} />

      {/* Language choice, top-right. Saved on the device until the user signs in. */}
      <Animated.View
        entering={FadeIn.duration(400).delay(700)}
        style={[styles.languageSwitcher, { top: insets.top + 12 }]}
      >
        <LanguageSwitcher />
      </Animated.View>

      {/* Hero: glow and orbit ring fade in, the logo lands, coins pop in one by one. */}
      <View style={styles.hero}>
        <StartArt size={artSize} />
      </View>

      {/* Bottom block, where the thumb is. */}
      <View style={styles.bottom}>
        <Animated.Text entering={rise(380)} style={styles.title}>Paya</Animated.Text>
        <Animated.Text entering={rise(460)} style={styles.text}>{t('start.tagline')}</Animated.Text>

        <Animated.View entering={rise(560)} style={[styles.buttonWrap, buttonStyle]}>
          <Pressable
            onPress={() => router.push('/auth')}
            onPressIn={press(0.97)}
            onPressOut={press(1)}
            accessibilityRole="button"
            style={styles.button}
          >
            <Text style={styles.buttonText}>{t('start.getStarted')}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.ivory, // app background
  },
  languageSwitcher: {
    position: 'absolute',
    right: 16,
    zIndex: 1,
  },
  hero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 40,
  },
  bottom: {
    paddingHorizontal: 28,
    alignItems: 'center',
  },
  title: {
    color: c.ink, // headlines
    fontWeight: '800',
    fontSize: 44,
    letterSpacing: -1,
  },
  text: {
    color: c.stone, // secondary text
    fontSize: 17,
    lineHeight: 24,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 320,
  },
  buttonWrap: {
    alignSelf: 'stretch',
    marginTop: 36,
  },
  button: {
    backgroundColor: c.ink, // primary buttons
    paddingVertical: 17,
    borderRadius: 16,
    alignItems: 'center',
  },
  buttonText: {
    color: c.ivory,
    fontSize: 17,
    fontWeight: '700',
  },
}));
