import Spacer from '../components/Spacer';
import Logo from '../components/Logo';
import LanguageSwitcher from '../components/LanguageSwitcher';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { enterFade, enterFromBelow, enterUp, enterZoom } from '../constants/motion';
import { Stack, router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { makeStyles, useTheme } from '../context/ThemeContext';
import { useT } from '../context/LanguageContext';

// app/index.jsx is the first screen the app opens (route "/").
export default function StartScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const { t } = useT();
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.container}>
      {/* Header: the top bar for this screen. */}
      <Stack.Screen
        options={{
          headerShown: false,
          title: 'Paya',
          headerStyle: { backgroundColor: colors.ink },
          headerTintColor: colors.ivory,
          headerTitleStyle: { fontWeight: '700' },
          headerTitleAlign: 'center',
        }}
      />

      {/* Language choice, top-right. Saved on the device until the user signs in. */}
      <Animated.View
        entering={enterFade(600)}
        style={[styles.languageSwitcher, { top: insets.top + 12 }]}
      >
        <LanguageSwitcher />
      </Animated.View>

      {/* Logo pops in, then the title, tagline and button follow. */}
      <Animated.View entering={enterZoom()}>
        <Logo size={160} style={styles.logo} />
      </Animated.View>
      <Spacer height={18}></Spacer>

      <Animated.Text entering={enterUp(3)} style={styles.title}>Paya</Animated.Text>
      <Animated.Text entering={enterUp(5)} style={styles.text}>{t('start.tagline')}</Animated.Text>

      <Animated.View entering={enterFromBelow(450)}>
        <Pressable
          onPress={() => router.push(user ? '/home' : '/auth')}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        >
          <Text style={styles.buttonText}>{t('start.getStarted')}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  container: {
    flex: 1,
    backgroundColor: c.ivory, // app background
    alignItems: 'center',
    justifyContent: 'center',
  },
  languageSwitcher: {
    position: 'absolute',
    right: 16,
  },
  logo: {
    marginBottom: 24,
  },
  title: {
    color: c.ink, // headlines
    fontWeight: '700',
    fontSize: 32,
  },
  text: {
    color: c.stone, // secondary text
    fontSize: 18,
    justifyContent: 'center',
    marginHorizontal: 32,
    textAlign: 'center',
    marginTop: 8,
  },
  button: {
    backgroundColor: c.ink, // primary buttons
    paddingVertical: 14,
    paddingHorizontal: 40,
    borderRadius: 12,
    marginTop: 32,
  },
  buttonPressed: {
    opacity: 0.7,
  },
  buttonText: {
    color: c.ivory,
    fontSize: 18,
    fontWeight: '700',
  },
}));
