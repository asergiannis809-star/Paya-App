import { collection, deleteDoc, doc, getDocs, writeBatch } from 'firebase/firestore'
import { db } from '../firebase/config'

// Deleting an account (Settings → Delete account).

// While an account is being deleted, the background syncs (subscription payments, savings)
// must not write anything back, or they'd re-create data that was just deleted.
let deleting = false
export const isDeletingAccount = () => deleting
export const setDeletingAccount = (value) => {
  deleting = value
}

const BATCH_SIZE = 400 // Firestore allows up to 500 writes per batch

// Deletes everything stored for a user: their subscriptions, their transactions (expenses,
// income, subscription payments, savings), their Ask Paya chats and their profile with its
// settings.
export async function deleteUserData(uid) {
  for (const name of [
    'subscriptions',
    'transactions',
    'assistantChats',
    'assistantApi',
    'assistantUsage',
  ]) {
    const snapshot = await getDocs(collection(db, 'users', uid, name))
    for (let i = 0; i < snapshot.docs.length; i += BATCH_SIZE) {
      const batch = writeBatch(db)
      snapshot.docs.slice(i, i + BATCH_SIZE).forEach((d) => batch.delete(d.ref))
      await batch.commit()
    }
  }
  await deleteDoc(doc(db, 'users', uid))
}
