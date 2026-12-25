import { FirebaseOptions } from 'firebase/app';

export interface Ambiente {
  producao: boolean;
  usarEmulador: boolean;
  /** Service worker (PWA). Desligado no APK do Android (Capacitor). */
  serviceWorker: boolean;
  firebase: FirebaseOptions;
  /** Quem é o dono (mostra a tela de convites). Quem garante o acesso são as regras do Firestore. */
  dono: { uid?: string; email?: string };
}
