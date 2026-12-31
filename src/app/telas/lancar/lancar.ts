import { Component, computed, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { form, FormField, max, maxLength, min, required, submit, validate } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleChange, MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatChipsModule } from '@angular/material/chips';
import { IconeCategoria } from '../../ui/categoria-visual';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { gravarLocal, lerLocal } from '../../core/armazenamento-local';
import { ContaAtiva } from '../../core/conta-ativa';
import { Relogio } from '../../core/relogio';
import { Dados, OperacaoLote } from '../../dados/dados';
import {
  Cartao,
  compraTravada,
  dataValida,
  descricoesFrequentes,
  ehPagamentoParcial,
  parecidosComOutraCategoria,
  regraParaLembrar,
  DestinoAporte,
  mesDaData,
  normalizar,
  sugerirCategoria,
  faturaPaga,
  faturaSugerida,
  Lancamento,
  MesISO,
  montarLancamentos,
  NovoLancamento,
  PagamentoFatura,
  somarMeses,
  TipoLancamento,
  validarNovoLancamento,
  planoDeParcelas,
} from '../../dominio';
import { CampoDinheiro } from '../../ui/campos';
import { DinheiroPipe, MesPipe } from '../../ui/formatos';
import { numeroValido } from '../../ui/validacoes';

interface Ultimos {
  contaId?: string;
  categoriaId?: string;
}

interface ModeloLancamento {
  tipo: TipoLancamento;
  valor: number;
  estorno: boolean;
  data: string;
  contaId: string;
  parcelas: number;
  /** Parcelado: o valor digitado é o de cada parcela (senão é o total). */
  valorDaParcela: boolean;
  /** Parcelado já em andamento: próxima parcela a pagar (1 = desde o começo). */
  parcelaInicial: number;
  contaDestinoId: string;
  categoriaId: string;
  destinoAporte: DestinoAporte | '';
  metaId: string;
  descricao: string;
  repetir: boolean;
  repetirMeses: number;
  /** Repetir sem data para acabar: cria uma conta fixa (recorrência). */
  semFim: boolean;
}

@Component({
  selector: 'app-lancar',
  imports: [
    FormField,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatCheckboxModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatAutocompleteModule,
    MatChipsModule,
    IconeCategoria,
    CampoDinheiro,
    MesPipe,
    DinheiroPipe,
  ],
  templateUrl: './lancar.html',
  styleUrl: './lancar.scss',
})
export class Lancar {
  private readonly dados = inject(Dados);
  private readonly contaAtiva = inject(ContaAtiva);
  private chaveUltimo(tipo: string): string {
    return `ultimo:${tipo}:${this.contaAtiva.id()}`;
  }
  private readonly relogio = inject(Relogio);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  /** Rota /lancar/:id (editar) e ?duplicar=id. */
  readonly id = input<string>();
  readonly duplicar = input<string>();
  /** ?conta=id: já abre com esta conta/cartão (ex.: "Nova compra" na tela Cartões). */
  readonly conta = input<string>();
  /** ?de=cartoes: ao salvar ou cancelar a edição, volta para Cartões (senão, para o Extrato). */
  readonly de = input<string>();
  protected readonly voltarPara = computed(() => (this.de() === 'cartoes' ? '/cartoes' : '/extrato'));

  protected readonly erros = signal<string[]>([]);
  protected readonly editando = computed(() => !!this.id());

  /**
   * Origem do formulário: lançamento novo, ou o lançamento a editar/duplicar.
   * Só muda quando os dados carregam ou a rota muda (não a cada sincronização).
   */
  private readonly origem = computed<{ pronto: boolean; lancamento?: Lancamento }>(() => {
    const id = this.id() ?? this.duplicar();
    const pronto = this.dados.carregado();
    if (!id || !pronto) return { pronto };
    return { pronto, lancamento: untracked(() => this.dados.lancamentos().find((l) => l.id === id)) };
  }, { equal: (a, b) => a.pronto === b.pronto && a.lancamento?.id === b.lancamento?.id });
  protected readonly original = computed<Lancamento | undefined>(() => {
    const id = this.id();
    return id ? this.dados.lancamentos().find((l) => l.id === id) : undefined;
  });
  protected readonly travado = computed(() => {
    const o = this.original();
    return !!o && (ehPagamentoParcial(o) || compraTravada(o, this.dados.pagamentosFatura()));
  });

