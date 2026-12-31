import { computed, effect, inject, Injectable, Injector, signal, untracked } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { collection, doc, getDocsFromServer, limit, query, serverTimestamp, setDoc, Timestamp, where, writeBatch } from 'firebase/firestore';
import { Autenticacao } from '../core/autenticacao';
import { preferenciaPorConta } from '../core/conta-ativa';
import { Diretorio } from '../core/diretorio';
import { FIREBASE } from '../core/firebase';
import { Sincronizacao } from '../core/sincronizacao';
import { AvisoDoCelular, lerAviso, MovimentoLido, ocultarCodigos } from '../dominio';
import { MAXIMO_POR_LOTE } from './colecoes';

type Modo = 'nada' | 'bancos' | 'todas';
interface PluginNotificacoes {
  estado(): Promise<{ acesso: boolean }>;
  abrirAcesso(): Promise<void>;
  configurar(o: { modo: Modo; conta: string }): Promise<void>;
  pegar(o: { limite: number }): Promise<{ itens: AvisoDoCelular[] }>;
  confirmar(o: { ate: number }): Promise<void>;
  addListener(evento: 'chegou', ouvir: () => void): Promise<PluginListenerHandle>;
}
const Plugin = registerPlugin<PluginNotificacoes>('Notificacoes');

export interface PreferenciasNotificacoes {
  /** Ler os avisos do banco e sugerir lançamentos. */
  sugerir: boolean;
  /** Só o dono: guardar todos os avisos no servidor, para melhorar a leitura. */
  guardarTodas: boolean;
}
const PADRAO: PreferenciasNotificacoes = { sugerir: false, guardarTodas: false };

/** Coleção usuarios/{uid}/notificacoes: um documento por envio. Fica fora da sincronização e da cópia. */
export const COLECAO_NOTIFICACOES = 'notificacoes';
const POR_ENVIO = 50;
const DIAS_GUARDADAS = 30;
const MAX_SUGESTOES = 100;

/** Avisos de outros apps no Android: sugestões de lançamento e, para o dono, a coleta. */
@Injectable({ providedIn: 'root' })
export class Notificacoes {
  private readonly fb = inject(FIREBASE);
  private readonly auth = inject(Autenticacao);
  private readonly diretorio = inject(Diretorio);
  private readonly sinc = inject(Sincronizacao);
  private readonly injector = inject(Injector);
  readonly disponivel = Capacitor.getPlatform() === 'android';

  private readonly guardadas = preferenciaPorConta<Partial<PreferenciasNotificacoes>>('notificacoes', {});
  readonly preferencias = computed<PreferenciasNotificacoes>(() => {
    const p = { ...PADRAO, ...this.guardadas.valor() };
    return { ...p, guardarTodas: p.guardarTodas && this.diretorio.ehDono() };
  });
  private readonly fila = preferenciaPorConta<{ sugestoes: MovimentoLido[]; lidoAte: number }>('sugestoes', { sugestoes: [], lidoAte: 0 });
  private readonly envio = preferenciaPorConta<{ quando: string; total: number; ate?: number } | null>('notificacoes-envio', null);
  readonly sugestoes = computed(() => (this.preferencias().sugerir ? this.fila.valor().sugestoes : []));
  readonly ultimoEnvio = this.envio.valor;
  /** null = ainda não se sabe. */
  readonly acesso = signal<boolean | null>(null);
  readonly erro = signal<string | null>(null);
  private readonly modo = computed<Modo>(() => (this.preferencias().guardarTodas ? 'todas' : this.preferencias().sugerir ? 'bancos' : 'nada'));

  iniciar(): void {
    if (!this.disponivel) return;
    void Plugin.addListener('chegou', () => void this.buscar());
    void App.addListener('resume', () => void this.aoVoltar());
    void this.conferirAcesso();
    effect(
      () => {
        const u = this.auth.usuario();
        if (u === undefined) return; // conferindo o login
        const modo = u ? this.modo() : 'nada';
        untracked(() => void this.configurar(modo, u?.uid ?? ''));
      },
      { injector: this.injector },
    );
    // Voltou a internet: envia o que ficou esperando.
    effect(() => { if (this.sinc.online()) untracked(() => void this.buscar()); }, { injector: this.injector });
  }

  private async configurar(modo: Modo, conta: string): Promise<void> {
    try {
      await Plugin.configurar({ modo, conta });
      if (modo === 'nada') return;
      await this.buscar();
      if (modo === 'todas') await this.apagarAntigas(DIAS_GUARDADAS);
    } catch {
      // tenta de novo na próxima abertura
    }
  }

  private async aoVoltar(): Promise<void> {
    await this.conferirAcesso();
    await this.buscar();
  }

  async conferirAcesso(): Promise<void> {
    this.acesso.set((await Plugin.estado().catch(() => null))?.acesso ?? null);
  }

