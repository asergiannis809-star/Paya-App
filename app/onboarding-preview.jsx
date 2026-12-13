import { Redirect } from 'expo-router'
import Onboarding from './onboarding'

// Development only: /onboarding-preview runs the onboarding flow without an account,
// to try it out. Nothing is saved; the last step shows what would have been saved.
// In a production build this route just goes back to the start screen.
export default function OnboardingPreview() {
  if (!__DEV__) return <Redirect href="/" />
  return <Onboarding preview />
}
