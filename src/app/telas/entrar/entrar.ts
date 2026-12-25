import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';
import { Autenticacao } from '../../core/autenticacao';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-entrar',
  imports: [MatButtonModule, MatCardModule, MatProgressSpinnerModule],
  template: `
    <main>
      <mat-card appearance="outlined">
        <mat-card-header>
          <mat-card-title>Plano de Vida</mat-card-title>
          <mat-card-subtitle>Controle financeiro pessoal</mat-card-subtitle>
        </mat-card-header>
        <mat-card-content>
          <p>Entre com sua conta Google. O primeiro login em cada aparelho precisa de internet; depois o app funciona offline.</p>
          @if (emulador) {
            <p class="aviso">Modo de desenvolvimento (emulador). Use o e-mail <strong>dono&#64;teste.local</strong> na janela de login de teste.</p>
          }
          @if (auth.erro(); as erro) {
            <p class="erro" role="alert">{{ erro }}</p>
          }
        </mat-card-content>
        <mat-card-actions>
          <button mat-flat-button (click)="entrar()" [disabled]="entrando()">
            @if (entrando()) { <mat-spinner diameter="18" /> } @else { Entrar com Google }
          </button>
        </mat-card-actions>
      </mat-card>
    </main>
  `,
  styles: `
    main { min-height: 100dvh; display: grid; place-items: center; padding: 16px; box-sizing: border-box; }
    mat-card { max-width: 420px; width: 100%; }
    .erro { color: var(--mat-sys-error); }
    .aviso { background: var(--mat-sys-tertiary-container); color: var(--mat-sys-on-tertiary-container); padding: 8px 12px; border-radius: 8px; }
    mat-card-actions { padding: 8px 16px 16px; }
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
