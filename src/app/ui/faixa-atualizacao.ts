import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Atualizacao } from '../core/atualizacao';

/** Aviso de versão nova já baixada (só no app Android). */
@Component({
  selector: 'app-faixa-atualizacao',
  imports: [MatButtonModule, MatIconModule],
  template: `
    @if (atualizacao.estado() === 'pronta' || atualizacao.estado() === 'instalando') {
      <div class="faixa" role="status">
        <mat-icon aria-hidden="true">update</mat-icon>
        <span>{{ atualizacao.erro() ?? 'Versão ' + atualizacao.nova()?.versao + ' pronta. O app fecha para atualizar; é só abrir de novo.' }}</span>
        <button mat-flat-button (click)="atualizacao.instalar()" [disabled]="atualizacao.estado() === 'instalando'">Atualizar</button>
      </div>
    }
  `,
  styles: `
    .faixa { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; padding: 8px 8px 8px 16px; border-radius: var(--raio);
      background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); text-align: left; }
    mat-icon { flex: none; }
    span { flex: 1; }
  `,
})
export class FaixaAtualizacao {
  protected readonly atualizacao = inject(Atualizacao);
}
