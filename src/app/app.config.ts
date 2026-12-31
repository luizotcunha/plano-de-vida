import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  LOCALE_ID,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { PreloadAllModules, provideRouter, withComponentInputBinding, withPreloading } from '@angular/router';
import { routes } from './app.routes';
import { pedirArmazenamentoPersistente } from './core/firebase';
import { Android } from './core/android';
import { Atualizacao } from './core/atualizacao';
import { RegistroErros } from './core/registro-erros';
import { Lembretes } from './core/lembretes';
import { Recebidos } from './core/recebidos';
import { Notificacoes } from './dados/notificacoes';
import { provideServiceWorker } from '@angular/service-worker';
import { environment } from '../environments/environment';

registerLocaleData(localePt, 'pt-BR');

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useExisting: RegistroErros },
    // Depois de abrir a primeira tela, baixa as outras em segundo plano.
    provideRouter(routes, withComponentInputBinding(), withPreloading(PreloadAllModules)),
    { provide: LOCALE_ID, useValue: 'pt-BR' },
    provideAppInitializer(() => {
      void pedirArmazenamentoPersistente();
      inject(Android).iniciar();
      inject(Lembretes).iniciar();
      inject(Recebidos).iniciar();
      inject(Notificacoes).iniciar();
      inject(Atualizacao).iniciar();
    }),
    // PWA: abre e lança sem internet. Registra logo, sem esperar o app
    // ficar "estável" (a conexão do Firestore fica sempre aberta).
    provideServiceWorker('ngsw-worker.js', {
      enabled: environment.serviceWorker,
      registrationStrategy: 'registerImmediately',
    }),
  ],
};
