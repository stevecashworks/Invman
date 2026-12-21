'use client';

import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  type Auth,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function initClientAuth(firebaseApp: FirebaseApp): Auth {
  if (typeof window === 'undefined') {
    return getAuth(firebaseApp);
  }
  try {
    return initializeAuth(firebaseApp, {
      popupRedirectResolver: browserPopupRedirectResolver,
      persistence: [
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
  } catch {
    return getAuth(firebaseApp);
  }
}

// CRITICAL: Pass explicit firestoreDatabaseId rather than relying on '(default)'
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = initClientAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let connectionChecked = false;

export async function testConnection(): Promise<void> {
  if (typeof window === 'undefined' || connectionChecked) return;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
