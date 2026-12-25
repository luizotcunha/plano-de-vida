import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';
import { Autenticacao } from '../../core/autenticacao';
import { FaixaAtualizacao } from '../../ui/faixa-atualizacao';
import { SemaforoVersao } from '../../ui/semaforo-versao';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-entrar',
  imports: [MatButtonModule, MatProgressSpinnerModule, FaixaAtualizacao, SemaforoVersao],
  template: `
    <main>
      <div class="cartao">
        <img src="icons/icone.svg" alt="" width="72" height="72" />
        <h1>Plano de Vida</h1>
        <p class="lema">Seu dinheiro organizado hoje e planejado para o futuro.</p>
        <button mat-flat-button class="entrar" (click)="entrar()" [disabled]="entrando()">
          @if (entrando()) { <mat-spinner diameter="20" /> } @else { Entrar com Google }
        </button>
        <p class="ajuda">O primeiro login em cada aparelho precisa de internet; depois o app funciona offline.</p>
        <app-faixa-atualizacao />
        @if (emulador) {
          <p class="aviso">Modo de desenvolvimento (emulador). Use o e-mail <strong>dono&#64;teste.local</strong> na janela de login de teste.</p>
        }
        @if (auth.erro(); as erro) { <p class="erro" role="alert">{{ erro }}</p> }
        <app-semaforo-versao />
      </div>
    </main>
  `,
  styles: `
    main { min-height: 100dvh; display: grid; place-items: center; box-sizing: border-box;
      padding: calc(24px + env(safe-area-inset-top, 0px)) 24px calc(24px + env(safe-area-inset-bottom, 0px));
      background: radial-gradient(circle at 20% 10%, var(--mat-sys-primary-container) 0%, transparent 55%), var(--mat-sys-surface); }
    .cartao { width: 100%; max-width: 380px; display: grid; justify-items: center; gap: 12px; text-align: center; padding: 32px 24px; border-radius: 28px; background: var(--mat-sys-surface-container-low); }
    img { border-radius: 20px; box-shadow: var(--mat-sys-level2); }
    h1 { font: var(--mat-sys-headline-medium); margin: 8px 0 0; }
    .lema { font: var(--mat-sys-body-large); color: var(--mat-sys-on-surface-variant); margin: 0 0 12px; }
    .entrar { width: 100%; height: 52px; border-radius: 16px; font: var(--mat-sys-title-medium); }
    .ajuda { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); margin: 0; }
    .erro { color: var(--mat-sys-error); }
    .aviso { background: var(--mat-sys-tertiary-container); color: var(--mat-sys-on-tertiary-container); padding: 8px 12px; border-radius: 12px; font: var(--mat-sys-body-small); }
  `,
})
export class Entrar {
  protected readonly auth = inject(Autenticacao);
  private readonly router = inject(Router);
  protected readonly entrando = signal(false);
  protected readonly emulador = environment.usarEmulador;

  protected async entrar(): Promise<void> {
    this.entrando.set(true);
    try {
      await this.auth.entrar();
      if (this.auth.usuario()) await this.router.navigateByUrl('/');
    } finally {
      this.entrando.set(false);
    }
  }
}
