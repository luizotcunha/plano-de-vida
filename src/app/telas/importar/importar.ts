import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { Atividade } from '../../core/atividade';
import { Arquivos } from '../../core/arquivos';
import { linhasDoPdf } from '../../core/leitor-pdf';
import { Recebidos } from '../../core/recebidos';
import { Relogio } from '../../core/relogio';
import { OperacaoLote } from '../../dados/dados';
import { Dados } from '../../dados/dados';
import {
  Cartao,
  chaveDescricao,
  comprasPositivas,
  conferirImportacao,
  ExtratoLido,
  gravacoesDaImportacao,
  Lancamento,
  lerPdf,
  normalizar,
  regraParaLembrar,
  sugerirCategoria,
  faturaDaCompra,
  LinhaImportacao,
  lerExtrato,
  prepararImportacao,
  somarMeses,
} from '../../dominio';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';

const ROTULO_ACAO: Record<LinhaImportacao['acao'], string> = {
  novo: 'Novo',
  fatura: 'Paga fatura',
  conciliar: 'Já lançado',
  duplicado: 'Já importado',
  ignorar: 'Ignorado',
};

/** Pelo conteúdo também: outro app pode compartilhar sem dizer o nome nem o tipo. */
async function ehPdf(a: File): Promise<boolean> {
  return /\.pdf$/i.test(a.name) || a.type === 'application/pdf' || (await a.slice(0, 5).text()) === '%PDF-';
}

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
  private readonly escolhas = signal<Record<string, { incluir?: boolean; categoriaId?: string | null; separado?: boolean }>>({});
  /** Criar regras com as categorias escolhidas à mão. */
  protected readonly lembrar = signal(true);
  /** Mandar para a lixeira o ajuste de saldo que o extrato já explica. */
  protected readonly tirarAjuste = signal(true);

  protected readonly conta = computed(() => this.dados.contasAtivas().find((c) => c.id === this.opcoes().contaId));
  protected readonly ehCartao = computed(() => this.conta()?.tipo === 'cartao');
  protected readonly opcoesFatura = computed(() => {
    const c = this.conta();
    if (c?.tipo !== 'cartao') return [];
    const atual = faturaDaCompra(this.relogio.hoje(), (c as Cartao).diaFechamento, (c as Cartao).diaVencimento);
    const lista = [-3, -2, -1, 0, 1].map((d) => somarMeses(atual, d));
    const doArquivo = this.extrato()?.fatura;
    return doArquivo && !lista.includes(doArquivo) ? [...lista, doArquivo].sort() : lista;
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
      lancamentos: this.dados.todos('lancamentos') as Lancamento[],
      cartoes: this.dados.cartoes() as Cartao[],
      separadas: new Set(Object.keys(esc).filter((id) => esc[id].separado)),
      pagamentos: this.dados.pagamentosFatura(),
      regras: this.dados.regras(),
      inverterSinais: o.inverterSinais,
      fatura: this.ehCartao() && o.fatura ? o.fatura : null,
    }).map((l) => {
      const x = esc[l.transacao.id] ?? {};
      return {
        ...l,
        categoriaId: x.categoriaId !== undefined ? x.categoriaId : l.categoriaId,
        incluir: l.acao === 'novo' || l.acao === 'conciliar' || l.acao === 'fatura' ? (x.incluir ?? !l.desmarcada) : false,
        separado: !!x.separado,
      };
    });
  });

  protected readonly contagem = computed(() => {
    const c = { novo: 0, fatura: 0, conciliar: 0, duplicado: 0, ignorar: 0, selecionados: 0 };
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

  /** O app, como ficará depois de importar, contra o saldo ou o total do banco. */
  protected readonly conferencia = computed(() => {
    const extrato = this.extrato();
    const conta = this.conta();
    if (!extrato || !conta) return null;
    return conferirImportacao({
      extrato,
      conta,
      linhas: this.linhas(),
      lancamentos: this.dados.lancamentos(),
      pagamentos: this.dados.pagamentosFatura(),
      cartoes: this.dados.cartoes() as Cartao[],
      fatura: this.opcoes().fatura || null,
    });
  });
  protected readonly escolheuCategoria = computed(() => Object.values(this.escolhas()).some((e) => !!e.categoriaId));
  protected readonly abs = Math.abs;

  protected async escolherArquivo(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = '';
    if (arquivo) await this.ler(arquivo);
  }

  constructor() {
    // Arquivo mandado pelo "Compartilhar" do Android, com a tela abrindo ou já aberta.
    const recebidos = inject(Recebidos);
    effect(() => {
      if (!recebidos.pendente() || this.importando()) return;
      untracked(() => {
        const a = recebidos.pegar();
        if (a instanceof File) void this.ler(a);
        else if (a) {
          this.extrato.set(null);
          this.erro.set(a.erro);
        }
      });
    });
  }

  private async ler(arquivo: File): Promise<void> {
    this.erro.set('');
    this.escolhas.set({});
    try {
      const e = await this.atividade.durante('Lendo o extrato', async () =>
        (await ehPdf(arquivo)) ? lerPdf(await linhasDoPdf(arquivo)) : lerExtrato(await this.arquivos.lerTexto(arquivo)),
      );
      if (!e.transacoes.length) throw new Error('Nenhuma transação encontrada no arquivo.');
      this.extrato.set(e);
      this.nomeArquivo.set(arquivo.name);
      // O arquivo diz se é de cartão (ou de conta, no PDF): sugere a certa.
      if (e.cartao !== this.ehCartao() && (e.cartao || e.formato === 'pdf')) {
        const servem = this.dados.contasAtivas().filter((c) => (c.tipo === 'cartao') === e.cartao);
        const certa = (e.formato === 'pdf' && servem.find((c) => normalizar(c.nome).includes('mercado pago'))) || servem[0];
        if (certa) this.opcoes.update((o) => ({ ...o, contaId: certa.id }));
      }
      this.opcoes.update((o) => ({ ...o, fatura: e.fatura ?? (e.formato === 'pdf' ? '' : o.fatura), inverterSinais: e.formato === 'csv' ? (this.ehCartao() && (e.comprasPositivas ?? comprasPositivas(e.transacoes))) : e.formato === 'pdf' ? false : o.inverterSinais }));
      this.tirarAjuste.set(true);
    } catch (err) {
      this.extrato.set(null);
      this.erro.set((err as Error).message);
    }
  }

  protected marcar(id: string, incluir: boolean): void {
    this.escolhas.update((e) => ({ ...e, [id]: { ...e[id], incluir } }));
  }

  /** Vale também para as outras linhas novas com a mesma descrição. */
  protected definirCategoria(id: string, categoriaId: string): void {
    const linhas = this.linhas();
    const esta = linhas.find((l) => l.transacao.id === id);
    if (!esta) return;
    const chave = chaveDescricao(esta.transacao.descricao);
    const iguais = linhas.filter((l) => l === esta || (chave && l.acao === 'novo' && l.tipo === esta.tipo && chaveDescricao(l.transacao.descricao) === chave));
    this.escolhas.update((e) => ({ ...e, ...Object.fromEntries(iguais.map((l) => [l.transacao.id, { ...e[l.transacao.id], categoriaId }])) }));
  }

  /** "Não é a recorrente": lança como um movimento novo. */
  protected separar(id: string, separado: boolean): void {
    this.escolhas.update((e) => ({ ...e, [id]: { ...e[id], separado } }));
  }

  /** Regras para as categorias escolhidas à mão que o app não sugeriria sozinho. */
  private regrasALembrar(): OperacaoLote[] {
    const esc = this.escolhas();
    const regras = this.dados.regras();
    const feitas = new Set<string>();
    return this.linhas().flatMap((l): OperacaoLote[] => {
      const categoriaId = esc[l.transacao.id]?.categoriaId;
      const chave = `${l.tipo}|${chaveDescricao(l.transacao.descricao)}`;
      if (l.acao !== 'novo' || !l.incluir || !categoriaId || feitas.has(chave)) return [];
      feitas.add(chave);
      if (sugerirCategoria(l.transacao.descricao, l.tipo, regras, this.dados.lancamentos())?.categoriaId === categoriaId) return [];
      const r = regraParaLembrar(l.transacao.descricao, l.tipo, categoriaId, regras);
      if (!r) return [];
      return [r.id ? { tipo: 'atualizar', colecao: 'regras', id: r.id, dados: { categoriaId } } : { tipo: 'criar', colecao: 'regras', dados: { ...r.dados } }];
    });
  }

  private readonly atividade = inject(Atividade);
  protected readonly importando = signal(false);

  protected async importar(): Promise<void> {
    const c = this.conta();
    if (!c || this.importando()) return;
    const n = this.contagem();
    const marcadas = this.linhas().filter((l) => l.incluir);
    const ops = gravacoesDaImportacao(marcadas, c, this.dados.cartoes() as Cartao[]).map((g): OperacaoLote => {
      if (g.em === 'pagamentosFatura') {
        // Pode existir na lixeira (pagamento desfeito): mantém a data de criação.
        const antes = this.dados.todos('pagamentosFatura').find((x) => x.id === g.id) as { criadoEm?: string } | undefined;
        return { tipo: 'gravarComoEsta', colecao: g.em, id: g.id, dados: { ...g.dados, criadoEm: antes?.criadoEm ?? this.relogio.agoraISO(), excluidoEm: null } };
      }
      return g.id === null ? { tipo: 'criar', colecao: g.em, dados: { ...g.dados } } : { tipo: 'atualizar', colecao: g.em, id: g.id, dados: { ...g.dados } };
    });
    const ajuste = this.tirarAjuste() ? this.conferencia()?.ajusteSobrando : null;
    if (ajuste) ops.push({ tipo: 'excluir', colecao: 'lancamentos', id: ajuste.id });
    if (this.lembrar()) ops.push(...this.regrasALembrar());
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
    const quantos = (acao: LinhaImportacao['acao']) => marcadas.filter((l) => l.acao === acao).length;
    const faturas = n.fatura ? `; ${quantos('fatura')} pagamento(s) de fatura` : '';
    this.snack.open(`${quantos('novo')} lançamento(s) importado(s); ${quantos('conciliar')} conciliado(s)${faturas}.`, undefined, { duration: 4000 });
    this.extrato.set(null);
    this.nomeArquivo.set('');
  }
}
