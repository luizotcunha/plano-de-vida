import { FirebaseOptions } from 'firebase/app';

/**
 * Projeto real plano-de-vida-luizin. A configuração web do Firebase não é
 * segredo: quem protege os dados são as regras do Firestore.
 * authDomain = domínio do Firebase Hosting, para o login funcionar no app
 * instalado (PWA) e com bloqueio de cookies de terceiros.
 */
export const FIREBASE_PRODUCAO: FirebaseOptions = {
  apiKey: 'AIzaSyAMfj9-X33_9MpZprXLuxn7QGsC1gjQhLw',
  authDomain: 'plano-de-vida-luizin.web.app',
  projectId: 'plano-de-vida-luizin',
  storageBucket: 'plano-de-vida-luizin.firebasestorage.app',
  messagingSenderId: '540256580089',
  appId: '1:540256580089:web:df68a5020d32b31cdd0d28',
};
