import { Component, computed, inject, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Sincronizacao } from '../core/sincronizacao';
import { Dados } from '../dados/dados';

@Component({
  selector: 'app-indicador-sincronizacao',
  imports: [MatTooltipModule],
  template: `
    <span class="indicador" [class]="estado()" [class.compacto]="compacto()" [matTooltip]="info().dica" role="status" aria-live="polite">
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
    .pendente .ponto, .buscando .ponto { background: #e0a100; }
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
  private readonly dados = inject(Dados);
  /** "Sincronizado" só depois de enviar tudo e de receber tudo. */
  protected readonly estado = computed(() => {
    const e = this.sinc.estado();
    return e === 'sincronizado' && (!this.dados.completo() || this.dados.buscando()) ? 'buscando' : e;
  });
  protected readonly info = computed(() => {
    switch (this.estado()) {
      case 'offline':
        return { texto: 'Sem internet', dica: 'Os lançamentos ficam guardados no aparelho e serão enviados quando a internet voltar.' };
      case 'pendente':
        return { texto: 'Pendente de envio', dica: 'Há alterações ainda não confirmadas pelo servidor.' };
      case 'buscando':
        return { texto: 'Buscando dados', dica: 'Baixando seus dados do servidor.' };
      default:
        return { texto: 'Sincronizado', dica: 'Tudo enviado ao servidor.' };
    }
  });
}
