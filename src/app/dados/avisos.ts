import { computed, inject, Injectable, signal } from '@angular/core';
import { gravarLocal, lerLocal } from '../core/armazenamento-local';
import { Lembretes } from '../core/lembretes';
import { ativo, Aviso, Cartao, categoriasForaDoNormal, custoDoCredito, diasEntre, mesDaData, mesCompletoDeUso, limiteDisponivel, mesComSemCategoria, montarAvisos, possiveisDuplicados, repetidosEntreContaECartao, somarMeses } from '../dominio';
import { Assinaturas } from './assinaturas';
import { Dados } from './dados';
import { MeusNumeros } from './meus-numeros';
import { Visao } from './visao';

const CHAVE_ADIADOS = 'avisos-adiados';
/** Nos primeiros dias do mês, conta como fechou o anterior. */
const DIAS_RESUMO_DO_MES = 7;
const DIAS_CONFERIR_ENTRADA = 3;

/** Avisos do "Atenção" (Início) e o número deles no menu. */
@Injectable({ providedIn: 'root' })
export class Avisos {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  private readonly assinaturas = inject(Assinaturas);
  private readonly numeros = inject(MeusNumeros);
  private readonly lembretes = inject(Lembretes);
  /** ID do aviso -> dia até quando fica escondido (neste aparelho). */
  private readonly adiados = signal<Record<string, string>>(lerLocal<Record<string, string>>(CHAVE_ADIADOS) ?? {});

  readonly lista = computed<Aviso[]>(() => {
    if (!this.dados.carregado()) return [];
    const hoje = this.visao.hoje();
    const adiados = this.adiados();
    return montarAvisos({
      hoje,
      faturas: this.visao.faturasEmAberto(),
      diferencas: this.visao.diferencasFaturas(),
      limites: (this.dados.cartoes() as Cartao[]).flatMap((cartao) => {
        const l = limiteDisponivel(cartao, this.dados.lancamentos(), this.dados.pagamentosFatura(), hoje);
        return l ? [{ cartao, ...l }] : [];
      }),
      previsao: this.visao.previsao(),
      contasNegativas: this.visao.contasNegativas(),
      metas: this.visao.metas(),
      configurado: this.dados.configuracaoConcluida(),
      diasDesdeCopia: this.visao.diasDesdeCopia(),
      aporteMensal: this.dados.perfil()?.aporteMensal,
      foraDoNormal: categoriasForaDoNormal(this.visao.parametrosCategorias()),
      assinaturas: { quantas: this.assinaturas.lista().length, total: this.assinaturas.total() },
      credito: custoDoCredito({ ...this.visao.parametrosCategorias(), meses: [mesDaData(hoje)] })[0],
      ...this.rotina(hoje),
      semCategoria: mesComSemCategoria(this.dados.lancamentos(), hoje),
      duplicados: [...possiveisDuplicados(this.dados.lancamentos(), hoje), ...repetidosEntreContaECartao(this.dados.lancamentos(), this.dados.contas(), hoje)],
    }).filter((a) => !a.adiarDias || !adiados[a.id] || adiados[a.id] < hoje);
  });
  readonly temGrave = computed(() => this.lista().some((a) => a.nivel === 'grave'));

  /** O que vem do histórico e da rotina de uso. */
  private rotina(hoje: string) {
    const lancamentos = this.dados.lancamentos();
    const desde = new Date(Date.parse(hoje) - DIAS_CONFERIR_ENTRADA * 86_400_000).toISOString().slice(0, 10);
    const manuais = lancamentos.filter((l) => ativo(l) && !l.recorrenciaId && l.tipo !== 'ajuste' && l.data <= hoje);
    const ultimo = manuais.reduce((d, l) => (l.data > d ? l.data : d), '');
    const gasto = this.visao.gastoMedio().valor;
    const mediaFaturas: Record<string, number> = {};
    for (const c of this.dados.cartoes()) {
      const pagas = this.dados.pagamentosFatura().filter((f) => f.cartaoId === c.id && f.valor > 0).sort((a, b) => b.fatura.localeCompare(a.fatura)).slice(0, 3);
      if (pagas.length >= 2) mediaFaturas[c.id] = pagas.reduce((s, f) => s + f.valor, 0) / pagas.length;
    }
    const mes = somarMeses(mesDaData(hoje), -1);
    const inicio = this.dados.perfil()?.inicioUso ?? hoje;
    const antes = somarMeses(mes, -1);
    const r = Number(hoje.slice(8)) <= DIAS_RESUMO_DO_MES && mesCompletoDeUso(mes, hoje, inicio) ? this.visao.previstoNoMes(mes) : null;
    return {
      tipico: this.numeros.tipico(),
      entradasParaConferir: lancamentos.filter((l) => ativo(l) && l.tipo === 'entrada' && !!l.recorrenciaId && l.data <= hoje && l.data >= desde),
      mediaFaturas,
      diasSemLancar: ultimo ? diasEntre(ultimo, hoje) : null,
      mesesDeReserva: this.dados.configuracaoConcluida() && gasto > 0 ? this.visao.reserva() / gasto : null,
      fechouMes: r && (r.entradas || r.saidas) ? { mes, entradas: r.entradas, saidas: r.saidas, saidasAntes: mesCompletoDeUso(antes, hoje, inicio) ? this.visao.previstoNoMes(antes).saidas : null } : null,
      notificacoesDesligadas: this.lembretes.disponivel && !this.lembretes.preferencias().ativo,
    };
  }

  /** Esconde o aviso pelos dias dele, só neste aparelho. */
  adiar(a: Aviso): void {
    if (!a.adiarDias) return;
    const hoje = this.visao.hoje();
    const ate = new Date(Date.parse(hoje) + a.adiarDias * 86_400_000).toISOString().slice(0, 10);
    this.adiados.update((m) => {
      // Aproveita para limpar os que já venceram.
      const novo = { ...Object.fromEntries(Object.entries(m).filter(([, dia]) => dia >= hoje)), [a.id]: ate };
      gravarLocal(CHAVE_ADIADOS, novo);
      return novo;
    });
  }
}
