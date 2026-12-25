import { Ambiente } from './ambiente';
import { FIREBASE_PRODUCAO } from './firebase-producao';

/**
 * APK do Android (Capacitor): igual à produção, mas sem service worker.
 * (Não importar './environment': neste build ele é trocado por este arquivo.)
 */
export const environment: Ambiente = {
  producao: true,
  serviceWorker: false,
  usarEmulador: false,
  firebase: FIREBASE_PRODUCAO,
};
