import { computed, inject, Injectable, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { compararVersao, versaoNovaDoRelease } from '../dominio';
import { VERSAO_APP } from '../versao';
import { apagarLocais } from './armazenamento-local';
import { Sincronizacao } from './sincronizacao';

/** O que o Android está fazendo. porcentagem -1: ele não informa. */
interface Progresso {
  etapa: 'baixando' | 'conferindo' | 'confirmar' | 'instalando';
  porcentagem: number;
  baixado: number;
  total: number;
}

interface AtualizadorPlugin {
  addListener(evento: 'progresso', ouvir: (p: Progresso) => void): Promise<PluginListenerHandle>;
  baixar(opcoes: { url: string; sha256: string }): Promise<void>;
  instalar(): Promise<void>;
}

const Atualizador = registerPlugin<AtualizadorPlugin>('Atualizador');
const RELEASE = 'https://api.github.com/repos/luizotcunha/plano-de-vida/releases/latest';

/** Depois disto sem terminar, explica a demora e deixa tentar de novo. */
const DEMORA_MS = 30_000;

type Estado = 'parada' | 'verificando' | 'em-dia' | 'baixando' | 'pronta' | 'instalando' | 'erro';

/**
 * Versão nova do app, ao abrir e ao voltar para ele.
 * - Android: procura nos Releases do GitHub e já baixa o APK. Instalar fica para
 *   o toque em "Atualizar", porque o Android fecha o app nessa hora.
 * - Site: compara com o versao.json publicado (o service worker abre primeiro a
 *   versão guardada). "Atualizar" descarta os arquivos guardados e recarrega.
 */
@Injectable({ providedIn: 'root' })
export class Atualizacao {
  private readonly sinc = inject(Sincronizacao);
  readonly android = Capacitor.getPlatform() === 'android';
  readonly estado = signal<Estado>('parada');
  readonly nova = signal<{ versao: string } | null>(null);
  readonly erro = signal<string | null>(null);
  readonly ocupada = computed(() => ['verificando', 'baixando', 'instalando'].includes(this.estado()));
  private readonly progresso = signal<Progresso | null>(null);
  private readonly demorou = signal(false);
  private relogioDemora: ReturnType<typeof setTimeout> | undefined;
  /** A confirmação ficou para trás ou o Android não respondeu. */
  readonly podeRepetir = computed(() => this.android && this.estado() === 'instalando' && (this.progresso()?.etapa === 'confirmar' || this.demorou()));
  /** De 0 a 100; nulo quando não dá para saber quanto falta. */
  readonly porcentagem = computed(() => {
    const p = this.progresso()?.porcentagem ?? -1;
    return p < 0 ? null : p;
  });
  /** O que está acontecendo agora, para mostrar na tela. */
  readonly andamento = computed(() => {
    const versao = this.nova()?.versao;
    const p = this.progresso();
    const quanto = this.porcentagem() === null ? '…' : `: ${this.porcentagem()}%`;
    if (this.estado() === 'baixando') {
      if (p?.etapa === 'conferindo') return 'Conferindo o arquivo baixado…';
      return `Baixando a versão ${versao}${quanto}${p?.total ? ` (${mb(p.baixado)} de ${mb(p.total)} MB)` : ''}`;
    }
    if (this.estado() !== 'instalando') return null;
    if (!this.android) return `Trocando para a versão ${versao}…`;
    if (p?.etapa === 'confirmar') return 'Falta confirmar na janela do Android. Se ela sumiu, tente de novo.';
    if (this.demorou()) return 'O Android está demorando mais que o normal. Espere um pouco ou tente de novo.';
    return `Instalando a versão ${versao}${quanto} O app fecha sozinho no fim; é só abrir de novo.`.replace('% O', '%. O');
  });
  /** GitHub limita consultas por hora; o versao.json do site não. */
  private readonly intervalo = this.android ? 6 * 3_600_000 : 5 * 60_000;
  private ultima = 0;
  private tentativa = 0;
  /** Achou a versão nova, mas não conseguiu baixar. */
  readonly falhouDownload = computed(() => (this.estado() === 'baixando' || this.estado() === 'erro') && !!this.nova());

  iniciar(): void {
    void this.verificar();
    if (this.android) {
      void Atualizador.addListener('progresso', (p) => this.progresso.set(p));
      void App.addListener('resume', () => void this.verificar());
      return;
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.verificar();
    });
    window.addEventListener('online', () => void this.verificar());
    setInterval(() => void this.verificar(), 30 * 60_000);
  }

  /** Ao puxar para atualizar: confere já, mas sem repetir a consulta a cada gesto. */
  verificarAoPuxar(): void {
    if (Date.now() - this.ultima > 2 * 60_000) void this.verificar(true);
  }

  /** `agora`: pedido do usuário, ignora o intervalo entre verificações. */
  async verificar(agora = false): Promise<void> {
    if (this.ocupada() || this.estado() === 'pronta') return;
    if (!agora && Date.now() - this.ultima < this.intervalo) return;
    this.estado.set('verificando');
    this.erro.set(null);
    try {
      const nova = this.android ? await this.procurarApk() : await procurarSite();
      this.nova.set(nova);
      this.ultima = Date.now();
      this.estado.set(nova ? 'pronta' : 'em-dia');
    } catch {
      // Sem internet é normal: tenta de novo na próxima abertura.
      this.erro.set(this.falhouDownload() ? `O download da versão ${this.nova()?.versao} parou. Confira a internet.` : 'Não foi possível verificar agora. Confira a internet.');
      this.estado.set('erro');
    }
  }

  private async procurarApk(): Promise<{ versao: string } | null> {
    const resposta = await fetch(RELEASE, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!resposta.ok) throw new Error(`resposta ${resposta.status}`);
    const nova = versaoNovaDoRelease(await resposta.json(), VERSAO_APP);
    if (nova) {
      this.nova.set(nova);
      this.progresso.set(null);
      this.estado.set('baixando');
      await Atualizador.baixar({ url: nova.url, sha256: nova.sha256 });
    }
    return nova;
  }

  async instalar(): Promise<void> {
    if (this.estado() !== 'pronta' && !this.podeRepetir()) return;
    const vez = ++this.tentativa;
    this.progresso.set(null);
    this.demorou.set(false);
    clearTimeout(this.relogioDemora);
    this.relogioDemora = setTimeout(() => this.demorou.set(true), DEMORA_MS);
    this.estado.set('instalando');
    this.erro.set(null);
    try {
      if (this.android) await Atualizador.instalar();
      else {
        await versaoPublicada(); // sem internet, apagar os arquivos deixaria o site sem abrir
        await apagarArquivos();
        location.reload();
        return;
      }
    } catch (e) {
      if (vez !== this.tentativa) return; // outra tentativa tomou o lugar desta
      const { code, message } = e as { code?: string; message?: string };
      if (code !== 'CANCELADA') this.erro.set(this.android ? (message ?? 'Não foi possível instalar.') : 'Sem internet. Tente de novo quando voltar.');
    }
    clearTimeout(this.relogioDemora);
    this.estado.set('pronta');
  }

  /**
   * Cache geral: descarta os arquivos do app e faz os dados serem lidos de novo
   * do servidor. Retorna o motivo se não puder. O banco local do Firestore não é
   * apagado (guarda o que ainda não foi enviado).
   */
  async limparCache(): Promise<string | null> {
    if (this.sinc.pendente()) return 'Há lançamentos ainda não enviados. Espere sincronizar e tente de novo.';
    try {
      if (!this.sinc.online()) throw new Error('offline');
      if (!this.android) await versaoPublicada();
    } catch {
      return 'Atualizar o cache exige internet.';
    }
    await apagarArquivos();
    apagarLocais('cursor:'); // sem cursor, a próxima abertura lê tudo do servidor
    location.reload();
    return null;
  }
}

/** Bytes em MB: "3,9". */
const mb = (bytes: number) => (bytes / 1_048_576).toFixed(1).replace('.', ',');

/** Versão que está publicada no site (o service worker não guarda este arquivo). */
async function versaoPublicada(): Promise<string> {
  const resposta = await fetch('/versao.json', { cache: 'no-store' });
  if (!resposta.ok) throw new Error(`resposta ${resposta.status}`);
  return ((await resposta.json()) as { versao: string }).versao;
}

async function procurarSite(): Promise<{ versao: string } | null> {
  const versao = await versaoPublicada();
  return compararVersao(versao, VERSAO_APP) > 0 ? { versao } : null;
}

/** Remove o service worker e os arquivos do app guardados no navegador. */
async function apagarArquivos(): Promise<void> {
  if ('serviceWorker' in navigator) {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  }
  if ('caches' in window) for (const nome of await caches.keys()) await caches.delete(nome);
}
