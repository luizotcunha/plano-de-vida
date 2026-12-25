import { Ambiente } from './ambiente';

/** Desenvolvimento (ng serve): sempre no emulador, nunca com dados reais. */
export const environment: Ambiente = {
  producao: false,
  serviceWorker: false,
  usarEmulador: true,
  firebase: {
    apiKey: 'demo-chave',
    authDomain: 'demo-plano-de-vida.firebaseapp.com',
    projectId: 'demo-plano-de-vida',
    appId: 'demo-app',
  },
  dono: { email: 'dono@teste.local' },
};
