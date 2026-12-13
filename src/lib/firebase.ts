import { invoke, isTauri } from '@tauri-apps/api/core';
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  signInWithCredential,
  signInWithPopup,
  type Auth
} from 'firebase/auth';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const firebaseApp = Object.values(config).every(Boolean)
  ? initializeApp(config)
  : null;
const desktop = isTauri();
export const auth = firebaseApp
  ? desktop
    ? initializeAuth(firebaseApp, {
        persistence: [indexedDBLocalPersistence, browserLocalPersistence]
      })
    : getAuth(firebaseApp)
  : null;

export function googleSignInConfigured() {
  return desktop ? invoke<boolean>('google_sign_in_configured') : true;
}

export async function signInWithGoogle(auth: Auth) {
  if (desktop) {
    const idToken = await invoke<string>('google_sign_in');

    await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
  } else {
    await signInWithPopup(auth, new GoogleAuthProvider());
  }
}

export { onAuthStateChanged, signOut } from 'firebase/auth';
