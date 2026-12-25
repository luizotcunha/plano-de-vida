import { Ambiente } from './ambiente';

/** Build de produção com service worker, mas no emulador (teste do PWA offline). */
export const environment: Ambiente = {
  producao: true,
  serviceWorker: true,
  usarEmulador: true,
  firebase: {
    apiKey: 'demo-chave',
    authDomain: 'demo-plano-de-vida.firebaseapp.com',
    projectId: 'demo-plano-de-vida',
    appId: 'demo-app',
  },
  dono: { email: 'dono@teste.local' },
};
