import { computed, inject, Injectable, signal } from '@angular/core';
import { gravarLocal, lerLocal } from '../core/armazenamento-local';
import { Aviso, Cartao, categoriasForaDoNormal, custoDoCredito, mesDaData, limiteDisponivel, mesComSemCategoria, montarAvisos, possiveisDuplicados, repetidosEntreContaECartao } from '../dominio';
import { Assinaturas } from './assinaturas';
import { Dados } from './dados';
import { Visao } from './visao';

const CHAVE_ADIADOS = 'avisos-adiados';

/** Avisos do "Atenção" (Início) e o número deles no menu. */
@Injectable({ providedIn: 'root' })
export class Avisos {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  private readonly assinaturas = inject(Assinaturas);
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
      semCategoria: mesComSemCategoria(this.dados.lancamentos(), hoje),
      duplicados: [...possiveisDuplicados(this.dados.lancamentos(), hoje), ...repetidosEntreContaECartao(this.dados.lancamentos(), this.dados.contas(), hoje)],
    }).filter((a) => !a.adiarDias || !adiados[a.id] || adiados[a.id] < hoje);
  });
  readonly temGrave = computed(() => this.lista().some((a) => a.nivel === 'grave'));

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
