import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Atualizacao } from '../core/atualizacao';

/** Versão nova (app Android ou site): o que está sendo feito, quanto falta e o botão de atualizar. */
@Component({
  selector: 'app-faixa-atualizacao',
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule],
  template: `
    @if (atualizacao.andamento(); as andamento) {
      <div class="faixa">
        <mat-icon aria-hidden="true">update</mat-icon>
        <div class="texto">
          <span>{{ andamento }}</span>
          <mat-progress-bar [mode]="atualizacao.porcentagem() === null ? 'indeterminate' : 'determinate'" [value]="atualizacao.porcentagem() ?? 0" aria-label="Andamento da atualização" />
        </div>
        @if (atualizacao.podeRepetir()) { <button mat-flat-button (click)="atualizacao.instalar()">Tentar de novo</button> }
      </div>
    } @else if (atualizacao.estado() === 'pronta') {
      <div class="faixa" role="status">
        <mat-icon aria-hidden="true">update</mat-icon>
        <span class="texto">{{ texto() }}</span>
        <button mat-flat-button (click)="atualizacao.instalar()">Atualizar</button>
      </div>
    } @else if (atualizacao.falhouDownload()) {
      <div class="faixa" role="status">
        <mat-icon aria-hidden="true">update</mat-icon>
        <span class="texto">{{ atualizacao.erro() }}</span>
        <button mat-flat-button (click)="atualizacao.verificar(true)">Tentar de novo</button>
      </div>
    }
  `,
  styles: `
    .faixa { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; padding: 12px 12px 12px 16px; border-radius: var(--raio);
      background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); text-align: left; }
    mat-icon { flex: none; }
    .texto { flex: 1; min-width: 0; font-variant-numeric: tabular-nums; }
    mat-progress-bar { margin-top: 8px; border-radius: 999px; }
  `,
})
export class FaixaAtualizacao {
  protected readonly atualizacao = inject(Atualizacao);
  protected readonly texto = computed(() => {
    const a = this.atualizacao;
    return a.erro() ?? `Versão ${a.nova()?.versao} pronta. ${a.android ? 'O app fecha para atualizar; é só abrir de novo.' : 'A página recarrega para atualizar.'}`;
  });
}
