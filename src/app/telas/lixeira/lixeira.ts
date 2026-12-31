import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Relogio } from '../../core/relogio';
import { DocumentoComId } from '../../dados/colecao-sincronizada';
import { NomeColecao } from '../../dados/colecoes';
import { Dados } from '../../dados/dados';
import { diasRestantes, Lancamento, naLixeira } from '../../dominio';
import { Dialogos } from '../../ui/dialogo';
import { DataPipe, DinheiroPipe } from '../../ui/formatos';

interface ItemLixeira {
  colecao: NomeColecao;
  id: string;
  tipo: string;
  descricao: string;
  valor: number | null;
  excluidoEm: string;
  diasRestantes: number;
}

const ROTULOS: Partial<Record<NomeColecao, string>> = {
  lancamentos: 'Lançamento',
  contas: 'Conta',
  categorias: 'Categoria',
  metas: 'Meta',
  patrimonio: 'Patrimônio',
};

@Component({
  selector: 'app-lixeira',
  imports: [MatButtonModule, MatIconModule, DinheiroPipe, DataPipe],
  template: `
    <p class="ajuda">Itens excluídos ficam aqui por 30 dias e depois são apagados de vez.</p>
    @if (itens().length) {
      <div class="acoes-topo">
        <button mat-stroked-button (click)="esvaziar()"><mat-icon>delete_forever</mat-icon> Esvaziar lixeira</button>
      </div>
    }
    <ul class="lista">
      @for (i of itens(); track i.colecao + i.id) {
        <li>
          <div class="principal">
            <div>{{ i.descricao }}</div>
            <div class="sub">{{ i.tipo }} · excluído em {{ i.excluidoEm.slice(0, 10) | data }} · apaga em {{ i.diasRestantes }} dia(s)</div>
          </div>
          @if (i.valor !== null) { <span class="valor">{{ i.valor | dinheiro }}</span> }
          <button mat-button (click)="restaurar(i)"><mat-icon>restore_from_trash</mat-icon> Restaurar</button>
        </li>
      } @empty {
        <li class="vazio">A lixeira está vazia.</li>
      }
    </ul>
  `,
  styles: `
    .ajuda { margin-top: 0; }
    .ajuda, .sub, .vazio { color: var(--mat-sys-on-surface-variant); }
    .sub { font: var(--mat-sys-body-small); }
    .lista { list-style: none; padding: 0; }
    .lista li { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; padding: 12px 0; border-bottom: 1px solid var(--mat-sys-outline-variant); }
    .principal { flex: 1 1 200px; min-width: 0; }
    .valor { white-space: nowrap; font-variant-numeric: tabular-nums; }
    .acoes-topo { margin-bottom: 16px; }
  `,
})
export class Lixeira {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly dialogos = inject(Dialogos);
  private readonly snack = inject(MatSnackBar);

  protected readonly itens = computed<ItemLixeira[]>(() => {
    const agora = this.relogio.agoraMs();
    const nomes = this.dados.nomes();
    const lista: ItemLixeira[] = [];
    for (const colecao of Object.keys(ROTULOS) as NomeColecao[]) {
      for (const d of this.dados.todos(colecao) as (DocumentoComId & Record<string, unknown>)[]) {
        if (!naLixeira(d, agora)) continue;
        let descricao = String(d['nome'] ?? '');
        let valor: number | null = null;
        if (colecao === 'lancamentos') {
          const l = d as unknown as Lancamento;
          descricao = `${l.data.split('-').reverse().join('/')} · ${l.descricao || nomes.get(l.categoriaId ?? '') || l.tipo}${l.totalParcelas ? ` (${l.parcela}/${l.totalParcelas})` : ''}`;
          valor = l.tipo === 'entrada' || l.tipo === 'ajuste' ? l.valor : -l.valor;
        }
        lista.push({
          colecao,
          id: d.id,
          tipo: ROTULOS[colecao]!,
          descricao,
          valor,
          excluidoEm: d.excluidoEm!,
          diasRestantes: diasRestantes(d, agora),
        });
      }
    }
    return lista.sort((a, b) => b.excluidoEm.localeCompare(a.excluidoEm));
  });

  protected restaurar(i: ItemLixeira): void {
    this.dados.restaurarDaLixeira(i.colecao, i.id);
    this.snack.open('Restaurado.', undefined, { duration: 2000 });
  }

  protected async esvaziar(): Promise<void> {
    const n = this.itens().length;
    const ok = await this.dialogos.confirmar('Esvaziar lixeira', `${n} item(ns) serão apagados de vez. Não dá para desfazer.`, 'Apagar de vez', true);
    if (!ok) return;
    this.dados.lote(this.itens().map((i) => ({ tipo: 'apagarDeVez' as const, colecao: i.colecao, id: i.id })));
    this.snack.open('Lixeira esvaziada.', undefined, { duration: 2000 });
  }
}
