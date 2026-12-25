import { Component, computed, inject, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Sincronizacao } from '../core/sincronizacao';

@Component({
  selector: 'app-indicador-sincronizacao',
  imports: [MatTooltipModule],
  template: `
    <span class="indicador" [class]="sinc.estado()" [class.compacto]="compacto()" [matTooltip]="info().dica" role="status" aria-live="polite">
      <span class="ponto" aria-hidden="true"></span>
      <span class="texto">{{ info().texto }}</span>
    </span>
  `,
  styles: `
    .indicador {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 6px 12px; border-radius: 999px;
      font: var(--mat-sys-label-medium); color: var(--mat-sys-on-surface-variant);
    }
    .ponto { width: 8px; height: 8px; border-radius: 50%; background: var(--cor-entrada); }
    .pendente .ponto { background: #e0a100; }
    .offline { background: var(--mat-sys-error-container); color: var(--mat-sys-on-error-container); }
    .offline .ponto { background: var(--mat-sys-error); }
    .compacto { padding: 8px; }
    .compacto .texto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    .compacto.offline .texto, .compacto.pendente .texto { position: static; width: auto; height: auto; clip: auto; }
  `,
})
export class IndicadorSincronizacao {
  /** Só o ponto colorido (texto aparece quando há problema). */
  readonly compacto = input(false);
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
