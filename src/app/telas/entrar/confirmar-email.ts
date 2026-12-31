import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import { Autenticacao } from '../../core/autenticacao';

/** Conta criada com e-mail e senha: só entra depois de abrir o link recebido. */
@Component({
  selector: 'app-confirmar-email',
  imports: [MatButtonModule],
  template: `
    <main>
      <h1>Confirme seu e-mail</h1>
      <p>Mandamos um link para <strong>{{ auth.aConfirmar() }}</strong>. Abra o link e volte aqui. Se não chegar em alguns minutos, olhe o spam.</p>
      <button mat-flat-button (click)="conferir()" [disabled]="ocupado()">Já confirmei</button>
      <button mat-stroked-button (click)="reenviar()" [disabled]="ocupado()">Mandar de novo</button>
      <button mat-button (click)="sair()">Usar outra conta</button>
      @if (aviso(); as a) { <p role="status">{{ a }}</p> }
      @if (auth.erro(); as e) { <p class="erro" role="alert">{{ e }}</p> }
    </main>
  `,
  styles: `
    main { min-height: 100dvh; box-sizing: border-box; display: grid; gap: 12px; align-content: center; max-width: 420px; margin: 0 auto; padding: 24px; }
    h1 { font: var(--mat-sys-headline-small); margin: 0; }
    p { margin: 0; overflow-wrap: anywhere; }
    .erro { color: var(--mat-sys-error); }
  `,
})
export class ConfirmarEmail {
  protected readonly auth = inject(Autenticacao);
  private readonly router = inject(Router);
  protected readonly ocupado = signal(false);
  protected readonly aviso = signal('');

  protected conferir(): Promise<void> {
    return this.fazer(async () => {
      if (await this.auth.conferirConfirmacao()) await this.router.navigateByUrl('/');
      else if (!this.auth.erro()) this.aviso.set('Ainda não apareceu a confirmação. Abra o link do e-mail e tente de novo.');
    });
  }
  protected reenviar(): Promise<void> {
    return this.fazer(async () => {
      if (await this.auth.reenviarConfirmacao()) this.aviso.set('Mandamos outro link. Vale o mais recente.');
    });
  }
  protected async sair(): Promise<void> {
    await this.auth.sair();
    await this.router.navigateByUrl('/entrar');
  }
  private async fazer(acao: () => Promise<void>): Promise<void> {
    this.aviso.set('');
    this.ocupado.set(true);
    try {
      await acao();
    } finally {
      this.ocupado.set(false);
    }
  }
}
