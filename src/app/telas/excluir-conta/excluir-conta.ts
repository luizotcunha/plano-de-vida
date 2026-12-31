import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { Autenticacao } from '../../core/autenticacao';
import { Exportacao } from '../../core/exportacao';
import { Sincronizacao } from '../../core/sincronizacao';
import { Dados } from '../../dados/dados';
import { ExclusaoConta } from '../../dados/exclusao-conta';

const PALAVRA = 'EXCLUIR';

/** Fora da casca: durante a exclusão os dados param, e a casca trocaria de tela. */
@Component({
  selector: 'app-excluir-conta',
  imports: [MatButtonModule, MatInputModule, RouterLink],
  template: `
    <main>
      @if (feito()) {
        <h1>Conta excluída</h1>
        <p role="status">Seus dados e seu login foram apagados. Obrigado por ter usado o Plano de Vida.</p>
        <button mat-flat-button (click)="recomecar()">Fechar</button>
      } @else {
        <h1>Excluir minha conta</h1>
        <p>Isso apaga <strong>para sempre</strong> a conta <strong>{{ auth.usuario()?.email }}</strong> e tudo o que é dela: lançamentos, contas, cartões, metas, configurações, dados de uso e relatos. Não dá para desfazer.</p>
        <button mat-stroked-button (click)="baixar()" [disabled]="ocupado() || !dados.completo()">Baixar uma cópia antes</button>
        <mat-form-field subscriptSizing="dynamic">
          <mat-label>Digite {{ palavra }} para confirmar</mat-label>
          <input matInput autocomplete="off" [value]="texto()" (input)="texto.set($any($event.target).value)" />
        </mat-form-field>
        @if (auth.usuario()?.comSenha) {
          <mat-form-field subscriptSizing="dynamic">
            <mat-label>Sua senha</mat-label>
            <input matInput type="password" autocomplete="current-password" (input)="senha.set($any($event.target).value)" />
          </mat-form-field>
        } @else {
          <p class="sub">O Google vai pedir para você confirmar a conta.</p>
        }
        <button mat-flat-button class="perigo" (click)="excluir()" [disabled]="ocupado() || !confirmado()">
          @if (ocupado()) { <span class="giro" aria-hidden="true"></span> Excluindo… } @else { Excluir para sempre }
        </button>
        <a mat-button routerLink="/ajustes">Cancelar</a>
        @if (erro() || auth.erro(); as e) { <p class="erro" role="alert">{{ e }}</p> }
      }
    </main>
  `,
  styles: `
    main { min-height: 100dvh; box-sizing: border-box; display: grid; gap: 14px; align-content: center; max-width: 460px; margin: 0 auto; padding: 24px; }
    h1 { font: var(--mat-sys-headline-small); margin: 0; }
    p { margin: 0; overflow-wrap: anywhere; }
    .sub { color: var(--mat-sys-on-surface-variant); }
    .erro { color: var(--mat-sys-error); }
    .perigo { --mat-button-filled-container-color: var(--mat-sys-error); --mat-button-filled-label-text-color: var(--mat-sys-on-error); }
  `,
})
export class ExcluirConta {
  protected readonly auth = inject(Autenticacao);
  protected readonly dados = inject(Dados);
  private readonly sinc = inject(Sincronizacao);
  private readonly exportacao = inject(Exportacao);
  private readonly exclusao = inject(ExclusaoConta);
  protected readonly palavra = PALAVRA;
  protected readonly texto = signal('');
  protected readonly senha = signal('');
  protected readonly ocupado = signal(false);
  protected readonly feito = signal(false);
  protected readonly erro = signal('');
  protected readonly confirmado = computed(() => this.texto().trim().toUpperCase() === PALAVRA && (!this.auth.usuario()?.comSenha || !!this.senha()));

  protected async baixar(): Promise<void> {
    try {
      await this.exportacao.baixarCopia();
    } catch (e) {
      this.erro.set(`Não foi possível baixar a cópia: ${(e as Error).message}`);
    }
  }

  protected async excluir(): Promise<void> {
    this.erro.set('');
    if (!this.sinc.online()) {
      this.erro.set('Excluir a conta exige internet.');
      return;
    }
    this.ocupado.set(true);
    try {
      if (!(await this.auth.confirmarIdentidade(this.senha()))) return;
      await this.exclusao.excluir();
      this.feito.set(true);
    } catch (e) {
      console.error(e);
      this.erro.set('A exclusão não terminou, e parte dos dados pode já ter sido apagada. Tente de novo para concluir.');
    } finally {
      this.ocupado.set(false);
    }
  }

  /** Recarrega: o banco local foi encerrado. */
  protected recomecar(): void {
    location.href = '/entrar';
  }
}
