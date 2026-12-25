import { FirebaseOptions } from 'firebase/app';

export interface Ambiente {
  producao: boolean;
  usarEmulador: boolean;
  /** Service worker (PWA). Desligado no APK do Android (Capacitor). */
  serviceWorker: boolean;
  firebase: FirebaseOptions;
}
