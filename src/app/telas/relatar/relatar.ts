import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatInputModule } from '@angular/material/input';
import { RegistroErros } from '../../core/registro-erros';
import { Relatos, TipoRelato } from '../../core/relatos';
import { Sincronizacao } from '../../core/sincronizacao';

@Component({
  selector: 'app-relatar',
  imports: [MatButtonModule, MatButtonToggleModule, MatCheckboxModule, MatInputModule],
  template: `
    @if (enviado()) {
      <p role="status">Recebemos seu relato. Obrigado por ajudar a melhorar o app.</p>
      <button mat-stroked-button (click)="enviado.set(false)">Enviar outro</button>
    } @else {
      <p>Conte o que aconteceu e o que você esperava. Não escreva senhas nem números de conta ou cartão.</p>
      <mat-button-toggle-group [value]="tipo()" (change)="tipo.set($event.value)" aria-label="Tipo" hideSingleSelectionIndicator>
        <mat-button-toggle value="problema">Problema</mat-button-toggle>
        <mat-button-toggle value="sugestao">Sugestão</mat-button-toggle>
      </mat-button-toggle-group>
      <mat-form-field>
        <mat-label>Descrição</mat-label>
        <textarea matInput rows="6" maxlength="2000" [value]="texto()" (input)="texto.set($any($event.target).value)"></textarea>
      </mat-form-field>
      @if (erros) {
        <mat-checkbox [checked]="comErros()" (change)="comErros.set($event.checked)">Mandar junto os últimos erros do app</mat-checkbox>
        <details><summary>Ver o que vai junto</summary><pre>{{ erros }}</pre></details>
      }
      <p class="sub">Vão também seu e-mail, a versão do app e se é o site ou o Android.</p>
      <button mat-flat-button (click)="enviar()" [disabled]="enviando() || !texto().trim()">{{ enviando() ? 'Enviando…' : 'Enviar' }}</button>
      @if (erro(); as e) { <p class="erro" role="alert">{{ e }}</p> }
    }
  `,
  styles: `
    :host { display: grid; gap: 18px; justify-items: start; max-width: 640px; }
    p { margin: 0; }
    mat-form-field { width: 100%; }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
    .sub { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .erro { color: var(--mat-sys-error); }
  `,
})
export class Relatar {
  private readonly relatos = inject(Relatos);
  private readonly sinc = inject(Sincronizacao);
  protected readonly erros = inject(RegistroErros).resumo();
  protected readonly tipo = signal<TipoRelato>('problema');
  protected readonly texto = signal('');
  protected readonly comErros = signal(true);
  protected readonly enviando = signal(false);
  protected readonly enviado = signal(false);
  protected readonly erro = signal('');

  protected async enviar(): Promise<void> {
    this.erro.set('');
    if (!this.sinc.online()) {
      this.erro.set('Sem internet. O texto continua aqui; envie quando a conexão voltar.');
      return;
    }
    this.enviando.set(true);
    try {
      await this.relatos.enviar(this.tipo(), this.texto(), this.comErros() ? this.erros : '');
      this.texto.set('');
      this.enviado.set(true);
    } catch (e) {
      console.error(e);
      this.erro.set('Não foi possível enviar. Tente de novo em instantes.');
    } finally {
      this.enviando.set(false);
    }
  }
}