  /** Modelo do formulário: recomeça só quando muda a origem (novo, editar ou duplicar). */
  protected readonly modelo = linkedSignal<{ pronto: boolean; lancamento?: Lancamento }, ModeloLancamento>({
    source: this.origem,
    computation: ({ lancamento }, anterior) =>
      untracked(() => {
        if (lancamento) return this.modeloDe(lancamento);
        const novo = this.modeloNovo(anterior?.value.tipo ?? 'saida');
        if (!anterior || anterior.source.lancamento) return novo;
        // Dados terminaram de carregar com o formulário já em uso: mantém o
        // que foi digitado e só completa conta e categoria se estiverem vazias.
        const atual = anterior.value;
        // Descrição digitada antes de carregar: aplica agora a categoria sugerida.
        const sugerida =
          atual.descricao && (atual.tipo === 'entrada' || atual.tipo === 'saida')
            ? sugerirCategoria(atual.descricao, atual.tipo, this.dados.regras(), this.dados.lancamentos())?.categoriaId
            : undefined;
        return {
          ...atual,
          contaId: atual.contaId || novo.contaId,
          categoriaId: atual.categoriaId || sugerida || novo.categoriaId,
        };
      }),
  });

  protected readonly f = form(this.modelo, (s) => {
    numeroValido(s.valor);
    min(s.valor, 1, { message: 'Informe um valor maior que zero.' });
    required(s.data, { message: 'Informe a data.' });
    min(s.parcelas, 1);
    max(s.parcelas, 120);
    min(s.parcelaInicial, 1);
    validate(s.parcelaInicial, ({ value, valueOf }) =>
      value() > valueOf(s.parcelas) ? { kind: 'parcelaInicial', message: 'Maior que o número de parcelas.' } : undefined,
    );
    min(s.repetirMeses, 2);
    max(s.repetirMeses, 120);
    maxLength(s.descricao, 200);
  });

  protected readonly contasDoTipo = computed(() => {
    const tipo = this.modelo().tipo;
    return this.dados.contasAtivas().filter((c) => tipo === 'saida' || c.tipo === 'conta');
  });
  protected readonly contasDestino = computed(() =>
    this.dados.contasAtivas().filter((c) => c.tipo === 'conta' && c.id !== this.modelo().contaId),
  );
  protected readonly categoriasDoTipo = computed(() => {
    const tipo = this.modelo().tipo;
    return this.dados.categoriasAtivas().filter((c) => c.tipo === tipo);
  });
  /** Uso de cada categoria nos últimos 90 dias (as mais usadas aparecem primeiro). */
  private readonly usoCategorias = computed(() => {
    const limite = new Date(Date.parse(this.relogio.hoje()) - 90 * 86_400_000).toISOString().slice(0, 10);
    const uso = new Map<string, number>();
    for (const l of this.dados.lancamentos()) {
      if (l.categoriaId && l.data >= limite) uso.set(l.categoriaId, (uso.get(l.categoriaId) ?? 0) + 1);
    }
    return uso;
  });
  protected readonly todasCategorias = signal(false);
  private static readonly VISIVEIS = 8;
  /** Categorias em botões: as mais usadas primeiro; a escolhida sempre aparece. */
  protected readonly categoriasVisiveis = computed(() => {
    const uso = this.usoCategorias();
    const lista = [...this.categoriasDoTipo()].sort((a, b) => (uso.get(b.id) ?? 0) - (uso.get(a.id) ?? 0) || a.ordem - b.ordem);
    if (this.todasCategorias() || lista.length <= Lancar.VISIVEIS + 1) return lista;
    const visiveis = lista.slice(0, Lancar.VISIVEIS);
    const escolhida = lista.find((c) => c.id === this.modelo().categoriaId);
    if (escolhida && !visiveis.includes(escolhida)) visiveis.push(escolhida);
    return visiveis;
  });
  protected readonly temMaisCategorias = computed(() => !this.todasCategorias() && this.categoriasDoTipo().length > this.categoriasVisiveis().length);
  protected readonly maisOpcoes = signal(false);
  /** Hoje / Ontem / outra data. */
  protected readonly datas = computed(() => {
    const hoje = this.relogio.hoje();
    const ontem = new Date(Date.parse(hoje) - 86_400_000).toISOString().slice(0, 10);
    const atual = this.modelo().data;
    return { hoje, ontem, outra: atual !== hoje && atual !== ontem };
  });
  protected readonly escolhendoData = signal(false);
  protected readonly metas = this.dados.metas;
  protected readonly cartaoSelecionado = computed<Cartao | undefined>(() => {
    const c = this.dados.contas().find((x) => x.id === this.modelo().contaId);
    return c?.tipo === 'cartao' ? c : undefined;
  });

