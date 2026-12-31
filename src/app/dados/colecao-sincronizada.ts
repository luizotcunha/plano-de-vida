import { computed, Signal, signal } from '@angular/core';
import {
  collection,
  CollectionReference,
  DocumentData,
  Firestore,
  getDocsFromCache,
  onSnapshot,
  query,
  QueryDocumentSnapshot,
  Timestamp,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { gravarLocal, lerLocal } from '../core/armazenamento-local';
import { DIAS_CARGA_COMPLETA } from './colecoes';

interface Cursor {
  /** Maior atualizadoEm (ms) confirmado pelo servidor. */
  atualizadoEmMs: number;
  /** Quando foi a última carga completa (ms, relógio do aparelho). */
  ultimaCargaCompletaMs: number;
}

export interface DocumentoComId {
  id: string;
  excluidoEm?: string | null;
}

export interface OpcoesColecao {
  db: Firestore;
  uid: string;
  nome: string;
  aoLerDoServidor: (quantidade: number) => void;
  aoPendente: () => void;
  aoErro: (mensagem: string) => void;
  agoraMs: () => number;
}

/**
 * Coleção mantida em memória e sincronizada de forma incremental
 * (seção 7):
 * 1. Lê tudo do cache local (funciona offline).
 * 2. Ouve no servidor só o que tem atualizadoEm > cursor.
 * 3. Uma vez por mês (ou sem cursor), faz carga completa.
 * Gravações locais são aplicadas na memória na hora, sem esperar o servidor.
 */
export class ColecaoSincronizada<T extends DocumentoComId> {
  private readonly mapa = signal<ReadonlyMap<string, T>>(new Map());
  private readonly carregadaSinal = signal(false);
  private cancelar: Unsubscribe | null = null;
  private geracao = 0;
  /** Quem espera a próxima resposta do servidor (true = chegou). */
  private esperando: ((chegou: boolean) => void)[] = [];
  readonly ref: CollectionReference<DocumentData>;

  /** Todos os documentos, inclusive os da lixeira. */
  readonly todos: Signal<T[]> = computed(() => [...this.mapa().values()]);
  /** Documentos ativos (fora da lixeira). */
  readonly ativos: Signal<T[]> = computed(() => this.todos().filter((d) => d.excluidoEm == null));
  /**
   * Dá para usar: já veio inteira do servidor alguma vez neste aparelho (e o
   * cache foi lido) ou acabou de vir. Aparelho novo não passa por "vazio".
   */
  readonly carregada = this.carregadaSinal.asReadonly();
  private readonly buscandoSinal = signal(false);
  /** Baixando a coleção inteira do servidor. */
  readonly buscando = this.buscandoSinal.asReadonly();

  constructor(private readonly op: OpcoesColecao) {
    this.ref = collection(op.db, 'usuarios', op.uid, op.nome);
  }

  private get chaveCursor(): string {
    return `cursor:${this.op.uid}:${this.op.nome}`;
  }

  obter(id: string): T | undefined {
    return this.mapa().get(id);
  }

  /** Busca de novo no servidor; termina quando ele responder (false = falhou ou foi interrompida). */
  buscarDeNovo(completa: boolean): Promise<boolean> {
    const fim = this.iniciar(completa);
    return new Promise((resolver) => {
      this.esperando.push(resolver);
      void fim.catch(() => this.avisarEspera(false));
    });
  }
  private avisarEspera(chegou: boolean): void {
    const lista = this.esperando;
    this.esperando = [];
    for (const f of lista) f(chegou);
  }

  async iniciar(forcarCompleta = false): Promise<void> {
    this.parar();
    const minha = this.geracao;
    // 1. cache local
    try {
      const cache = await getDocsFromCache(this.ref);
      if (minha !== this.geracao) return; // parou ou recomeçou enquanto lia
      const inicial = new Map<string, T>();
      let temPendente = false;
      for (const d of cache.docs) {
        inicial.set(d.id, converter<T>(d));
        temPendente ||= d.metadata.hasPendingWrites;
      }
      this.mapa.set(inicial);
      if (temPendente) this.op.aoPendente();
    } catch {
      // cache indisponível: segue só com o servidor
    }

    if (minha !== this.geracao) return;

    // 2. servidor
    const cursor = lerLocal<Cursor>(this.chaveCursor);
    if (cursor) this.carregadaSinal.set(true);
    const precisaCompleta =
      forcarCompleta ||
      !cursor ||
      this.op.agoraMs() - cursor.ultimaCargaCompletaMs > DIAS_CARGA_COMPLETA * 86_400_000;
    const consulta = precisaCompleta
      ? this.ref
      : query(this.ref, where('atualizadoEm', '>', Timestamp.fromMillis(cursor.atualizadoEmMs)));
    let completaConcluida = !precisaCompleta;
    this.buscandoSinal.set(precisaCompleta);

    this.cancelar = onSnapshot(
      consulta,
      { includeMetadataChanges: true },
      (snap) => {
        const doServidor = !snap.metadata.fromCache;
        const novo = new Map(this.mapa());
        let lidos = 0;
        for (const mudanca of snap.docChanges({ includeMetadataChanges: true })) {
          const d = mudanca.doc;
          if (mudanca.type === 'removed') {
            novo.delete(d.id);
            continue;
          }
          novo.set(d.id, converter<T>(d));
          if (doServidor && !d.metadata.hasPendingWrites) lidos++;
        }
        if (precisaCompleta && doServidor && !completaConcluida) {
          // Carga completa: o que não veio do servidor foi apagado de vez.
          const ids = new Set(snap.docs.map((d) => d.id));
          for (const id of [...novo.keys()]) if (!ids.has(id)) novo.delete(id);
        }
        this.mapa.set(novo);
        if (snap.metadata.hasPendingWrites) this.op.aoPendente();
        if (doServidor) {
          this.op.aoLerDoServidor(lidos);
          this.avancarCursor(snap.docs, precisaCompleta && !completaConcluida);
          completaConcluida = true;
          this.buscandoSinal.set(false);
          this.carregadaSinal.set(true);
          this.avisarEspera(true);
        }
      },
      (erro) => {
        this.buscandoSinal.set(false);
        this.avisarEspera(false);
        this.op.aoErro(`Falha ao sincronizar "${this.op.nome}": ${erro.message}`);
      },
    );
  }

  private avancarCursor(docs: QueryDocumentSnapshot[], completa: boolean): void {
    const atual = lerLocal<Cursor>(this.chaveCursor);
    let maior = atual?.atualizadoEmMs ?? 0;
    for (const d of docs) {
      if (d.metadata.hasPendingWrites) continue;
      const t = d.get('atualizadoEm');
      if (t instanceof Timestamp && t.toMillis() > maior) maior = t.toMillis();
    }
    const cursor: Cursor = {
      atualizadoEmMs: maior,
      ultimaCargaCompletaMs: completa
        ? this.op.agoraMs()
        : (atual?.ultimaCargaCompletaMs ?? this.op.agoraMs()),
    };
    gravarLocal(this.chaveCursor, cursor);
  }

  /** Aplica na memória uma gravação local, sem esperar o servidor. */
  aplicarLocal(id: string, dados: Partial<T> | null): void {
    const novo = new Map(this.mapa());
    if (dados === null) novo.delete(id);
    else novo.set(id, { ...(novo.get(id) ?? {}), ...dados, id } as T);
    this.mapa.set(novo);
  }

  /** Dados que não vêm do servidor (exemplo). */
  preencher(docs: readonly T[]): void {
    this.mapa.set(new Map(docs.map((d) => [d.id, d])));
    this.carregadaSinal.set(true);
  }

  parar(): void {
    this.geracao++;
    this.avisarEspera(false);
    this.cancelar?.();
    this.cancelar = null;
  }
}

function converter<T>(d: QueryDocumentSnapshot): T {
  return { ...d.data({ serverTimestamps: 'estimate' }), id: d.id } as T;
}
