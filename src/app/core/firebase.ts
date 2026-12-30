import { InjectionToken } from '@angular/core';
import { FirebaseApp, initializeApp } from 'firebase/app';
import { Capacitor } from '@capacitor/core';
import { Auth, connectAuthEmulator, getAuth, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import {
  CACHE_SIZE_UNLIMITED,
  connectFirestoreEmulator,
  Firestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { environment } from '../../environments/environment';

export interface Firebase {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

/** Inicializa o Firebase com cache persistente (seção 7). */
export function iniciarFirebase(): Firebase {
  const app = initializeApp(environment.firebase);
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
      cacheSizeBytes: CACHE_SIZE_UNLIMITED,
    }),
  });
  // No APK, o login é nativo (plugin) e a janela/redirect da web não é usada.
  const auth = Capacitor.isNativePlatform()
    ? initializeAuth(app, { persistence: indexedDBLocalPersistence })
    : getAuth(app);
  if (environment.usarEmulador) {
    // Os testes podem usar vários emuladores ao mesmo tempo (e2e/util.mjs).
    const portas = (globalThis as { __portasEmulador?: { firestore: number; auth: number } }).__portasEmulador ?? { firestore: 8080, auth: 9099 };
    connectFirestoreEmulator(db, '127.0.0.1', portas.firestore);
    connectAuthEmulator(auth, `http://127.0.0.1:${portas.auth}`, { disableWarnings: true });
  }
  return { app, auth, db };
}

export const FIREBASE = new InjectionToken<Firebase>('Firebase', {
  providedIn: 'root',
  factory: iniciarFirebase,
});

/** Pede ao navegador para não apagar o armazenamento local sozinho. */
export async function pedirArmazenamentoPersistente(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