  /**
   * Fatura sugerida pela data da compra (a próxima em aberto se a da data
   * estiver paga). O usuário pode trocar; a sugestão volta se mudar a
   * conta ou a data. Ao editar, começa com a fatura gravada.
   */
  private readonly baseFatura = computed(() => ({
    cartao: this.cartaoSelecionado(),
    data: this.modelo().data,
    pagamentos: this.dados.pagamentosFatura(),
  }));
  protected readonly fatura = linkedSignal<{ cartao?: Cartao; data: string; pagamentos: readonly PagamentoFatura[] }, MesISO | ''>({
    source: this.baseFatura,
    computation: (b, anterior) => {
      if (!b.cartao || !dataValida(b.data)) return '';
      const o = untracked(this.original);
      if (!anterior && o?.fatura && o.contaId === b.cartao.id && o.data === b.data) return o.fatura;
      const mesmaEscolha = anterior && anterior.source.cartao?.id === b.cartao.id && anterior.source.data === b.data;
      if (mesmaEscolha && anterior.value) return anterior.value; // só mudaram os pagamentos
      return faturaSugerida(b.cartao, b.data, b.pagamentos);
    },
  });

  /** Faturas em aberto a partir da anterior à sugerida (6 opções). */
  protected readonly opcoesFatura = computed(() => {
    const cartao = this.cartaoSelecionado();
    const data = this.modelo().data;
    if (!cartao || !dataValida(data)) return [];
    const pagamentos = this.dados.pagamentosFatura();
    const sugerida = faturaSugerida(cartao, data, pagamentos);
    const lista: string[] = [];
    for (let m = somarMeses(sugerida, -1), n = 0; lista.length < 6 && n < 24; m = somarMeses(m, 1), n++) {
      if (!faturaPaga(cartao.id, m, pagamentos)) lista.push(m);
    }
    const atual = this.fatura();
    if (atual && !lista.includes(atual)) lista.push(atual);
    return lista.sort();
  });
  protected readonly faturaEscolhidaPaga = computed(() => {
    const c = this.cartaoSelecionado();
    const f = this.fatura();
    return !!c && !!f && faturaPaga(c.id, f, this.dados.pagamentosFatura());
  });
  protected readonly valorParcela = computed(() => {
    const v = this.modelo();
    if (!(v.valor > 0 && v.parcelas > 1)) return null;
    return v.valorDaParcela ? v.valor : Math.trunc(v.valor / v.parcelas);
  });
  protected readonly opcoesParcelas = [1, 2, 3, 4, 5, 6, 10, 12];
  protected readonly parcelasOutro = signal(false);
  protected readonly emAndamento = signal(false);
  protected readonly opcaoParcelas = computed(() =>
    this.parcelasOutro() || !this.opcoesParcelas.includes(this.modelo().parcelas) ? 'outro' : this.modelo().parcelas,
  );
  /** Como as parcelas vão cair nas faturas (o que será lançado). */
  protected readonly previaParcelas = computed(() => {
    const v = this.modelo();
    const fatura = this.fatura();
    const n = Math.trunc(v.parcelas);
    const inicial = this.emAndamento() ? Math.trunc(v.parcelaInicial) : 1;
    if (!(v.valor > 0) || !(n > 1) || n > 120 || !fatura || !(inicial >= 1 && inicial <= n)) return null;
    const plano = planoDeParcelas({ valor: v.valor, parcelas: n, valorDaParcela: v.valorDaParcela, parcelaInicial: inicial, primeiraFatura: fatura });
    const cartao = this.cartaoSelecionado();
    return {
      plano,
      lancadas: plano.length,
      totalLancado: plano.reduce((soma, p) => soma + p.valor, 0),
      totalCompra: v.valorDaParcela ? v.valor * n : v.valor,
      primeira: plano[0],
      ultima: plano[plano.length - 1],
      // A fatura em andamento informada na configuração pode já incluir esta parcela.
      avisoFaturaInicial: inicial > 1 && !!cartao && cartao.faturaInicial > 0 && cartao.faturaInicialMes === fatura,
    };
  });
  protected readonly mostrarParcelas = computed(() => {
    const v = this.modelo();
    return !!this.cartaoSelecionado() && v.tipo === 'saida' && !this.editando() && !v.estorno && !v.repetir;
  });
  protected readonly mostrarRepetir = computed(() => !this.editando() && this.modelo().parcelas <= 1);

