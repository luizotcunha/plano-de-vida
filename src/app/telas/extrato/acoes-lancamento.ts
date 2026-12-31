import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { ehPagamentoParcial, Lancamento } from '../../dominio';
import { IconeCategoria } from '../../ui/categoria-visual';
import { DataPipe, MesPipe } from '../../ui/formatos';
import { Valor } from '../../ui/valor';

export interface DadosAcoes {
  l: Lancamento;
  titulo: string;
  detalhe: string;
  categoria: string | null;
  valor: number;
  travado: boolean;
}
export type AcaoLancamento = 'editar' | 'duplicar' | 'excluir';

/** Detalhes do lançamento e ações (abre ao tocar no extrato). */
@Component({
  selector: 'app-acoes-lancamento',
  imports: [MatListModule, MatIconModule, MatButtonModule, IconeCategoria, Valor, DataPipe, MesPipe],
  template: `
    <div class="cabecalho">
      <app-icone-categoria [nome]="d.categoria" [tipo]="d.l.tipo" />
      <div class="texto">
        <strong>{{ d.titulo }}</strong>
        <span class="suave">{{ d.l.data | data }} · {{ d.detalhe }}</span>
        @if (d.l.fatura) { <span class="suave">Fatura {{ d.l.fatura | mes }}@if (d.l.totalParcelas) { · parcela {{ d.l.parcela }}/{{ d.l.totalParcelas }} }</span> }
      </div>
      <app-valor class="valor" [centavos]="d.valor" [sinal]="d.valor > 0 ? 'entrada' : 'neutro'" [mostrarMais]="true" />
    </div>
    @if (d.travado) { <p class="aviso">Fatura paga: só a categoria da compra pode mudar. Para o resto, desfaça o pagamento em Cartões.</p> }
    @if (d.l.recorrenciaId && !d.travado) { <p class="aviso">Lançamento de uma recorrente: editar aqui muda só este mês. Para mudar todos os meses, use o menu Recorrentes.</p> }
    <mat-nav-list>
      <button mat-list-item (click)="escolher('editar')" [disabled]="parcial"><mat-icon matListItemIcon>edit</mat-icon><span matListItemTitle>{{ d.travado && !parcial ? 'Mudar categoria' : d.l.recorrenciaId ? 'Editar só este mês' : 'Editar' }}</span></button>
      <button mat-list-item (click)="escolher('duplicar')" [disabled]="parcial"><mat-icon matListItemIcon>content_copy</mat-icon><span matListItemTitle>Duplicar</span></button>
      <button mat-list-item (click)="escolher('excluir')" [disabled]="d.travado"><mat-icon matListItemIcon>delete</mat-icon><span matListItemTitle>Excluir</span></button>
    </mat-nav-list>
  `,
  styles: `
    .cabecalho { display: flex; gap: 12px; align-items: center; padding: 16px 8px 16px; }
    .texto { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .suave { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .valor { font: var(--mat-sys-title-large); }
    .aviso { margin: 0 8px 12px; padding: 12px 16px; border-radius: 12px; background: var(--mat-sys-surface-container-high); font: var(--mat-sys-body-small); }
    mat-nav-list { display: grid; gap: 4px; }
    /* O botão da lista vem com a borda e o fundo do navegador. */
    button { width: 100%; border: 0; background: none; text-align: left; cursor: pointer; }
  `,
})
export class AcoesLancamento {
  protected readonly d = inject<DadosAcoes>(MAT_BOTTOM_SHEET_DATA);
  /** Pagamento parcial de fatura: só dá para excluir. */
  protected readonly parcial = ehPagamentoParcial(this.d.l);
  private readonly ref = inject(MatBottomSheetRef<AcoesLancamento, AcaoLancamento>);
  protected escolher(a: AcaoLancamento): void {
    this.ref.dismiss(a);
  }
}
