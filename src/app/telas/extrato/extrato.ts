import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { firstValueFrom } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { AcaoLancamento, AcoesLancamento, DadosAcoes } from './acoes-lancamento';
import { AjustarOcorrencia, DadosAjuste, ResultadoAjuste } from './ajustar-ocorrencia';
import { IconeCategoria } from '../../ui/categoria-visual';
import { Valor } from '../../ui/valor';
import { form, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Relogio } from '../../core/relogio';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import {
  compraTravada,
  ehPagamentoParcial,
  esteEProximos,
  faturasDoMes,
  filtrarExtrato,
  Lancamento,
  DadosOcorrencia,
  mesDaData,
  parcelasDoMes,
  previstasNoMes,
  TipoLancamento,
  totaisExtrato,
  travados,
} from '../../dominio';
import { Dialogos } from '../../ui/dialogo';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';
import { SeletorMes } from '../../ui/seletor-mes';

interface LinhaExtrato {
  l: Lancamento;
  travado: boolean;
  rotulo: string;
  titulo: string;
  categoria: string | null;
  detalhe: string;
  valor: number;
}

@Component({
  selector: 'app-extrato',
  imports: [
    RouterLink,
    FormField,
    IconeCategoria,
    Valor,
    MatButtonModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    MatTooltipModule,
    SeletorMes,
    MesPipe,
    DataPipe,
    DinheiroPipe,
  ],
  templateUrl: './extrato.html',
  styleUrl: './extrato.scss',
})
export class Extrato {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  private readonly router = inject(Router);
  private readonly dialogos = inject(Dialogos);
  private readonly snack = inject(MatSnackBar);

  private readonly relogio = inject(Relogio);
  /** Mês escolhido; o Início abre com ?mes=AAAA-MM e, nos avisos, &categoria=. */
  protected readonly mes = signal(mesDoEndereco(inject(ActivatedRoute)) ?? mesDaData(this.relogio.hoje()));
  private readonly filtro = signal({ busca: '', contaId: '', categoriaId: inject(ActivatedRoute).snapshot.queryParamMap.get('categoria') ?? '', tipo: '' as TipoLancamento | '' });
  protected readonly filtros = form(this.filtro);