  /** A categoria foi escolhida pelo usuário (então não troca sozinha). */
  private categoriaManual = false;
  /** Categoria sugerida pela descrição (regras e histórico). */
  protected readonly sugestao = computed(() => {
    const v = this.modelo();
    if (v.tipo !== 'entrada' && v.tipo !== 'saida') return null;
    return sugerirCategoria(v.descricao, v.tipo, this.dados.regras(), this.dados.lancamentos());
  });
  private readonly todasDescricoes = computed(() => descricoesFrequentes(this.dados.lancamentos()));
  /** Descrições já usadas que combinam com o que foi digitado. */
  protected readonly descricoesSugeridas = computed(() => {
    const t = normalizar(this.modelo().descricao);
    if (t.length < 2) return [];
    return this.todasDescricoes().filter((d) => normalizar(d).includes(t) && normalizar(d) !== t).slice(0, 6);
  });

  /** Ao digitar a descrição: aplica a categoria sugerida, se o usuário não escolheu outra. */
  /** Usa o texto do próprio campo (não depende da ordem dos eventos do formulário). */
  protected aoMudarDescricao(texto: string): void {
    this.aplicarSugestaoSeLivre(texto);
  }

  private aplicarSugestaoSeLivre(texto: string): void {
    if (this.categoriaManual) return;
    const tipo = this.modelo().tipo;
    if (tipo !== 'entrada' && tipo !== 'saida') return;
    const s = sugerirCategoria(texto, tipo, this.dados.regras(), this.dados.lancamentos());
    if (s && this.categoriasDoTipo().some((c) => c.id === s.categoriaId)) {
      this.modelo.update((m) => ({ ...m, categoriaId: s.categoriaId }));
    }
  }

  protected escolherDescricao(texto: string): void {
    this.modelo.update((m) => ({ ...m, descricao: texto }));
    this.aplicarSugestaoSeLivre(texto);
  }

  protected aoEscolherCategoria(): void {
    this.categoriaManual = true;
  }