  async abrirAcesso(): Promise<void> {
    this.erro.set(null);
    await Plugin.abrirAcesso().catch((e: Error) => this.erro.set(e.message));
  }

  alterar(p: Partial<PreferenciasNotificacoes>): void {
    this.guardadas.gravar({ ...this.guardadas.valor(), ...p });
    if ((p.sugerir || p.guardarTodas) && !this.acesso()) void this.abrirAcesso();
  }

  /** Lançada ou ignorada: sai da lista. */
  retirar(id: string): void {
    this.fila.gravar({ ...this.fila.valor(), sugestoes: this.fila.valor().sugestoes.filter((s) => s.id !== id) });
  }

  private buscando = false;
  private deNovo = false;
  /** Pega o que o Android guardou: tira as sugestões e, se ligado, envia tudo. */
  async buscar(): Promise<void> {
    if (!this.disponivel) return;
    if (this.buscando) {
      this.deNovo = true;
      return;
    }
    this.buscando = true;
    let confirmado = 0;
    try {
      for (;;) {
        this.deNovo = false;
        const uid = this.auth.usuario()?.uid;
        const modo = this.modo();
        if (!uid || modo === 'nada') return;
        const { itens } = await Plugin.pegar({ limite: POR_ENVIO });
        if (this.auth.usuario()?.uid !== uid) return;
        if (!itens.length) {
          if (this.deNovo) continue;
          return;
        }
        // A fila não andou: para aqui, senão repetiria o mesmo envio sem fim.
        if (itens[0].id <= confirmado) throw new Error('a fila do aparelho não avançou.');
        this.sugerirDe(itens);
        if (modo === 'todas') {
          if (!this.sinc.online()) return; // ficam no aparelho até a internet voltar
          const enviadoAte = this.envio.valor()?.ate ?? 0;
          const novos = itens.filter((i) => i.id > enviadoAte);
          if (novos.length) await this.enviar(uid, novos);
        }
        confirmado = itens[itens.length - 1].id;
        await Plugin.confirmar({ ate: confirmado });
      }
    } catch (e) {
      this.erro.set(`Não foi possível guardar os avisos: ${(e as Error).message}`);
    } finally {
      this.buscando = false;
    }
  }

  private sugerirDe(itens: AvisoDoCelular[]): void {
    const { sugestoes, lidoAte } = this.fila.valor();
    const novos = itens.filter((i) => i.id > lidoAte);
    if (!novos.length) return;
    const lidas = this.preferencias().sugerir ? novos.map(lerAviso).filter((m) => m !== null) : [];
    this.fila.gravar({ sugestoes: [...sugestoes, ...lidas].slice(-MAX_SUGESTOES), lidoAte: novos[novos.length - 1].id });
  }

  private async enviar(uid: string, itens: AvisoDoCelular[]): Promise<void> {
    // Mesmo nome se precisar repetir o envio: não duplica.
    const id = `${itens[0].quando}-${itens[0].id}`;
    await setDoc(doc(this.fb.db, 'usuarios', uid, COLECAO_NOTIFICACOES, id), {
      criadoEm: serverTimestamp(),
      itens: itens.map((i) => {
        const tudo = `${i.titulo} ${i.texto}`;
        return { app: i.app, nomeApp: i.nomeApp, titulo: ocultarCodigos(i.titulo, tudo), texto: ocultarCodigos(i.texto, tudo), categoria: i.categoria, quando: i.quando };
      }),
    });
    this.erro.set(null);
    // Sem "ate" é a contagem da 1.29.0, que repetia os envios: recomeça.
    const antes = this.envio.valor();
    this.envio.gravar({ quando: new Date().toISOString(), total: (antes?.ate ? antes.total : 0) + itens.length, ate: itens[itens.length - 1].id });
  }

  /** Apaga do servidor as guardadas há mais de N dias (0 = todas). */
  async apagarAntigas(dias: number): Promise<void> {
    const uid = this.auth.usuario()?.uid;
    if (!uid || !this.sinc.online()) throw new Error('Precisa de internet.');
    const limite = Timestamp.fromMillis(Date.now() - dias * 86_400_000);
    const col = collection(this.fb.db, 'usuarios', uid, COLECAO_NOTIFICACOES);
    const antigas = dias ? query(col, where('criadoEm', '<', limite), limit(MAXIMO_POR_LOTE)) : query(col, limit(MAXIMO_POR_LOTE));
    for (;;) {
      const r = await getDocsFromServer(antigas);
      if (r.empty) break;
      const lote = writeBatch(this.fb.db);
      for (const d of r.docs) lote.delete(d.ref);
      await lote.commit();
    }
    const antes = this.envio.valor();
    if (!dias && antes) this.envio.gravar({ ...antes, total: 0 });
  }
}
