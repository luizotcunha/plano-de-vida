import { Component, computed, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { form, FormField, max, maxLength, min, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleChange, MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { gravarLocal, lerLocal } from '../../core/armazenamento-local';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import {
  Cartao,
  compraTravada,
  dataValida,
  DestinoAporte,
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
  contaDestinoId: string;
  categoriaId: string;
  destinoAporte: DestinoAporte | '';
  metaId: string;
  descricao: string;
  repetir: boolean;
  repetirMeses: number;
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
    CampoDinheiro,
    MesPipe,
    DinheiroPipe,
  ],
  templateUrl: './lancar.html',
  styleUrl: './lancar.scss',
})
export class Lancar {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  /** Rota /lancar/:id (editar) e ?duplicar=id. */
  readonly id = input<string>();
  readonly duplicar = input<string>();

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
    return !!o && compraTravada(o, this.dados.pagamentosFatura());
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
        return { ...atual, contaId: atual.contaId || novo.contaId, categoriaId: atual.categoriaId || novo.categoriaId };
      }),
  });

  protected readonly f = form(this.modelo, (s) => {
    numeroValido(s.valor);
    min(s.valor, 1, { message: 'Informe um valor maior que zero.' });
    required(s.data, { message: 'Informe a data.' });
    min(s.parcelas, 1);
    max(s.parcelas, 120);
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
    return v.valor > 0 && v.parcelas > 1 ? Math.trunc(v.valor / v.parcelas) : null;
  });
  protected readonly mostrarParcelas = computed(() => {
    const v = this.modelo();
    return !!this.cartaoSelecionado() && v.tipo === 'saida' && !this.editando() && !v.estorno && !v.repetir;
  });
  protected readonly mostrarRepetir = computed(() => !this.editando() && this.modelo().parcelas <= 1);

  private modeloNovo(tipo: TipoLancamento, base?: ModeloLancamento): ModeloLancamento {
    const u = lerLocal<Ultimos>(`ultimo:${tipo}`) ?? {};
    const contas = this.dados.contasAtivas().filter((c) => tipo === 'saida' || c.tipo === 'conta');
    const cats = this.dados.categoriasAtivas().filter((c) => c.tipo === tipo);
    return {
      tipo,
      valor: base?.valor ?? 0,
      estorno: false,
      data: base?.data ?? this.relogio.hoje(),
      contaId: contas.some((c) => c.id === u.contaId) ? u.contaId! : ((contas.find((c) => c.tipo === 'conta') ?? contas[0])?.id ?? ''),
      parcelas: 1,
      contaDestinoId: '',
      categoriaId: cats.some((c) => c.id === u.categoriaId) ? u.categoriaId! : '',
      destinoAporte: '',
      metaId: '',
      descricao: base?.descricao ?? '',
      repetir: false,
      repetirMeses: 2,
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
      contaDestinoId: l.contaDestinoId ?? '',
      categoriaId: l.categoriaId ?? '',
      destinoAporte: l.destinoAporte ?? '',
      metaId: l.metaId ?? '',
      descricao: l.descricao ?? '',
      repetir: false,
      repetirMeses: 2,
    };
  }

  /** Ao trocar o tipo: lembra a última conta e categoria usadas nesse tipo. */
  protected mudarTipo(e: MatButtonToggleChange): void {
    const tipo = e.value as TipoLancamento;
    this.modelo.update((m) => (this.editando() ? { ...m, tipo } : this.modeloNovo(tipo, m)));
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
      const id = this.id();
      if (id) {
        // Só este lançamento: mantém grupo e parcela originais.
        const { grupoId: _g, parcela: _p, totalParcelas: _t, ...campos } = itens[0];
        this.dados.atualizar('lancamentos', id, campos);
        this.snack.open('Lançamento alterado.', undefined, { duration: 2500 });
        void this.router.navigateByUrl('/extrato');
        return;
      }
      const { noAparelho } = this.dados.loteSalvoNoAparelho(
        itens.map((dados) => ({ tipo: 'criar' as const, colecao: 'lancamentos' as const, dados: { ...dados } })),
      );
      gravarLocal(`ultimo:${novo.tipo}`, { contaId: novo.contaId, categoriaId: novo.categoriaId ?? undefined });
      const msg = itens.length > 1 ? `${itens.length} lançamentos criados.` : 'Lançado.';
      // Só confirma depois de salvo no aparelho (milissegundos; não espera a internet).
      void noAparelho.then(() =>
        this.snack.open(msg, 'Ver extrato', { duration: 3000 }).onAction().subscribe(() => void this.router.navigateByUrl('/extrato')),
      );
      // Pronto para o próximo: mantém tipo, conta, categoria e data.
      this.modelo.update((m) => ({ ...m, valor: 0, descricao: '', estorno: false, parcelas: 1, repetir: false }));
      this.f().reset();
    } catch (e) {
      this.erros.set([(e as Error).message]);
    }
  }
}