  protected escolherCategoria(id: string | null): void {
    if (!id) return;
    this.categoriaManual = true;
    this.modelo.update((m) => ({ ...m, categoriaId: id }));
  }

  protected escolherConta(id: string | null): void {
    if (id) this.modelo.update((m) => ({ ...m, contaId: id }));
  }

  protected escolherDestino(id: string | null): void {
    if (id) this.modelo.update((m) => ({ ...m, contaDestinoId: id }));
  }

  protected escolherDestinoAporte(d: DestinoAporte | null): void {
    if (d) this.modelo.update((m) => ({ ...m, destinoAporte: d }));
  }

  protected escolherData(opcao: 'hoje' | 'ontem' | 'outra'): void {
    if (opcao === 'outra') {
      this.escolhendoData.set(true);
      return;
    }
    this.escolhendoData.set(false);
    const d = this.datas();
    this.modelo.update((m) => ({ ...m, data: opcao === 'hoje' ? d.hoje : d.ontem }));
  }

  protected readonly nomeSugestao = computed(() => {
    const s = this.sugestao();
    if (!s || s.categoriaId === this.modelo().categoriaId) return null;
    return this.dados.nomes().get(s.categoriaId) ?? null;
  });

  protected aplicarSugestao(): void {
    const s = this.sugestao();
    if (s) this.modelo.update((m) => ({ ...m, categoriaId: s.categoriaId }));
  }

  private modeloNovo(tipo: TipoLancamento, base?: ModeloLancamento): ModeloLancamento {
    const u = lerLocal<Ultimos>(this.chaveUltimo(tipo)) ?? {};
    const contas = this.dados.contasAtivas().filter((c) => tipo === 'saida' || c.tipo === 'conta');
    const cats = this.dados.categoriasAtivas().filter((c) => c.tipo === tipo);
    return {
      tipo,
      valor: base?.valor ?? 0,
      estorno: false,
      data: base?.data ?? this.relogio.hoje(),
      contaId: contas.some((c) => c.id === this.conta())
        ? this.conta()!
        : contas.some((c) => c.id === u.contaId)
          ? u.contaId!
          : ((contas.find((c) => c.tipo === 'conta') ?? contas[0])?.id ?? ''),
      parcelas: 1,
      valorDaParcela: false,
      parcelaInicial: 1,
      contaDestinoId: '',
      categoriaId: cats.some((c) => c.id === u.categoriaId) ? u.categoriaId! : '',
      destinoAporte: '',
      metaId: '',
      descricao: base?.descricao ?? '',
      repetir: false,
      repetirMeses: 2,
      semFim: false,
    };
  }

  private modeloDe(l: Lancamento): ModeloLancamento {
    return {
      tipo: l.tipo,
      valor: Math.abs(l.valor),
      estorno: l.valor < 0,
      data: this.duplicar() ? this.relogio.hoje() : l.data,
      contaId: l.contaId,
      parcelas: 1,
      valorDaParcela: false,
      parcelaInicial: 1,
      contaDestinoId: l.contaDestinoId ?? '',
      categoriaId: l.categoriaId ?? '',
      destinoAporte: l.destinoAporte ?? '',
      metaId: l.metaId ?? '',
      descricao: l.descricao ?? '',
      repetir: false,
      repetirMeses: 2,
      semFim: false,
    };
  }

  /** Ao trocar o tipo: lembra a última conta e categoria usadas nesse tipo. */
  protected mudarTipo(e: MatButtonToggleChange): void {
    const tipo = e.value as TipoLancamento;
    this.modelo.update((m) => (this.editando() ? { ...m, tipo } : this.modeloNovo(tipo, m)));
  }

  protected escolherParcelas(v: number | 'outro' | null | undefined): void {
    if (v == null) return;
    if (v === 'outro') {
      this.parcelasOutro.set(true);
      this.modelo.update((m) => ({ ...m, parcelas: m.parcelas > 1 ? m.parcelas : 7 }));
      return;
    }
    this.parcelasOutro.set(false);
    this.modelo.update((m) => ({ ...m, parcelas: v, parcelaInicial: Math.min(m.parcelaInicial, v) }));
    if (v === 1) this.emAndamento.set(false);
  }