  protected readonly contas = this.dados.contasAtivas;
  protected readonly categorias = this.dados.categoriasAtivas;
  protected readonly nomes = this.dados.nomes;
  protected readonly celular = toSignal(
    inject(BreakpointObserver).observe('(max-width: 839px)').pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  protected readonly lista = computed(() =>
    filtrarExtrato(
      this.dados.lancamentos(),
      { mes: this.mes(), ...this.filtroAtivo() },
      this.dados.nomes(),
    ),
  );
  protected readonly totais = computed(() => totaisExtrato(this.lista()));
  /** Linhas já preparadas para exibir (nada é calculado no template). */
  protected readonly linhas = computed<LinhaExtrato[]>(() => {
    return this.lista().map((l) => this.linha(l));
  });

  /** Faturas do mês. Somem com filtro de categoria ou de outro tipo (a fatura mistura categorias). */
  protected readonly faturas = computed(() => {
    const f = this.filtroAtivo();
    if (f.categoriaId || (f.tipo && f.tipo !== 'saida')) return [];
    const busca = f.busca.trim().toLowerCase();
    return faturasDoMes(this.mes(), this.dados.contas(), this.dados.lancamentos(), this.dados.pagamentosFatura(), this.relogio.hoje())
      .filter((x) => !f.contaId || x.cartao.id === f.contaId)
      .filter((x) => !busca || `fatura ${x.cartao.nome}`.toLowerCase().includes(busca));
  });
  protected readonly totalFaturas = computed(() => this.faturas().reduce((s, f) => s + f.valor, 0));
  /** O que as faturas somam além das compras deste mês, que já estão no total de saídas. */
  protected readonly faturasDeOutrosMeses = computed(() => this.faturas().reduce((s, f) => s + f.deOutrosMeses, 0));

  /** Parcelas do cartão que caem na fatura do mês escolhido, com os mesmos filtros. */
  protected readonly parcelas = computed(() => {
    const doMes = parcelasDoMes(this.mes(), this.dados.contas(), this.dados.lancamentos(), this.dados.pagamentosFatura());
    const nomes = this.dados.nomes();
    const visiveis = new Set(filtrarExtrato(doMes.map((p) => p.l), { mes: '', ...this.filtroAtivo() }, nomes));
    return doMes
      .filter((p) => visiveis.has(p.l))
      .map((p) => ({ ...p, linha: this.linha(p.l), conta: nomes.get(p.l.contaId) ?? '' }));
  });
  protected readonly totalParcelas = computed(() => this.parcelas().reduce((s, p) => s + p.l.valor, 0));
  /** Parcelas de compras de outros meses: as deste mês já estão no total de saídas. */
  protected readonly parcelasDeOutrosMeses = computed(() =>
    this.parcelas().filter((p) => mesDaData(p.l.data) !== this.mes()).reduce((s, p) => s + p.l.valor, 0),
  );

  /** Lançamentos agrupados por dia, com o saldo do dia. */
  protected readonly dias = computed(() => {
    const hoje = this.relogio.hoje();
    const ontem = new Date(Date.parse(hoje) - 86_400_000).toISOString().slice(0, 10);
    const grupos: { data: string; rotulo: string; total: number; itens: LinhaExtrato[] }[] = [];
    for (const x of this.linhas()) {
      let g = grupos[grupos.length - 1];
      if (!g || g.data !== x.l.data) {
        g = { data: x.l.data, rotulo: rotuloDia(x.l.data, hoje, ontem), total: 0, itens: [] };
        grupos.push(g);
      }
      g.itens.push(x);
      if (x.l.tipo !== 'transferencia') g.total += x.valor;
    }
    return grupos;
  });
  protected readonly mostrarBusca = signal(false);
  protected readonly mostrarFiltros = signal(false);
  protected readonly quantosFiltros = computed(() => {
    const f = this.filtro();
    return [f.contaId, f.categoriaId, f.tipo].filter(Boolean).length;
  });
  private readonly bottomSheet = inject(MatBottomSheet);
  private readonly dialog = inject(MatDialog);
  private readonly mesAtual = mesDaData(this.relogio.hoje());

  /** Recorrentes previstas no mês escolhido (deste mês em diante), com os mesmos filtros. */
  protected readonly previstas = computed(() => {
    if (this.mes() < this.mesAtual) return [];
    const f = this.filtroAtivo();
    const busca = f.busca.trim().toLowerCase();
    const nomes = this.dados.nomes();
    return previstasNoMes({
      recorrencias: this.dados.recorrencias(),
      mes: this.mes(),
      idsExistentes: new Set(this.dados.todos('lancamentos').map((l) => l.id)),
      contas: this.dados.contas(),
      pagamentos: this.dados.pagamentosFatura(),
    })
      .filter((o) => (!f.contaId || o.contaId === f.contaId) && (!f.categoriaId || o.categoriaId === f.categoriaId) && (!f.tipo || o.tipo === f.tipo))
      .filter((o) => !busca || (o.descricao ?? '').toLowerCase().includes(busca))
      .map((o) => ({
        o,
        categoria: o.categoriaId ? (nomes.get(o.categoriaId) ?? null) : null,
        conta: nomes.get(o.contaId) ?? '',
        valor: o.tipo === 'entrada' ? o.valor : -o.valor,
        mesCompetencia: o.id.slice(-7),
      }));
  });
  protected readonly totaisPrevistos = computed(() => {
    let entradas = 0;
    let saidas = 0;
    for (const p of this.previstas()) {
      if (p.valor > 0) entradas += p.valor;
      else saidas -= p.valor;
    }
    return { entradas, saidas };
  });

  /** Como o mês fecha: lançado + recorrentes previstas + faturas do mês. Sempre do mês todo, sem filtros. */
  protected readonly totalPrevisto = computed(() => this.visao.previstoNoMes(this.mes()));
  protected readonly mesPassado = computed(() => this.mes() < this.mesAtual);

  /** Ajusta só este mês (ou pula) uma recorrente prevista. */
  protected ajustar(o: DadosOcorrencia, mes: string): void {
    this.dialog
      .open<AjustarOcorrencia, DadosAjuste, ResultadoAjuste>(AjustarOcorrencia, { data: { ocorrencia: o, mes }, width: '440px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((r) => {
        if (r === 'ajustado') this.snack.open('Ajustado só neste mês.', undefined, { duration: 3000 });
        if (r === 'pulado')
          this.snack
            .open('Não vai lançar neste mês.', 'Desfazer', { duration: 5000 })
            .onAction()
            .subscribe(() => this.dados.apagarDeVez('lancamentos', o.id));
      });
  }

  /** Abre os detalhes e as ações do lançamento. */
  protected async abrir(x: LinhaExtrato): Promise<void> {
    const ref = this.bottomSheet.open<AcoesLancamento, DadosAcoes, AcaoLancamento>(AcoesLancamento, {
      data: { l: x.l, titulo: x.titulo, detalhe: x.detalhe, categoria: x.categoria, valor: x.valor, travado: x.travado },
    });
    const acao = await firstValueFrom(ref.afterDismissed());
    if (acao === 'editar') this.editar(x.l);
    else if (acao === 'duplicar') this.duplicar(x.l);
    else if (acao === 'excluir') await this.excluir(x.l);
  }
  private readonly filtroAtivo = computed(() => {
    const f = this.filtro();
    return { busca: f.busca, contaId: f.contaId || null, categoriaId: f.categoriaId || null, tipo: f.tipo || null };
  });
  protected readonly temFiltro = computed(() => Object.values(this.filtro()).some((v) => v !== ''));

  private travado(l: Lancamento): boolean {
    return compraTravada(l, this.dados.pagamentosFatura());
  }

  private linha(l: Lancamento): LinhaExtrato {
    const nomes = this.dados.nomes();
    const categoria = l.categoriaId ? (nomes.get(l.categoriaId) ?? null) : null;
    return {
      l,
      travado: this.travado(l),
      rotulo: this.rotuloTipo(l),
      titulo: l.descricao || categoria || this.rotuloTipo(l),
      categoria,
      detalhe: this.detalhe(l),
      valor: l.tipo === 'entrada' || l.tipo === 'ajuste' ? l.valor : -l.valor,
    };
  }

  private rotuloTipo(l: Lancamento): string {
    switch (l.tipo) {
      case 'entrada':
        return 'Entrada';
      case 'saida':
        return l.valor < 0 ? 'Estorno' : 'Saída';
      case 'aporte':
        return 'Aporte';
      case 'transferencia':
        return ehPagamentoParcial(l) ? 'Pagamento de fatura' : 'Transferência';
      case 'ajuste':
        return 'Ajuste de saldo';
    }
  }

  private detalhe(l: Lancamento): string {
    const n = this.nomes();
    if (l.tipo === 'transferencia') return `${n.get(l.contaId) ?? '?'} → ${n.get(l.contaDestinoId ?? '') ?? '?'}`;
    if (l.tipo === 'ajuste') return `${n.get(l.contaId) ?? '?'} · conferência com o banco`;
    if (l.tipo === 'aporte') {
      const destino = l.destinoAporte === 'meta' ? `Meta: ${n.get(l.metaId ?? '') ?? '?'}` : l.destinoAporte === 'reserva' ? 'Reserva' : 'Longo prazo';
      return `${n.get(l.contaId) ?? '?'} · ${destino}`;
    }
    return `${n.get(l.categoriaId ?? '') ?? 'Sem categoria'} · ${n.get(l.contaId) ?? '?'}`;
  }

  protected limparFiltros(): void {
    this.filtro.set({ busca: '', contaId: '', categoriaId: '', tipo: '' });
  }

  protected editar(l: Lancamento): void {
    void this.router.navigate(['/lancar', l.id]);
  }

  protected duplicar(l: Lancamento): void {
    void this.router.navigate(['/lancar'], { queryParams: { duplicar: l.id } });
  }

  protected async excluir(l: Lancamento): Promise<void> {
    if (this.travado(l)) {
      this.snack.open('Compra de fatura paga: desfaça o pagamento antes de excluir.', 'OK', { duration: 5000 });
      return;
    }
    let alvo: Lancamento[] = [l];
    if (l.grupoId) {
      const proximos = esteEProximos(l, this.dados.lancamentos());
      const escolha = await this.dialogos.escolher(
        'Excluir lançamento',
        `Este lançamento faz parte de um grupo (${l.totalParcelas ? 'parcelas' : 'repetição'}).`,
        [
          { valor: 'este', rotulo: 'Só este' },
          { valor: 'proximos', rotulo: `Este e os próximos (${proximos.length})`, perigo: true },
        ],
      );
      if (!escolha) return;
      if (escolha === 'proximos') alvo = proximos;
    } else if (!(await this.dialogos.confirmar('Excluir lançamento', 'O lançamento vai para a lixeira por 30 dias.', 'Excluir', true))) {
      return;
    }
    const bloqueados = travados(alvo, this.dados.pagamentosFatura());
    if (bloqueados.length) {
      alvo = alvo.filter((x) => !bloqueados.includes(x));
      this.snack.open(`${bloqueados.length} parcela(s) de fatura paga não foram excluídas.`, 'OK', { duration: 5000 });
    }
    const ids = alvo.map((x) => x.id);
    this.dados.lote(ids.map((id) => ({ tipo: 'excluir' as const, colecao: 'lancamentos' as const, id })));
    this.snack
      .open(ids.length > 1 ? `${ids.length} lançamentos na lixeira.` : 'Lançamento na lixeira.', 'Desfazer', { duration: 5000 })
      .onAction()
      .subscribe(() => this.dados.lote(ids.map((id) => ({ tipo: 'restaurar' as const, colecao: 'lancamentos' as const, id }))));
  }
}

function mesDoEndereco(rota: ActivatedRoute): string | null {
  const mes = rota.snapshot.queryParamMap.get('mes') ?? '';
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : null;
}

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function rotuloDia(data: string, hoje: string, ontem: string): string {
  if (data === hoje) return 'Hoje';
  if (data === ontem) return 'Ontem';
  const d = new Date(`${data}T12:00:00`);
  return `${DIAS_SEMANA[d.getDay()]}, ${d.getDate()} de ${MESES_CURTOS[d.getMonth()]}`;
}

