import { FirebaseOptions } from 'firebase/app';

export interface Ambiente {
  producao: boolean;
  usarEmulador: boolean;
  firebase: FirebaseOptions;
}