  protected escolherFatura(f: MesISO): void {
    this.fatura.set(f);
  }

  private montarNovo(): NovoLancamento {
    const v = this.modelo();
    const ehCartao = !!this.cartaoSelecionado();
    return {
      tipo: v.tipo,
      data: v.data,
      valor: v.valor,
      contaId: v.contaId,
      contaDestinoId: v.contaDestinoId || null,
      categoriaId: v.categoriaId || null,
      destinoAporte: v.destinoAporte || null,
      metaId: v.metaId || null,
      descricao: v.descricao,
      estorno: ehCartao && v.tipo === 'saida' && v.estorno,
      fatura: ehCartao ? this.fatura() || null : null,
      parcelas: this.mostrarParcelas() ? Math.trunc(v.parcelas || 1) : 1,
      valorDaParcela: this.mostrarParcelas() && v.parcelas > 1 && v.valorDaParcela,
      parcelaInicial: this.mostrarParcelas() && v.parcelas > 1 && this.emAndamento() ? Math.trunc(v.parcelaInicial || 1) : 1,
      repetirMeses: v.repetir && !this.editando() ? Math.trunc(v.repetirMeses || 1) : 1,
    };
  }

  protected salvar(): void {
    void submit(this.f, async () => this.gravar());
    if (this.f().invalid()) this.erros.set([]);
  }

  private gravar(): void {
    if (this.travado()) return;
    const novo = this.montarNovo();
    const erros = validarNovoLancamento(novo, this.dados.contas());
    if (this.faturaEscolhidaPaga()) erros.push('A fatura escolhida já está paga. Escolha outra ou desfaça o pagamento.');
    this.erros.set(erros);
    if (erros.length) return;

    try {
      const pagamentos = this.dados.pagamentosFatura();
      const itens = montarLancamentos(novo, this.dados.contas(), () => this.dados.novoId('lancamentos'), (cartao, data) =>
        faturaSugerida(cartao, data, pagamentos),
      );
      const v = this.modelo();
      if (!this.editando() && v.repetir && v.semFim && novo.tipo !== 'transferencia') {
        this.criarRecorrencia(novo);
        return;
      }
      const id = this.id();
      if (id) {
        // Só este lançamento: mantém grupo e parcela originais.
        const { grupoId: _g, parcela: _p, totalParcelas: _t, ...campos } = itens[0];
        const antes = this.original();
        this.dados.atualizar('lancamentos', id, campos);
        if (!antes || !campos.categoriaId || antes.categoriaId === campos.categoriaId || !this.oferecerParecidos({ ...antes, ...campos }, campos.categoriaId)) {
          this.snack.open('Lançamento alterado.', undefined, { duration: 2500 });
        }
        void this.router.navigateByUrl(this.voltarPara());
        return;
      }
      const { noAparelho } = this.dados.loteSalvoNoAparelho(
        itens.map((dados) => ({ tipo: 'criar' as const, colecao: 'lancamentos' as const, dados: { ...dados } })),
      );
      gravarLocal(this.chaveUltimo(novo.tipo), { contaId: novo.contaId, categoriaId: novo.categoriaId ?? undefined });
      const msg = itens.length > 1 ? `${itens.length} lançamentos criados.` : 'Lançado.';
      // Só confirma depois de salvo no aparelho (milissegundos; não espera a internet).
      void noAparelho.then(() =>
        this.snack.open(msg, 'Ver extrato', { duration: 3000 }).onAction().subscribe(() => void this.router.navigateByUrl('/extrato')),
      );
      // Pronto para o próximo: mantém tipo, conta, categoria e data.
      this.modelo.update((m) => ({ ...m, valor: 0, descricao: '', estorno: false, parcelas: 1, valorDaParcela: false, parcelaInicial: 1, repetir: false, semFim: false }));
      this.parcelasOutro.set(false);
      this.emAndamento.set(false);
      this.categoriaManual = false;
      this.f().reset();
    } catch (e) {
      this.erros.set([(e as Error).message]);
    }
  }

