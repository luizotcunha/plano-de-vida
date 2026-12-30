import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { Atividade } from '../../core/atividade';
import { Arquivos } from '../../core/arquivos';
import { Relogio } from '../../core/relogio';
import { OperacaoLote } from '../../dados/dados';
import { Dados } from '../../dados/dados';
import {
  Cartao,
  ExtratoLido,
  faturaDaCompra,
  lancamentoImportado,
  LinhaImportacao,
  lerExtrato,
  prepararImportacao,
  somarMeses,
} from '../../dominio';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';

const ROTULO_ACAO: Record<LinhaImportacao['acao'], string> = {
  novo: 'Novo',
  conciliar: 'Já lançado',
  duplicado: 'Já importado',
  ignorar: 'Ignorado',
};

@Component({
  selector: 'app-importar',
  imports: [FormField, RouterLink, MatButtonModule, MatCheckboxModule, MatIconModule, MatSelectModule, DinheiroPipe, DataPipe, MesPipe],
  templateUrl: './importar.html',
  styleUrl: './importar.scss',
})
export class Importar {
  private readonly dados = inject(Dados);
  private readonly arquivos = inject(Arquivos);
  private readonly relogio = inject(Relogio);
  private readonly snack = inject(MatSnackBar);

  protected readonly rotuloAcao = ROTULO_ACAO;
  protected readonly contas = this.dados.contasAtivas;
  private readonly opcoes = signal({
    contaId: this.dados.contasAtivas().find((c) => c.tipo === 'conta')?.id ?? '',
    inverterSinais: false,
    fatura: '',
  });
  protected readonly f = form(this.opcoes);
  protected readonly extrato = signal<ExtratoLido | null>(null);
  protected readonly nomeArquivo = signal('');
  protected readonly erro = signal('');
  /** Escolhas por transação: incluir e categoria. */
  private readonly escolhas = signal<Record<string, { incluir?: boolean; categoriaId?: string | null }>>({});

  protected readonly conta = computed(() => this.dados.contasAtivas().find((c) => c.id === this.opcoes().contaId));
  protected readonly ehCartao = computed(() => this.conta()?.tipo === 'cartao');
  protected readonly opcoesFatura = computed(() => {
    const c = this.conta();
    if (c?.tipo !== 'cartao') return [];
    const atual = faturaDaCompra(this.relogio.hoje(), (c as Cartao).diaFechamento, (c as Cartao).diaVencimento);
    return [-3, -2, -1, 0, 1].map((d) => somarMeses(atual, d));
  });

  protected readonly linhas = computed(() => {
    const e = this.extrato();
    const c = this.conta();
    if (!e || !c) return [];
    const o = this.opcoes();
    const esc = this.escolhas();
    return prepararImportacao({
      extrato: e,
      conta: c,
      lancamentos: this.dados.todos('lancamentos') as never,
      pagamentos: this.dados.pagamentosFatura(),
      regras: this.dados.regras(),
      inverterSinais: o.inverterSinais,
      fatura: this.ehCartao() && o.fatura ? o.fatura : null,
    }).map((l) => {
      const x = esc[l.transacao.id] ?? {};
      return {
        ...l,
        categoriaId: x.categoriaId !== undefined ? x.categoriaId : l.categoriaId,
        incluir: l.acao === 'novo' || l.acao === 'conciliar' ? (x.incluir ?? true) : false,
      };
    });
  });

  protected readonly contagem = computed(() => {
    const c = { novo: 0, conciliar: 0, duplicado: 0, ignorar: 0, selecionados: 0 };
    for (const l of this.linhas()) {
      c[l.acao]++;
      if (l.incluir) c.selecionados++;
    }
    return c;
  });
  protected readonly categoriasPorTipo = computed(() => ({
    entrada: this.dados.categoriasAtivas().filter((c) => c.tipo === 'entrada'),
    saida: this.dados.categoriasAtivas().filter((c) => c.tipo === 'saida'),
  }));
  protected readonly semCategoria = computed(() => this.linhas().filter((l) => l.incluir && l.acao === 'novo' && !l.categoriaId).length);

  protected async escolherArquivo(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (!arquivo) return;
    this.erro.set('');
    this.escolhas.set({});
    try {
      const e = await this.atividade.durante('Lendo o extrato', async () => lerExtrato(await this.arquivos.lerTexto(arquivo)));
      if (!e.transacoes.length) throw new Error('Nenhuma transação encontrada no arquivo.');
      this.extrato.set(e);
      this.nomeArquivo.set(arquivo.name);
      // OFX de cartão: sugere um cartão como conta.
      if (e.cartao && !this.ehCartao()) {
        const cartao = this.dados.contasAtivas().find((c) => c.tipo === 'cartao');
        if (cartao) this.opcoes.update((o) => ({ ...o, contaId: cartao.id }));
      }
    } catch (err) {
      this.extrato.set(null);
      this.erro.set((err as Error).message);
    }
  }

  protected marcar(id: string, incluir: boolean): void {
    this.escolhas.update((e) => ({ ...e, [id]: { ...e[id], incluir } }));
  }

  protected definirCategoria(id: string, categoriaId: string): void {
    this.escolhas.update((e) => ({ ...e, [id]: { ...e[id], categoriaId } }));
  }

  private readonly atividade = inject(Atividade);
  protected readonly importando = signal(false);

  protected async importar(): Promise<void> {
    const c = this.conta();
    if (!c || this.importando()) return;
    const ops: OperacaoLote[] = [];
    for (const l of this.linhas()) {
      if (!l.incluir) continue;
      if (l.acao === 'novo') {
        ops.push({ tipo: 'criar', colecao: 'lancamentos', dados: { ...lancamentoImportado(l, c.id) } });
      } else if (l.acao === 'conciliar' && l.existenteId) {
        ops.push({ tipo: 'atualizar', colecao: 'lancamentos', id: l.existenteId, dados: { importadoId: l.transacao.id } });
      }
    }
    if (!ops.length) return;
    this.importando.set(true);
    try {
      await this.atividade.durante('Importando lançamentos', () => this.dados.loteSalvoNoAparelho(ops).noAparelho);
    } catch (e) {
      this.erro.set(`Não foi possível importar: ${(e as Error).message}`);
      return;
    } finally {
      this.importando.set(false);
    }
    const novos = ops.filter((o) => o.tipo === 'criar').length;
    this.snack.open(`${novos} lançamento(s) importado(s); ${ops.length - novos} conciliado(s).`, undefined, { duration: 4000 });
    this.extrato.set(null);
    this.nomeArquivo.set('');
  }
}
