import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { falhaNaAbertura } from './app/core/abertura';

bootstrapApplication(App, appConfig).catch((err) => {
  console.error(err);
  falhaNaAbertura();
});