  /** Compra de fatura paga: a categoria não muda nenhum total, então pode. */
  protected mudarSoCategoria(categoriaId: string): void {
    const o = this.original();
    if (!o || !categoriaId || o.categoriaId === categoriaId) return;
    this.dados.atualizar('lancamentos', o.id, { categoriaId });
    if (!this.oferecerParecidos(o, categoriaId)) this.snack.open('Categoria alterada.', undefined, { duration: 2500 });
  }

  /** Categoria corrigida: oferece corrigir os parecidos e lembrar a escolha (cria uma regra). */
  private oferecerParecidos(l: Lancamento, categoriaId: string): boolean {
    if (l.tipo !== 'saida' && l.tipo !== 'entrada') return false;
    const parecidos = parecidosComOutraCategoria(l, categoriaId, this.dados.lancamentos());
    if (!parecidos.length) return false;
    const regra = regraParaLembrar(l.descricao ?? '', l.tipo, categoriaId, this.dados.regras());
    this.snack
      .open(`Categoria alterada. Há mais ${parecidos.length} com a mesma descrição.`, 'Mudar todos e lembrar', { duration: 10000 })
      .onAction()
      .subscribe(() => {
        const ops: OperacaoLote[] = parecidos.map((x) => ({ tipo: 'atualizar', colecao: 'lancamentos', id: x.id, dados: { categoriaId } }));
        if (regra) ops.push(regra.id ? { tipo: 'atualizar', colecao: 'regras', id: regra.id, dados: { categoriaId } } : { tipo: 'criar', colecao: 'regras', dados: { ...regra.dados } });
        this.dados.lote(ops);
        this.snack.open(`${parecidos.length} lançamento(s) alterado(s). O app vai lembrar.`, undefined, { duration: 3000 });
      });
    return true;
  }

  /** "Repetir sem data para acabar": cria a conta fixa; o lançamento do mês é gerado na hora. */
  private criarRecorrencia(novo: NovoLancamento): void {
    const dados: Record<string, unknown> = {
      descricao: (novo.descricao ?? '').trim() || (this.dados.nomes().get(novo.categoriaId ?? '') ?? 'Conta fixa'),
      tipo: novo.tipo,
      valor: novo.valor,
      contaId: novo.contaId,
      categoriaId: novo.tipo === 'aporte' ? null : (novo.categoriaId ?? null),
      destinoAporte: novo.tipo === 'aporte' ? (novo.destinoAporte ?? null) : null,
      metaId: novo.tipo === 'aporte' && novo.destinoAporte === 'meta' ? (novo.metaId ?? null) : null,
      dia: Number(novo.data.slice(8, 10)),
      inicio: mesDaData(novo.data),
      fim: null,
      ultimoMesGerado: null,
      ativa: true,
    };
    const { noAparelho } = this.dados.loteSalvoNoAparelho([{ tipo: 'criar', colecao: 'recorrencias', dados }]);
    gravarLocal(this.chaveUltimo(novo.tipo), { contaId: novo.contaId, categoriaId: novo.categoriaId ?? undefined });
    void noAparelho.then(() =>
      this.snack
        .open('Recorrente criada: repete todo mês.', 'Ver recorrentes', { duration: 4000 })
        .onAction()
        .subscribe(() => void this.router.navigateByUrl('/recorrencias')),
    );
    this.modelo.update((m) => ({ ...m, valor: 0, descricao: '', repetir: false, semFim: false }));
    this.categoriaManual = false;
    this.f().reset();
  }
}
