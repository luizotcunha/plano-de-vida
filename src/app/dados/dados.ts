import { Diretorio } from '../core/diretorio';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, Observable } from 'rxjs';
import {
  deleteDoc,
  doc,
  DocumentReference,
  getDocFromCache,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Andamento } from '../core/atividade';
import { Autenticacao } from '../core/autenticacao';
import { ContaAtiva } from '../core/conta-ativa';
import { FIREBASE } from '../core/firebase';
import { ContadorLeituras } from '../core/leituras';
import { Relogio } from '../core/relogio';
import { Sincronizacao } from '../core/sincronizacao';
import {
  Categoria,
  Conta,
  vencidoNaLixeira,
  ItemPatrimonio,
  Lancamento,
  Meta,
  PagamentoFatura,
  Perfil,
  Recorrencia,
  RegraCategoria,
  ocorrenciasAGerar,
  CATEGORIAS_NOVAS,
  normalizar,
} from '../dominio';
import { ColecaoSincronizada, DocumentoComId } from './colecao-sincronizada';
import { COLECOES, MAXIMO_POR_LOTE, NomeColecao, VERSAO_DADOS, ROTULOS_COLECOES } from './colecoes';

type ItemPatrimonioDoc = ItemPatrimonio & DocumentoComId;
interface HistoricoPatrimonio extends DocumentoComId {
  mes: string;
  valor: number;
}
interface ConfigDoc extends DocumentoComId {
  [campo: string]: unknown;
}

/** Entre uma leitura completa e outra pelo gesto de puxar. */
const INTERVALO_COMPLETA_MS = 2 * 60_000;

/** Operação para gravação em lote (batch). */
export type OperacaoLote =
  | { tipo: 'criar'; colecao: NomeColecao; id?: string; dados: Record<string, unknown> }
  | { tipo: 'atualizar'; colecao: NomeColecao; id: string; dados: Record<string, unknown> }
  | { tipo: 'excluir'; colecao: NomeColecao; id: string }
  | { tipo: 'restaurar'; colecao: NomeColecao; id: string }
  | { tipo: 'apagarDeVez'; colecao: NomeColecao; id: string }
  /** Grava o documento exatamente como veio (restauração de cópia). */
  | { tipo: 'gravarComoEsta'; colecao: NomeColecao; id: string; dados: Record<string, unknown> };

/**
 * Acesso aos dados do usuário logado (seção 5 e 7).
 * Gravações nunca são esperadas pela tela: a memória é atualizada na hora
 * e a confirmação do servidor é acompanhada à parte.
 */
@Injectable({ providedIn: 'root' })
export class Dados {
  private readonly fb = inject(FIREBASE);
  private readonly auth = inject(Autenticacao);
  private readonly contaAtiva = inject(ContaAtiva);
  private readonly sinc = inject(Sincronizacao);
  private readonly diretorio = inject(Diretorio);
  private readonly leituras = inject(ContadorLeituras);
  private readonly relogio = inject(Relogio);

  private readonly colecoes = signal<Colecoes | null>(null);

