import { computed, inject, Injectable, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { compararVersao, versaoNovaDoRelease } from '../dominio';
import { VERSAO_APP } from '../versao';
import { apagarLocais } from './armazenamento-local';
import { Sincronizacao } from './sincronizacao';

interface AtualizadorPlugin {
  baixar(opcoes: { url: string; sha256: string }): Promise<void>;
  instalar(): Promise<void>;
}

const Atualizador = registerPlugin<AtualizadorPlugin>('Atualizador');
const RELEASE = 'https://api.github.com/repos/luizotcunha/plano-de-vida/releases/latest';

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
  /** GitHub limita consultas por hora; o versao.json do site não. */
  private readonly intervalo = this.android ? 6 * 3_600_000 : 5 * 60_000;
  private ultima = 0;

  iniciar(): void {
    void this.verificar();
    if (this.android) {
      void App.addListener('resume', () => void this.verificar());
      return;
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.verificar();
    });
    window.addEventListener('online', () => void this.verificar());
    setInterval(() => void this.verificar(), 30 * 60_000);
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
      this.erro.set('Não foi possível verificar agora. Confira a internet.');
      this.estado.set('erro');
    }
  }

  private async procurarApk(): Promise<{ versao: string } | null> {
    const resposta = await fetch(RELEASE, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!resposta.ok) throw new Error(`resposta ${resposta.status}`);
    const nova = versaoNovaDoRelease(await resposta.json(), VERSAO_APP);
    if (nova) {
      this.nova.set(nova);
      this.estado.set('baixando');
      await Atualizador.baixar({ url: nova.url, sha256: nova.sha256 });
    }
    return nova;
  }

  async instalar(): Promise<void> {
    if (this.estado() !== 'pronta') return;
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
      const { code, message } = e as { code?: string; message?: string };
      if (code !== 'CANCELADA') this.erro.set(this.android ? (message ?? 'Não foi possível instalar.') : 'Sem internet. Tente de novo quando voltar.');
    }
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
