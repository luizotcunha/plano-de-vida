import { Component, computed, inject, input } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Atualizacao } from '../core/atualizacao';
import { VERSAO_APP } from '../versao';

/** Semáforo com a versão do app: verde em dia, amarelo sem conferir, vermelho desatualizado. */
@Component({
  selector: 'app-semaforo-versao',
  imports: [MatTooltipModule],
  template: `
    <button type="button" class="semaforo" [class]="info().cor" [matTooltip]="info().dica" [attr.aria-label]="'Versão ' + versao + ': ' + info().dica" (click)="tocar()">
      <span class="luzes" aria-hidden="true"><i class="vermelho"></i><i class="amarelo"></i><i class="verde"></i></span>
      @if (!compacto()) { v{{ versao }} }
    </button>
  `,
  styles: `
    .semaforo { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 6px 12px; border: 0; border-radius: 999px; background: none; cursor: pointer;
      font: var(--mat-sys-label-medium); color: var(--mat-sys-on-surface-variant); white-space: nowrap; }
    .semaforo:hover { background: var(--mat-sys-surface-container-high); }
    .luzes { display: inline-flex; gap: 3px; padding: 3px 4px; border-radius: 999px; background: #2b2d33; }
    i { width: 8px; height: 8px; border-radius: 50%; background: #5a5d66; }
    .semaforo.vermelho i.vermelho { background: #ff5449; }
    .semaforo.amarelo i.amarelo { background: #ffc233; }
    .semaforo.verde i.verde { background: #3ddc84; }
  `,
})
export class SemaforoVersao {
  /** Só as luzes (barra do celular); a versão completa fica em Ajustes. */
  readonly compacto = input(false);
  private readonly atualizacao = inject(Atualizacao);
  protected readonly versao = VERSAO_APP;
  protected readonly info = computed(() => {
    const nova = this.atualizacao.nova()?.versao;
    switch (this.atualizacao.estado()) {
      case 'em-dia':
        return { cor: 'verde', dica: 'é a mais recente' };
      case 'baixando':
        return { cor: 'vermelho', dica: `baixando a versão ${nova}` };
      case 'instalando':
        return { cor: 'vermelho', dica: `instalando a versão ${nova}` };
      case 'pronta':
        return { cor: 'vermelho', dica: `há a versão ${nova}, toque para trocar` };
      case 'erro':
        return { cor: 'amarelo', dica: 'não deu para conferir, toque para tentar de novo' };
      default:
        return { cor: 'amarelo', dica: 'conferindo se há versão nova' };
    }
  });

  protected tocar(): void {
    if (this.atualizacao.estado() === 'pronta') void this.atualizacao.instalar();
    else void this.atualizacao.verificar(true);
  }
}
