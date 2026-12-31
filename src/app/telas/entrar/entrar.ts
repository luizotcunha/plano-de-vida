import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { Autenticacao } from '../../core/autenticacao';
import { Exemplo } from '../../dados/exemplo';
import { FaixaAtualizacao } from '../../ui/faixa-atualizacao';
import { SemaforoVersao } from '../../ui/semaforo-versao';
import { environment } from '../../../environments/environment';

type Modo = 'inicio' | 'senha' | 'criar' | 'esqueci';
const MINIMO_SENHA = 8;

@Component({
  selector: 'app-entrar',
  imports: [MatButtonModule, MatInputModule, RouterLink, FaixaAtualizacao, SemaforoVersao],
  template: `
    <main>
      <div class="cartao">
        <img src="icons/icone.svg" alt="" width="72" height="72" />
        <h1>Plano de Vida</h1>
        <p class="lema">Seu dinheiro organizado hoje e planejado para o futuro.</p>
        @if (modo() === 'inicio') {
          <button mat-flat-button class="entrar" (click)="google()" [disabled]="entrando()">
            @if (entrando()) { <span class="giro" aria-hidden="true"></span> Entrando… } @else { Entrar com Google }
          </button>
          <button mat-stroked-button class="entrar" (click)="trocar('senha')" [disabled]="entrando()">Entrar com e-mail</button>
          <button mat-button (click)="verExemplo()" [disabled]="entrando()">Ver com dados de exemplo</button>
        } @else {
          <form (submit)="enviar(email.value); $event.preventDefault()">
            <h2>{{ titulo() }}</h2>
            <mat-form-field><mat-label>E-mail</mat-label><input matInput #email type="email" name="email" autocomplete="email" required /></mat-form-field>
            @if (modo() !== 'esqueci') {
              <mat-form-field>
                <mat-label>Senha</mat-label>
                <input matInput [value]="senha()" (input)="senha.set($any($event.target).value)" type="password" name="senha" [attr.autocomplete]="modo() === 'criar' ? 'new-password' : 'current-password'" required />
                @if (modo() === 'criar') { <mat-hint>Pelo menos 8 caracteres</mat-hint> }
              </mat-form-field>
            }
            <button mat-flat-button class="entrar" type="submit" [disabled]="entrando()">
              @if (entrando()) { <span class="giro" aria-hidden="true"></span> Um instante… } @else { {{ titulo() }} }
            </button>
          </form>
          @if (modo() === 'senha') {
            <button mat-button (click)="trocar('criar')">Criar uma conta</button>
            <button mat-button (click)="trocar('esqueci')">Esqueci a senha</button>
          }
          <button mat-button (click)="trocar(modo() === 'senha' ? 'inicio' : 'senha')">Voltar</button>
        }
        @if (aviso(); as a) { <p role="status">{{ a }}</p> }
        @if (erroLocal() || auth.erro(); as erro) { <p class="erro" role="alert">{{ erro }}</p> }
        <p class="ajuda">Ao entrar, você concorda com os <a routerLink="/termos">termos de uso</a> e a <a routerLink="/privacidade">política de privacidade</a>.</p>
        <p class="ajuda">O primeiro login em cada aparelho precisa de internet; depois o app funciona offline.</p>
        <app-faixa-atualizacao />
        @if (emulador) {
          <p class="aviso">Modo de desenvolvimento (emulador). Use o e-mail <strong>dono&#64;teste.local</strong> na janela de login de teste.</p>
        }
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
    a { color: var(--mat-sys-primary); }
    form { display: grid; gap: 8px; width: 100%; }
    h2 { font: var(--mat-sys-title-large); margin: 0 0 8px; }
  `,
})
export class Entrar {
  protected readonly auth = inject(Autenticacao);
  private readonly router = inject(Router);
  private readonly exemplo = inject(Exemplo);
  protected readonly entrando = signal(false);
  protected readonly emulador = environment.usarEmulador;
  protected readonly modo = signal<Modo>('inicio');
  protected readonly senha = signal('');
  protected readonly aviso = signal('');
  protected readonly erroLocal = signal('');
  protected readonly titulo = computed(() => ({ inicio: '', senha: 'Entrar', criar: 'Criar conta', esqueci: 'Receber link por e-mail' })[this.modo()]);

  protected trocar(m: Modo): void {
    this.modo.set(m);
    this.senha.set('');
    this.aviso.set('');
    this.erroLocal.set('');
    this.auth.erro.set(null);
  }

  protected google(): Promise<void> {
    return this.fazer(() => this.auth.entrar());
  }

  protected enviar(email: string): Promise<void> {
    const senha = this.senha();
    this.erroLocal.set('');
    this.aviso.set('');
    if (this.modo() === 'criar' && senha.length < MINIMO_SENHA) {
      this.erroLocal.set(`Use uma senha com pelo menos ${MINIMO_SENHA} caracteres.`);
      return Promise.resolve();
    }
    if (this.modo() === 'esqueci') {
      return this.fazer(async () => {
        if (await this.auth.esqueciSenha(email)) this.aviso.set('Se houver uma conta com esse e-mail, o link para trocar a senha chega em alguns minutos. Olhe também o spam.');
      });
    }
    return this.fazer(() => (this.modo() === 'criar' ? this.auth.criarConta(email, senha) : this.auth.entrarComSenha(email, senha)));
  }

  protected async verExemplo(): Promise<void> {
    this.exemplo.abrir();
    await this.router.navigateByUrl('/painel');
  }

  private async fazer(acao: () => Promise<void>): Promise<void> {
    this.entrando.set(true);
    try {
      await acao();
      // Sem e-mail confirmado, a guarda leva para a tela de confirmação.
      if (this.auth.usuario() || this.auth.aConfirmar()) await this.router.navigateByUrl('/');
    } finally {
      this.entrando.set(false);
    }
  }
}
