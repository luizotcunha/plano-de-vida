import { Ambiente } from './ambiente';

/**
 * Produção (ng build). A configuração web do Firebase não é segredo:
 * quem protege os dados são as regras do Firestore.
 * PREENCHER na Etapa 4 com os dados do projeto real.
 */
export const environment: Ambiente = {
  producao: true,
  usarEmulador: false,
  firebase: {
    apiKey: 'PREENCHER',
    authDomain: 'PREENCHER.web.app',
    projectId: 'PREENCHER',
    appId: 'PREENCHER',
  },
};
