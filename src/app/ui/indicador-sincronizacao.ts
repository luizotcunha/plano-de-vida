import { Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Sincronizacao } from '../core/sincronizacao';

@Component({
  selector: 'app-indicador-sincronizacao',
  imports: [MatIconModule, MatTooltipModule],
  template: `
    <span class="indicador" [class]="sinc.estado()" [matTooltip]="info().dica" role="status" aria-live="polite">
      <mat-icon aria-hidden="true">{{ info().icone }}</mat-icon>
      <span class="texto">{{ info().texto }}</span>
    </span>
  `,
  styles: `
    .indicador {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 10px 2px 6px;
      border-radius: 999px;
      font: var(--mat-sys-label-medium);
      background: var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface);
    }
    mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .sincronizado mat-icon { color: var(--mat-sys-primary); }
    .pendente mat-icon { color: var(--mat-sys-tertiary); }
    .offline { background: var(--mat-sys-error-container); color: var(--mat-sys-on-error-container); }
    @media (max-width: 599px) { .texto { display: none; } .indicador { padding: 4px; } }
  `,
})
export class IndicadorSincronizacao {
  protected readonly sinc = inject(Sincronizacao);
  protected readonly info = computed(() => {
    switch (this.sinc.estado()) {
      case 'offline':
        return { icone: 'cloud_off', texto: 'Sem internet', dica: 'Os lançamentos ficam guardados no aparelho e serão enviados quando a internet voltar.' };
      case 'pendente':
        return { icone: 'cloud_upload', texto: 'Pendente de envio', dica: 'Há alterações ainda não confirmadas pelo servidor.' };
      default:
        return { icone: 'cloud_done', texto: 'Sincronizado', dica: 'Tudo enviado ao servidor.' };
    }
  });
}
