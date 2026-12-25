import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  deleteDoc,
  doc,
  DocumentReference,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Autenticacao } from '../core/autenticacao';
import { FIREBASE } from '../core/firebase';
import { ContadorLeituras } from '../core/leituras';
import { Relogio } from '../core/relogio';
import { Sincronizacao } from '../core/sincronizacao';
import {
  Categoria,
  Conta,
  ItemPatrimonio,
  Lancamento,
  Meta,
  PagamentoFatura,
  Perfil,
} from '../dominio';
import { ColecaoSincronizada, DocumentoComId } from './colecao-sincronizada';
import { MAXIMO_POR_LOTE, NomeColecao, VERSAO_DADOS } from './colecoes';

type ItemPatrimonioDoc = ItemPatrimonio & DocumentoComId;
interface HistoricoPatrimonio extends DocumentoComId {
  mes: string;
  valor: number;
}
interface Orcamento extends DocumentoComId {
  ano: number;
  valores: Record<string, number[]>;
}
interface ConfigDoc extends DocumentoComId {
  [campo: string]: unknown;
}

/** Operação para gravação em lote (batch). */
export type OperacaoLote =
  | { tipo: 'criar'; colecao: NomeColecao; id?: string; dados: Record<string, unknown> }
  | { tipo: 'atualizar'; colecao: NomeColecao; id: string; dados: Record<string, unknown> }
  | { tipo: 'excluir'; colecao: NomeColecao; id: string }
  | { tipo: 'restaurar'; colecao: NomeColecao; id: string }
  | { tipo: 'apagarDeVez'; colecao: NomeColecao; id: string };

/**
 * Acesso aos dados do usuário logado (seção 5 e 7).
 * Gravações nunca são esperadas pela tela: a memória é atualizada na hora
 * e a confirmação do servidor é acompanhada à parte.
 */
@Injectable({ providedIn: 'root' })
export class Dados {
  private readonly fb = inject(FIREBASE);
  private readonly auth = inject(Autenticacao);
  private readonly sinc = inject(Sincronizacao);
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
  readonly carregado = computed(() => {
    const c = this.colecoes();
    return !!c && Object.values(c).every((col) => col.carregada());
  });

  /**
   * Dados gravados por uma versão mais nova do app: não gravar nada,
   * para não estragar o formato novo.
   */
  readonly versaoMaisNova = computed(() => (this.perfil()?.versaoDados ?? 0) > VERSAO_DADOS);

  constructor() {
    effect(() => {
      const uid = this.auth.usuario()?.uid ?? null;
      untracked(() => this.trocarUsuario(uid));
    });
  }

  private ativas: { uid: string; cols: Colecoes } | null = null;

  private trocarUsuario(uid: string | null): void {
    if (this.ativas?.uid === uid) return;
    if (this.ativas) for (const c of Object.values(this.ativas.cols)) c.parar();
    this.ativas = null;
    if (!uid) {
      this.colecoes.set(null);
      return;
    }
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
    const cols: Colecoes = {
      config: criar<ConfigDoc>('config'),
      contas: criar<Conta>('contas'),
      categorias: criar<Categoria>('categorias'),
      lancamentos: criar<Lancamento>('lancamentos'),
      pagamentosFatura: criar<PagamentoFatura>('pagamentosFatura'),
      metas: criar<Meta>('metas'),
      patrimonio: criar<ItemPatrimonioDoc>('patrimonio'),
      historicoPatrimonio: criar<HistoricoPatrimonio>('historicoPatrimonio'),
      orcamentos: criar<Orcamento>('orcamentos'),
    };
    this.ativas = { uid, cols };
    this.colecoes.set(cols);
    for (const c of Object.values(cols)) void c.iniciar();
  }

  /** Recarrega tudo do servidor (botão nos Ajustes). */
  recarregarTudo(): void {
    const c = this.colecoes();
    if (c) for (const col of Object.values(c)) void col.iniciar(true);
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

  atualizar(colecao: NomeColecao, id: string, dados: Record<string, unknown>): void {
    this.lote([{ tipo: 'atualizar', colecao, id, dados }]);
  }

  /** Manda para a lixeira. */
  excluir(colecao: NomeColecao, id: string): void {
    this.lote([{ tipo: 'excluir', colecao, id }]);
  }

  restaurar(colecao: NomeColecao, id: string): void {
    this.lote([{ tipo: 'restaurar', colecao, id }]);
  }

  /**
   * Grava várias operações juntas (batch; sem transação, que falha
   * offline). Divide em lotes de até 500. Não espera o servidor.
   */
  lote(operacoes: OperacaoLote[]): string[] {
    this.garantirPodeGravar();
    const ids: string[] = [];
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
        }
      }
      this.enviar(batch.commit());
    }
    return ids;
  }

  /** Grava um documento com ID fixo (ex.: perfil, pagamento de fatura). */
  definir(colecao: NomeColecao, id: string, dados: Record<string, unknown>): void {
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
    this.enviar(setDoc(doc(col.ref, id), { ...completo, atualizadoEm: serverTimestamp() }));
  }

  /** Apaga de vez (limpeza da lixeira e restauração). */
  apagarDeVez(colecao: NomeColecao, id: string): void {
    this.garantirPodeGravar();
    const col = this.colecao(colecao);
    col.aplicarLocal(id, null);
    this.enviar(deleteDoc(doc(col.ref, id) as DocumentReference));
  }

  private enviar(promessa: Promise<void>): void {
    this.sinc.acompanharPendencias();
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
  orcamentos: ColecaoSincronizada<Orcamento>;
}
