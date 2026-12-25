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
import { ContaCorrente, lancamentoDeAjuste, mesDaData, previstoRealizado, resumoDoMes, somarMeses } from '../../dominio';
import { IconeCategoria } from '../../ui/categoria-visual';
import { DataPipe, MesPipe } from '../../ui/formatos';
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

@Component({
  selector: 'app-painel',
  imports: [RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule, DataPipe, MesPipe, SeletorMes, Valor, IconeCategoria],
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
      { feito: !!this.visao.orcamento(Number(this.hoje.slice(0, 4))), texto: 'Definir o orçamento do ano', rota: '/orcamento' },
      { feito: !!this.perfil()?.ultimaCopia, texto: 'Baixar a primeira cópia dos dados', rota: '/ajustes' },
    ];
    return passos.every((p) => p.feito) || this.dados.lancamentos().length > 20 ? null : passos;
  });

  protected readonly resumo = computed(() =>
    resumoDoMes(this.mes(), this.dados.contas(), this.dados.lancamentos(), this.dados.pagamentosFatura()),
  );

  /** Categorias de saída do mês: com orçamento mostra barra; senão, só o gasto. */
  protected readonly categorias = computed(() => {
    const linhas = previstoRealizado(
      this.mes(),
      this.dados.categorias(),
      this.visao.orcamento(Number(this.mes().slice(0, 4))),
      this.dados.contas(),
      this.dados.lancamentos(),
      this.dados.pagamentosFatura(),
    ).filter((l) => l.tipo === 'saida');
    const comOrcamento = linhas.some((l) => l.previsto > 0);
    return {
      comOrcamento,
      linhas: linhas
        .sort((a, b) => b.realizado - a.realizado || b.previsto - a.previsto)
        .slice(0, 6)
        .map((l) => ({
          ...l,
          pct: l.previsto > 0 ? Math.min(100, (l.realizado / l.previsto) * 100) : 0,
          estourou: l.previsto > 0 && l.realizado > l.previsto,
        })),
    };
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
    if (this.mes() === mesDaData(this.hoje)) {
      for (const c of this.categorias().linhas.filter((l) => l.estourou)) {
        lista.push({ id: `orc-${c.categoriaId}-${this.mes()}`, icone: 'error', texto: `${c.nome} passou do orçamento do mês`, acao: { rotulo: 'Ver', rota: '/orcamento' }, adiavel: true });
      }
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
    const apk = this.apkDesatualizado();
    if (apk) lista.push({ id: 'apk', icone: 'update', texto: `Há uma versão nova do app Android (${apk}). Instale o APK novo.` });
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
  private readonly apkDesatualizado = computed(() => {
    const conhecida = this.versaoAndroidConhecida();
    return this.android.nativo && !!conhecida && compararVersao(conhecida, VERSAO_APP) > 0 ? conhecida : null;
  });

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

/** Compara versões "1.2.3": positivo se a > b. */
function compararVersao(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