  readonly config = computed(() => this.colecoes()?.config.ativos() ?? []);
  readonly perfil = computed(
    () => this.config().find((d) => d.id === 'perfil') as unknown as Perfil | undefined,
  );
  readonly contas = computed(() => this.colecoes()?.contas.ativos() ?? []);
  readonly categorias = computed(() => this.colecoes()?.categorias.ativos() ?? []);
  readonly lancamentos = computed(() => this.colecoes()?.lancamentos.ativos() ?? []);
  readonly pagamentosFatura = computed(() => this.colecoes()?.pagamentosFatura.ativos() ?? []);
  readonly metas = computed(() => this.colecoes()?.metas.ativos() ?? []);
  readonly patrimonio = computed(() => this.colecoes()?.patrimonio.ativos() ?? []);
  readonly regras = computed(() => this.colecoes()?.regras.ativos() ?? []);
  readonly recorrencias = computed(() => this.colecoes()?.recorrencias.ativos() ?? []);
  /** Contas e cartões ativos (não desativados), na ordem de criação. */
  readonly contasAtivas = computed(() =>
    this.contas()
      .filter((c) => c.ativa)
      .sort(
        (a, b) =>
          (a.criadoEm ?? '').localeCompare(b.criadoEm ?? '') ||
          (a.tipo === b.tipo ? 0 : a.tipo === 'conta' ? -1 : 1) ||
          a.nome.localeCompare(b.nome),
      ),
  );
  readonly cartoes = computed(() => this.contasAtivas().filter((c) => c.tipo === 'cartao'));
  readonly categoriasAtivas = computed(() =>
    this.categorias()
      .filter((c) => c.ativa)
      .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome)),
  );
  /** Nomes por ID (contas, categorias e metas), para exibir e buscar. */
  readonly nomes = computed(() => {
    const m = new Map<string, string>();
    for (const col of ['contas', 'categorias', 'metas'] as const) {
      for (const d of this.todos(col)) m.set(d.id, (d as unknown as { nome: string }).nome);
    }
    return m;
  });
  readonly configuracaoConcluida = computed(() => this.perfil()?.configuracao?.concluida ?? false);
  /** Conta sem nenhuma configuração (só vale com tudo carregado do servidor). */
  readonly contaNova = computed(() => this.completo() && !this.perfil() && !this.contas().length);
  private readonly completo$: Observable<boolean>;

  /** Resolve quando todas as coleções terminaram de carregar (cache local). */
  aguardarCarregamento(): Promise<unknown> {
    return firstValueFrom(this.completo$.pipe(filter(Boolean)));
  }

  /** true quando os dados carregaram e o perfil existe (só muda quando o valor muda). */
  readonly perfilPronto = computed(() => this.carregado() && !!this.perfil());
  readonly carregado = computed(() => {
    const c = this.colecoes();
    return !!c && (this.usandoDoAparelho() || this.completo());
  });
  /**
   * Todas as coleções vieram inteiras. O que grava sozinho ou gera cópia
   * depende disto, e não de "carregado": com dados pela metade, poderia
   * recriar por cima o que já existe no servidor.
   */
  readonly completo = computed(() => {
    const c = this.colecoes();
    return !!c && Object.values(c).every((col) => col.carregada());
  });
  /** O usuário preferiu não esperar o servidor (sem internet num aparelho sem carga completa). */
  private readonly usandoDoAparelho = signal(false);
  readonly temNoAparelho = computed(() => Object.values(this.colecoes() ?? {}).some((c) => c.todos().length > 0));
  usarDoAparelho(): void {
    this.usandoDoAparelho.set(true);
  }

  /** O que está sendo baixado inteiro do servidor (primeira vez no aparelho ou "Recarregar tudo"). */
  readonly buscando = computed<Andamento | null>(() => {
    const c = this.colecoes();
    if (!c || !this.sinc.online()) return null;
    const nomes = Object.keys(ROTULOS_COLECOES) as NomeColecao[];
    const faltam = nomes.filter((n) => c[n].buscando());
    return faltam.length ? { texto: `Buscando ${ROTULOS_COLECOES[faltam[0]]}`, feitas: nomes.length - faltam.length, total: nomes.length } : null;
  });

  /**
   * Dados gravados por uma versão mais nova do app: não gravar nada,
   * para não estragar o formato novo.
   */
  readonly versaoMaisNova = computed(() => (this.perfil()?.versaoDados ?? 0) > VERSAO_DADOS);

  constructor() {
    this.completo$ = toObservable(this.completo);
    effect(() => {
      const uid = this.auth.usuario()?.uid ?? null;
      if (this.contaAtiva.exemplo()) return;
      untracked(() => this.trocarUsuario(uid));
    });
    // Formato dos dados: marca a versão atual no perfil, para um app antigo
    // (ex.: APK desatualizado) avisar "atualize" em vez de calcular errado.
    effect(() => {
      const p = this.perfil();
      if (!this.completo() || !p || this.versaoMaisNova() || (p.versaoDados ?? 0) >= VERSAO_DADOS) return;
      untracked(() => this.atualizar('config', 'perfil', { versaoDados: VERSAO_DADOS }));
    });
    // Categorias que viraram padrão depois (ex.: Pensão): entram uma vez para quem já configurou.
    effect(() => {
      if (!this.completo() || this.versaoMaisNova() || !this.configuracaoConcluida() || this.categoriasNovasConferidas) return;
      this.categoriasNovasConferidas = true;
      untracked(() => this.garantirCategoriasNovas());
    });
    // Contas fixas: gera os lançamentos dos meses que chegaram.
    effect(() => {
      const recorrencias = this.recorrencias();
      if (!this.completo() || this.versaoMaisNova() || !recorrencias.length) return;
      untracked(() => this.gerarOcorrencias(recorrencias));
    });
    // Limpeza da lixeira: ao abrir, com internet, apaga de vez o que passou de 30 dias.
    effect(() => {
      if (this.completo() && this.sinc.online() && !this.lixeiraLimpa) {
        this.lixeiraLimpa = true;
        untracked(() => this.limparLixeiraVencida());
      }
    });
  }

  private lixeiraLimpa = false;
  private categoriasNovasConferidas = false;

  /** Cria as categorias de CATEGORIAS_NOVAS que faltam (inclusive na lixeira conta como existente). */
  private garantirCategoriasNovas(): void {
    const todas = this.todos('categorias') as Categoria[];
    const existe = (n: { id: string; nome: string; tipo: string }) =>
      todas.some((c) => c.id === n.id || (c.tipo === n.tipo && normalizar(c.nome) === normalizar(n.nome)));
    const ops: OperacaoLote[] = [];
    for (const n of CATEGORIAS_NOVAS) {
      if (existe(n)) continue;
      const ordem = Math.max(0, ...todas.filter((c) => c.tipo === n.tipo).map((c) => c.ordem ?? 0)) + 1;
      ops.push({ tipo: 'criar', colecao: 'categorias', id: n.id, dados: { nome: n.nome, tipo: n.tipo, ordem, ativa: true } });
    }
    if (ops.length) this.lote(ops);
  }

  /** Apaga de vez os itens com mais de 30 dias na lixeira. Retorna quantos. */
  limparLixeiraVencida(): number {
    const agora = this.relogio.agoraMs();
    const ops: OperacaoLote[] = [];
    for (const colecao of COLECOES) {
      for (const d of this.todos(colecao)) {
        if (vencidoNaLixeira(d, agora)) ops.push({ tipo: 'apagarDeVez', colecao, id: d.id });
      }
    }
    if (ops.length && !this.versaoMaisNova()) this.lote(ops);
    return ops.length;
  }

  private ativas: { uid: string; cols: Colecoes } | null = null;

  private trocarUsuario(uid: string | null): void {
    if (this.ativas?.uid === uid) return;
    if (this.ativas) for (const c of Object.values(this.ativas.cols)) c.parar();
    this.ativas = null;
    this.lixeiraLimpa = false;
    this.usandoDoAparelho.set(false);
    if (!uid) {
      this.colecoes.set(null);
      return;
    }
    const cols = this.novasColecoes(uid);
    this.ativas = { uid, cols };
    this.colecoes.set(cols);
    for (const c of Object.values(cols)) void c.iniciar();
  }

  private novasColecoes(uid: string): Colecoes {
    const criar = <T extends DocumentoComId>(nome: NomeColecao) =>
      new ColecaoSincronizada<T>({
        db: this.fb.db,
        uid,
        nome,
        aoLerDoServidor: (n) => this.leituras.registrar(n),
        aoPendente: () => this.sinc.acompanharPendencias(),
        aoErro: (m) => this.sinc.registrarErro(m),
        agoraMs: () => this.relogio.agoraMs(),
      });
    return {
      config: criar<ConfigDoc>('config'),
      contas: criar<Conta>('contas'),
      categorias: criar<Categoria>('categorias'),
      lancamentos: criar<Lancamento>('lancamentos'),
      pagamentosFatura: criar<PagamentoFatura>('pagamentosFatura'),
      metas: criar<Meta>('metas'),
      patrimonio: criar<ItemPatrimonioDoc>('patrimonio'),
      historicoPatrimonio: criar<HistoricoPatrimonio>('historicoPatrimonio'),
      regras: criar<RegraCategoria>('regras'),
      recorrencias: criar<Recorrencia>('recorrencias'),
    };
  }

  /**
   * Cria os lançamentos das recorrências até o mês atual (ID e criadoEm
   * fixos: dois aparelhos offline geram o mesmo documento, sem duplicar).
   */
  private gerarOcorrencias(recorrencias: readonly Recorrencia[]): void {
    const { lancamentos, ultimoGerado } = ocorrenciasAGerar({
      recorrencias,
      hoje: this.relogio.hoje(),
      idsExistentes: new Set(this.todos('lancamentos').map((l) => l.id)),
      contas: this.contas(),
      pagamentos: this.pagamentosFatura(),
    });
    const ops: OperacaoLote[] = [
      ...lancamentos.map(
        (l): OperacaoLote => ({ tipo: 'gravarComoEsta', colecao: 'lancamentos', id: l.id, dados: { ...l, excluidoEm: null } }),
      ),
      ...[...ultimoGerado].map(
        ([id, mes]): OperacaoLote => ({ tipo: 'atualizar', colecao: 'recorrencias', id, dados: { ultimoMesGerado: mes } }),
      ),
    ];
    if (ops.length) this.lote(ops);
  }

  /** Para de ouvir e de gravar (antes de apagar a conta). */
  pausar(): void {
    this.trocarUsuario(null);
  }
  retomar(): void {
    this.trocarUsuario(this.auth.usuario()?.uid ?? null);
  }

  /** Mostra dados de exemplo, só na memória. Os da conta continuam no servidor. */
  abrirExemplo(docs: Partial<Record<NomeColecao, DocumentoComId[]>>): void {
    this.contaAtiva.exemplo.set(true);
    this.trocarUsuario(null);
    this.colecoes.set(this.novasColecoes('exemplo'));
    for (const nome of COLECOES) this.colecao(nome).preencher(docs[nome] ?? []);
  }
  fecharExemplo(): void {
    this.colecoes.set(null);
    this.contaAtiva.exemplo.set(false);
    this.retomar();
  }

  /** Busca de novo só o que ainda não veio. */
  buscarOQueFalta(): void {
    for (const col of Object.values(this.colecoes() ?? {})) if (!col.carregada()) void col.iniciar();
  }

  /** Recarrega tudo do servidor (botão nos Ajustes). */
  recarregarTudo(): void {
    const c = this.colecoes();
    if (c && !this.contaAtiva.exemplo()) for (const col of Object.values(c)) void col.iniciar(true);
  }

  private ultimaCompleta = 0;
  /**
   * Puxar para atualizar: termina quando o servidor responder por todas as
   * coleções (false = alguma falhou). Lê tudo de novo; se acabou de fazer isso,
   * só o que mudou, para não gastar o limite de leituras do dia.
   */
  async atualizarDoServidor(): Promise<boolean> {
    const c = this.colecoes();
    if (!c || this.contaAtiva.exemplo()) return true;
    const completa = this.relogio.agoraMs() - this.ultimaCompleta > INTERVALO_COMPLETA_MS;
    const chegaram = await Promise.all(Object.values(c).map((col) => col.buscarDeNovo(completa)));
    const tudo = chegaram.every(Boolean);
    if (completa && tudo) this.ultimaCompleta = this.relogio.agoraMs();
    return tudo;
  }

  /** Todos os documentos de uma coleção, inclusive lixeira. */
  todos(colecao: NomeColecao): DocumentoComId[] {
    return this.colecoes()?.[colecao].todos() ?? [];
  }

  novoId(colecao: NomeColecao): string {
    return doc(this.colecao(colecao).ref).id;
  }

  /** Cria um documento. Retorna o ID (gerado no aparelho). */
  criar(colecao: NomeColecao, dados: Record<string, unknown>, id?: string): string {
    const docId = id ?? this.novoId(colecao);
    this.lote([{ tipo: 'criar', colecao, id: docId, dados }]);
    return docId;
  }

  /** Atualiza campos; a promessa termina quando está salvo no aparelho. */
  atualizar(colecao: NomeColecao, id: string, dados: Record<string, unknown>): Promise<void> {
    return this.gravarLote([{ tipo: 'atualizar', colecao, id, dados }]).noAparelho;
  }

  /** Manda para a lixeira. */
  excluir(colecao: NomeColecao, id: string): void {
    this.lote([{ tipo: 'excluir', colecao, id }]);
  }

  /** Tira da lixeira. */
  restaurarDaLixeira(colecao: NomeColecao, id: string): void {
    this.lote([{ tipo: 'restaurar', colecao, id }]);
  }

  /**
   * Grava várias operações juntas (batch; sem transação, que falha
   * offline). Divide em lotes de até 500. Não espera o servidor.
   */
  lote(operacoes: OperacaoLote[]): string[] {
    return this.gravarLote(operacoes).ids;
  }

  /**
   * Como lote(), mas também devolve uma promessa que termina quando as
   * gravações já estão salvas no aparelho (não espera o servidor). Use
   * antes de dizer "salvo" ao usuário, para fechar o app logo depois não
   * perder nada.
   */
  loteSalvoNoAparelho(operacoes: OperacaoLote[]): { ids: string[]; noAparelho: Promise<void> } {
    return this.gravarLote(operacoes);
  }

  private gravarLote(operacoes: OperacaoLote[]): { ids: string[]; noAparelho: Promise<void> } {
    this.garantirPodeGravar();
    const ids: string[] = [];
    let ultimaRef: DocumentReference | null = null;
    for (let i = 0; i < operacoes.length; i += MAXIMO_POR_LOTE) {
      const batch = writeBatch(this.fb.db);
      for (const op of operacoes.slice(i, i + MAXIMO_POR_LOTE)) {
        const col = this.colecao(op.colecao);
        const id = op.id ?? this.novoId(op.colecao);
        ids.push(id);
        const ref = doc(col.ref, id);
        const agora = this.relogio.agoraISO();
        switch (op.tipo) {
          case 'criar': {
            const dados = { ...op.dados, criadoEm: agora, excluidoEm: null };
            batch.set(ref, { ...dados, atualizadoEm: serverTimestamp() });
            col.aplicarLocal(id, dados as never);
            break;
          }
          case 'atualizar':
            batch.update(ref, { ...op.dados, atualizadoEm: serverTimestamp() });
            col.aplicarLocal(id, op.dados as never);
            break;
          case 'excluir':
            batch.update(ref, { excluidoEm: agora, atualizadoEm: serverTimestamp() });
            col.aplicarLocal(id, { excluidoEm: agora } as never);
            break;
          case 'restaurar':
            batch.update(ref, { excluidoEm: null, atualizadoEm: serverTimestamp() });
            col.aplicarLocal(id, { excluidoEm: null } as never);
            break;
          case 'apagarDeVez':
            batch.delete(ref);
            col.aplicarLocal(id, null);
            break;
          case 'gravarComoEsta': {
            const { id: _id, atualizadoEm: _a, ...dados } = op.dados;
            batch.set(ref, { ...dados, atualizadoEm: serverTimestamp() });
            col.aplicarLocal(id, dados as never);
            break;
          }
        }
      }
      if (!this.contaAtiva.exemplo()) this.enviar(batch.commit());
      ultimaRef = doc(this.colecao(operacoes[Math.min(i + MAXIMO_POR_LOTE, operacoes.length) - 1].colecao).ref, ids[ids.length - 1]);
    }
    // O Firestore executa as operações em ordem: esta leitura do cache só
    // termina depois que as gravações acima foram aplicadas no aparelho.
    const noAparelho = ultimaRef && !this.contaAtiva.exemplo()
      ? getDocFromCache(ultimaRef).then(
          () => undefined,
          () => undefined,
        )
      : Promise.resolve();
    return { ids, noAparelho };
  }

  /**
   * Salva uma lista editada na tela: cria as linhas novas (ID gerado no
   * aparelho ao adicionar a linha), atualiza só as que mudaram e manda
   * para a lixeira as que foram removidas.
   */
  salvarLista(colecao: NomeColecao, linhas: { id: string; dados: Record<string, unknown> }[]): Promise<void> {
    const col = this.colecao(colecao);
    const ops: OperacaoLote[] = [];
    const mantidos = new Set(linhas.map((l) => l.id));
    for (const l of linhas) {
      const atual = col.obter(l.id) as (Record<string, unknown> & { excluidoEm?: string | null }) | undefined;
      if (!atual) {
        ops.push({ tipo: 'criar', colecao, id: l.id, dados: l.dados });
        continue;
      }
      const mudou = Object.entries(l.dados).some(
        ([k, v]) => JSON.stringify(atual[k] ?? null) !== JSON.stringify(v ?? null),
      );
      if (mudou) ops.push({ tipo: 'atualizar', colecao, id: l.id, dados: l.dados });
    }
    for (const d of col.ativos()) if (!mantidos.has(d.id)) ops.push({ tipo: 'excluir', colecao, id: d.id });
    // Termina quando está salvo no aparelho (não espera o servidor).
    return ops.length ? this.gravarLote(ops).noAparelho : Promise.resolve();
  }

  /** Todos os documentos de todas as coleções (inclusive lixeira), para a cópia. */
  todasAsColecoes(): Record<NomeColecao, DocumentoComId[]> {
    return Object.fromEntries(COLECOES.map((c) => [c, this.todos(c)])) as Record<NomeColecao, DocumentoComId[]>;
  }

  /**
   * Restaura uma cópia: apaga tudo o que existe e regrava os documentos do
   * arquivo, em lotes de até 500 (primeiro todas as exclusões, depois as
   * gravações). Exige internet; quem chama deve baixar uma cópia antes.
   */
  restaurar(colecoes: Record<string, Record<string, unknown>[]>): number {
    if (!this.sinc.online()) throw new Error('Restaurar exige internet.');
    if (!this.completo()) throw new Error('Os dados ainda estão carregando. Tente de novo em instantes.');
    const apagar: OperacaoLote[] = [];
    for (const colecao of COLECOES) {
      for (const d of this.todos(colecao)) apagar.push({ tipo: 'apagarDeVez', colecao, id: d.id });
    }
    const gravar: OperacaoLote[] = [];
    for (const [colecao, docs] of Object.entries(colecoes)) {
      for (const d of docs) {
        gravar.push({ tipo: 'gravarComoEsta', colecao: colecao as NomeColecao, id: String(d['id']), dados: d });
      }
    }
    if (apagar.length) this.lote(apagar);
    if (gravar.length) this.lote(gravar);
    return gravar.length;
  }

  /** Grava um documento com ID fixo (ex.: perfil, pagamento de fatura). */
  definir(colecao: NomeColecao, id: string, dados: Record<string, unknown>): Promise<void> {
    this.garantirPodeGravar();
    const col = this.colecao(colecao);
    const existente = col.obter(id);
    const agora = this.relogio.agoraISO();
    const completo = {
      ...dados,
      criadoEm: (existente as { criadoEm?: string } | undefined)?.criadoEm ?? agora,
      excluidoEm: null,
    };
    col.aplicarLocal(id, completo as never);
    const ref = doc(col.ref, id);
    if (this.contaAtiva.exemplo()) return Promise.resolve();
    this.enviar(setDoc(ref, { ...completo, atualizadoEm: serverTimestamp() }));
    // Termina quando já está salvo no aparelho (não espera o servidor).
    return getDocFromCache(ref).then(
      () => undefined,
      () => undefined,
    );
  }

  /** Apaga de vez (limpeza da lixeira e restauração). */
  apagarDeVez(colecao: NomeColecao, id: string): void {
    this.garantirPodeGravar();
    const col = this.colecao(colecao);
    col.aplicarLocal(id, null);
    if (!this.contaAtiva.exemplo()) this.enviar(deleteDoc(doc(col.ref, id) as DocumentReference));
  }

  private enviar(promessa: Promise<void>): void {
    this.sinc.acompanharPendencias();
    this.diretorio.registrarAlteracao();
    promessa.catch((e: unknown) => {
      const msg = (e as { code?: string }).code === 'permission-denied'
        ? 'Uma gravação foi recusada pelo servidor (permissão ou formato inválido).'
        : `Falha ao gravar: ${(e as Error).message}`;
      this.sinc.registrarErro(msg);
      // Recarrega para a memória voltar ao estado real do servidor.
      this.recarregarTudo();
    });
  }

  private garantirPodeGravar(): void {
    if (this.versaoMaisNova()) {
      throw new Error('Os dados foram gravados por uma versão mais nova do app. Atualize o app.');
    }
  }

  private colecao(nome: NomeColecao): ColecaoSincronizada<DocumentoComId> {
    const c = this.colecoes();
    if (!c) throw new Error('Sem login.');
    return c[nome] as ColecaoSincronizada<DocumentoComId>;
  }
}

interface Colecoes {
  config: ColecaoSincronizada<ConfigDoc>;
  contas: ColecaoSincronizada<Conta>;
  categorias: ColecaoSincronizada<Categoria>;
  lancamentos: ColecaoSincronizada<Lancamento>;
  pagamentosFatura: ColecaoSincronizada<PagamentoFatura>;
  metas: ColecaoSincronizada<Meta>;
  patrimonio: ColecaoSincronizada<ItemPatrimonioDoc>;
  historicoPatrimonio: ColecaoSincronizada<HistoricoPatrimonio>;
  regras: ColecaoSincronizada<RegraCategoria>;
  recorrencias: ColecaoSincronizada<Recorrencia>;
}
