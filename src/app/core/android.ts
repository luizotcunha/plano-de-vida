import { inject, Injectable, signal } from '@angular/core';
import { Location } from '@angular/common';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Router } from '@angular/router';

/** Integração com o Android (Capacitor): botão voltar. */
@Injectable({ providedIn: 'root' })
export class Android {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  readonly nativo = Capacitor.isNativePlatform();
  readonly versaoInstalada = signal<string | null>(null);

  iniciar(): void {
    if (!this.nativo) return;
    void App.getInfo().then((i) => this.versaoInstalada.set(i.version));
    void App.addListener('backButton', () => {
      const url = this.router.url;
      if (url === '/painel' || url === '/entrar' || url === '/') void App.minimizeApp();
      else this.location.back();
    });
  }
}
