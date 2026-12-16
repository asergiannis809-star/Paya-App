import { Redirect } from 'expo-router'

// The old "All subscriptions" list now lives in History, under the Subscriptions filter.
// This route only forwards there, so older links keep working; the file can be deleted.
export default function Subscriptions() {
  return <Redirect href={{ pathname: '/history', params: { filter: 'subscriptions' } }} />
}
