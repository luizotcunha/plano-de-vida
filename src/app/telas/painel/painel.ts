import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Android } from '../../core/android';
import { gravarLocal, lerLocal } from '../../core/armazenamento-local';
import { Exportacao } from '../../core/exportacao';
import { Dados } from '../../dados/dados';
import { Visao } from '../../dados/visao';
import { compararVersao, ContaCorrente, lancamentoDeAjuste, mesDaData, realizadoPorCategoria, somarMeses } from '../../dominio';
import { IconeCategoria } from '../../ui/categoria-visual';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';
import { SeletorMes } from '../../ui/seletor-mes';
import { Valor } from '../../ui/valor';
import { VERSAO_APP } from '../../versao';
import { ConferirSaldo, DadosConferencia } from './conferir-saldo';

interface Aviso {
  id: string;
  icone: string;
  texto: string;
  acao?: { rotulo: string; rota?: string; fazer?: () => void };
  adiavel?: boolean;
  grave?: boolean;
}

const CHAVE_ADIADOS = 'avisos-adiados';
const MAX_COMPROMISSOS = 5;

@Component({
  selector: 'app-painel',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule, DataPipe, DinheiroPipe, MesPipe, SeletorMes, Valor, IconeCategoria],
  templateUrl: './painel.html',
  styleUrl: './painel.scss',
})
export class Painel {
  private readonly dados = inject(Dados);
  protected readonly visao = inject(Visao);
  private readonly exportacao = inject(Exportacao);
  private readonly android = inject(Android);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);

  private readonly hoje = this.visao.hoje();
  protected readonly mes = signal(mesDaData(this.hoje));
  protected readonly perfil = this.dados.perfil;
  protected readonly configurado = this.dados.configuracaoConcluida;
  protected readonly previsao = this.visao.previsao;

  /** Usuário novo: mostra "Comece por aqui". */
  protected readonly primeirosPassos = computed(() => {
    const passos = [
      { feito: this.configurado(), texto: 'Configurar contas, cartões e categorias', rota: '/configuracao' },
      { feito: this.dados.lancamentos().length > 0, texto: 'Fazer o primeiro lançamento', rota: '/lancar' },
      { feito: this.dados.recorrencias().length > 0, texto: 'Cadastrar o que se repete todo mês (salário, aluguel…)', rota: '/recorrencias' },
      { feito: !!this.perfil()?.ultimaCopia, texto: 'Baixar a primeira cópia dos dados', rota: '/ajustes' },
    ];
    return passos.every((p) => p.feito) || this.dados.lancamentos().length > 20 ? null : passos;
  });

  private readonly mesAtual = mesDaData(this.hoje);
  protected readonly situacaoMes = computed(() => (this.mes() < this.mesAtual ? 'passado' : this.mes() > this.mesAtual ? 'futuro' : 'atual'));
  protected readonly resumo = computed(() => this.visao.previstoNoMes(this.mes()));
  /** O que ainda entra ou sai no mês escolhido (até 12 meses à frente). */
  private readonly eventosDoMes = computed(() => this.previsao().eventos.filter((e) => mesDaData(e.data) === this.mes()));
  protected readonly compromissos = computed(() => this.eventosDoMes().slice(0, MAX_COMPROMISSOS));
  protected readonly maisCompromissos = computed(() => Math.max(0, this.eventosDoMes().length - MAX_COMPROMISSOS));
  /** Quanto deve haver nas contas no fim do mês escolhido. */
  protected readonly saldoFim = computed(() => this.previsao().meses.find((m) => m.mes === this.mes())?.saldoFim ?? null);
  protected readonly proximosMeses = computed(() =>
    [1, 2, 3].map((n) => {
      const mes = somarMeses(this.mesAtual, n);
      return { ...this.visao.previstoNoMes(mes), saldoFim: this.previsao().meses.find((m) => m.mes === mes)?.saldoFim ?? 0 };
    }),
  );

  /** Maiores gastos do mês por categoria, com as recorrentes previstas (barra em relação ao maior). */
  protected readonly categorias = computed(() => {
    const linhas = realizadoPorCategoria(
      this.mes(),
      this.dados.categorias(),
      this.dados.contas(),
      this.visao.lancamentosComPrevistas(this.mes()),
      this.dados.pagamentosFatura(),
    )
      .filter((l) => l.tipo === 'saida')
      .slice(0, 6);
    const maior = Math.max(1, ...linhas.map((l) => l.realizado));
    return linhas.map((l) => ({ ...l, pct: Math.max(2, (l.realizado / maior) * 100) }));
  });

  protected readonly faturas = computed(() =>
    this.visao.faturasEmAberto().sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, 3),
  );
  protected readonly metas = computed(() =>
    this.visao.metas().slice(0, 3).map((m) => ({ ...m, pct: m.corrigido > 0 ? Math.min(100, (m.guardado / m.corrigido) * 100) : 0 })),
  );
  protected readonly reservaPct = computed(() => {
    const ideal = this.visao.reservaIdeal();
    return ideal > 0 ? Math.min(100, (this.visao.reserva() / ideal) * 100) : 0;
  });

  private readonly adiados = signal<Record<string, string>>(lerLocal<Record<string, string>>(CHAVE_ADIADOS) ?? {});

  /** Lista "Atenção": só o que pede ação agora. */
  protected readonly avisos = computed<Aviso[]>(() => {
    const lista: Aviso[] = [];
    const hojeMs = Date.parse(this.hoje);
    for (const f of this.visao.faturasEmAberto()) {
      const dias = Math.round((Date.parse(f.vencimento) - hojeMs) / 86_400_000);
      if (dias >= 0 && dias <= 5) {
        lista.push({
          id: `fatura-${f.cartao.id}-${f.fatura}`,
          icone: 'credit_card',
          texto: `Fatura ${f.cartao.nome} vence ${dias === 0 ? 'hoje' : `em ${dias} dia(s)`} (${f.vencimento.split('-').reverse().join('/')})`,
          acao: { rotulo: 'Pagar', rota: '/cartoes' },
        });
      }
    }
    for (const d of this.visao.diferencasFaturas()) {
      lista.push({ id: `dif-${d.cartaoId}-${d.fatura}`, icone: 'warning', texto: `Fatura paga com diferença de compras chegadas depois`, acao: { rotulo: 'Resolver', rota: '/cartoes' }, grave: true });
    }
    const negativo = this.previsao().meses.find((m) => m.saldoFim < 0);
    if (negativo) lista.push({ id: `neg-${negativo.mes}`, icone: 'trending_down', texto: `Saldo previsto fica negativo em ${negativo.mes.split('-').reverse().join('/')}`, acao: { rotulo: 'Ver previsão', rota: '/previsao' }, grave: true });
    const dias = this.visao.diasDesdeCopia();
    if (this.configurado() && (dias === null || dias > 30)) {
      lista.push({
        id: 'copia',
        icone: 'backup',
        texto: dias === null ? 'Você ainda não baixou nenhuma cópia dos dados.' : `Sua última cópia foi há ${dias} dias.`,
        acao: { rotulo: 'Baixar cópia agora', fazer: () => void this.exportacao.baixarCopia() },
        adiavel: true,
      });
    }
    const adiados = this.adiados();
    return lista.filter((a) => !adiados[a.id] || adiados[a.id] < this.hoje);
  });

  /** Esconde o aviso por 7 dias (neste aparelho). */
  protected adiar(a: Aviso): void {
    const ate = new Date(Date.parse(this.hoje) + 7 * 86_400_000).toISOString().slice(0, 10);
    this.adiados.update((m) => {
      const novo = { ...m, [a.id]: ate };
      gravarLocal(CHAVE_ADIADOS, novo);
      return novo;
    });
  }

  private readonly versaoAndroidConhecida = computed(
    () => (this.dados.config().find((d) => d.id === 'app') as { versaoAndroid?: string } | undefined)?.versaoAndroid ?? null,
  );

  protected readonly variacaoPatrimonio = computed(() => {
    const anterior = this.dados.todos('historicoPatrimonio').find((h) => h.id === somarMeses(mesDaData(this.hoje), -1)) as
      | { valor?: number }
      | undefined;
    return anterior?.valor === undefined ? null : this.visao.patrimonioLiquido() - anterior.valor;
  });

  constructor() {
    // APK: registra esta versão como a mais nova conhecida (aviso nos outros aparelhos).
    let registrouVersao = false;
    effect(() => {
      if (registrouVersao || !this.android.nativo || !this.dados.carregado() || this.dados.versaoMaisNova()) return;
      const conhecida = this.versaoAndroidConhecida();
      untracked(() => {
        registrouVersao = true;
        if (!conhecida || compararVersao(VERSAO_APP, conhecida) > 0) void this.dados.definir('config', 'app', { versaoAndroid: VERSAO_APP });
      });
    });
    // Histórico mensal do patrimônio líquido (uma vez por visita, se mudou).
    let gravou = false;
    effect(() => {
      if (gravou || !this.dados.carregado() || !this.configurado() || this.dados.versaoMaisNova()) return;
      const valor = this.visao.patrimonioLiquido();
      untracked(() => {
        const mes = mesDaData(this.hoje);
        const atual = this.dados.todos('historicoPatrimonio').find((h) => h.id === mes) as { valor?: number } | undefined;
        gravou = true;
        if (atual?.valor !== valor) void this.dados.definir('historicoPatrimonio', mes, { mes, valor });
      });
    });
  }

  /** Conferir o saldo com o banco e criar o ajuste da diferença. */
  protected async conferir(conta: ContaCorrente, saldoApp: number): Promise<void> {
    const ref = this.dialog.open<ConferirSaldo, DadosConferencia, number>(ConferirSaldo, {
      data: { nome: conta.nome, saldoApp },
      maxWidth: '480px',
      width: '100%',
    });
    const saldoBanco = await firstValueFrom(ref.afterClosed());
    if (saldoBanco === undefined) return;
    const ajuste = lancamentoDeAjuste(conta.id, saldoApp, saldoBanco, this.hoje);
    if (!ajuste) return;
    const { noAparelho } = this.dados.loteSalvoNoAparelho([{ tipo: 'criar', colecao: 'lancamentos', dados: { ...ajuste } }]);
    await noAparelho;
    this.snack.open(`Saldo de ${conta.nome} ajustado.`, undefined, { duration: 3000 });
  }
}
