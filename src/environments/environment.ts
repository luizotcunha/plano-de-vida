import { Ambiente } from './ambiente';
import { FIREBASE_PRODUCAO } from './firebase-producao';

/** Produção web (ng build): PWA com service worker. */
export const environment: Ambiente = {
  producao: true,
  serviceWorker: true,
  usarEmulador: false,
  firebase: FIREBASE_PRODUCAO,
  dono: { uid: 'dQRav6Rex4chL74uIpAuR1PkvAC3' },
};
