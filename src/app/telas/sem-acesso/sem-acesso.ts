import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import { Acesso } from '../../core/acesso';
import { Autenticacao } from '../../core/autenticacao';

/** Conta Google sem convite (ou sem internet para conferir o convite). */
@Component({
  selector: 'app-sem-acesso',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <main>
      <div class="cartao">
        <img src="icons/icone.svg" alt="" width="64" height="64" />
        @if (acesso.estado() === 'semInternet') {
          <h1>Sem internet</h1>
          <p>Para o primeiro acesso, o app precisa conferir o seu convite. Conecte-se e tente de novo.</p>
        } @else {
          <h1>Ainda sem acesso</h1>
          <p>A conta <strong>{{ auth.usuario()?.email }}</strong> ainda não foi liberada.</p>
          <p class="sub">Peça para quem administra o Plano de Vida liberar este e-mail (Ajustes → Usuários). Depois toque em "Tentar de novo".</p>
        }
        <button mat-flat-button (click)="tentar()" [disabled]="tentando()"><mat-icon>refresh</mat-icon> Tentar de novo</button>
        <button mat-button (click)="trocar()">Entrar com outra conta</button>
      </div>
    </main>
  `,
  styles: `
    main { min-height: 100dvh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; background: var(--mat-sys-surface); }
    .cartao { width: 100%; max-width: 400px; display: grid; justify-items: center; gap: 12px; text-align: center; padding: 32px 24px; border-radius: 28px; background: var(--mat-sys-surface-container-low); }
    img { border-radius: 16px; }
    h1 { font: var(--mat-sys-headline-small); margin: 8px 0 0; }
    p { margin: 0; }
    .sub { font: var(--mat-sys-body-medium); color: var(--mat-sys-on-surface-variant); }
    button { width: 100%; }
  `,
})
export class SemAcesso {
  protected readonly auth = inject(Autenticacao);
  protected readonly acesso = inject(Acesso);
  private readonly router = inject(Router);
  protected readonly tentando = signal(false);

  protected async tentar(): Promise<void> {
    this.tentando.set(true);
    try {
      if (await this.acesso.verificar()) await this.router.navigateByUrl('/');
    } finally {
      this.tentando.set(false);
    }
  }

  protected async trocar(): Promise<void> {
    await this.auth.sair();
    await this.router.navigateByUrl('/entrar');
  }
}
