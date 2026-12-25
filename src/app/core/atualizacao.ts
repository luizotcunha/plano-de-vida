import { computed, Injectable, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { VersaoNova, versaoNovaDoRelease } from '../dominio';
import { VERSAO_APP } from '../versao';

interface AtualizadorPlugin {
  baixar(opcoes: { url: string; sha256: string }): Promise<void>;
  instalar(): Promise<void>;
}

const Atualizador = registerPlugin<AtualizadorPlugin>('Atualizador');
const RELEASE = 'https://api.github.com/repos/luizotcunha/plano-de-vida/releases/latest';
const INTERVALO = 6 * 3_600_000;

type Estado = 'parada' | 'verificando' | 'em-dia' | 'baixando' | 'pronta' | 'instalando' | 'erro';

/**
 * Atualização do APK: ao abrir (e ao voltar ao app, no máximo a cada 6 h)
 * procura versão nova nos Releases do GitHub e já baixa. Instalar fica para o
 * toque em "Atualizar", porque o Android fecha o app nessa hora.
 */
@Injectable({ providedIn: 'root' })
export class Atualizacao {
  readonly disponivel = Capacitor.getPlatform() === 'android';
  readonly estado = signal<Estado>('parada');
  readonly nova = signal<VersaoNova | null>(null);
  readonly erro = signal<string | null>(null);
  readonly ocupada = computed(() => ['verificando', 'baixando', 'instalando'].includes(this.estado()));
  private ultima = 0;

  iniciar(): void {
    if (!this.disponivel) return;
    void this.verificar();
    void App.addListener('resume', () => void this.verificar());
  }

  /** `agora`: pedido do usuário, ignora o intervalo entre verificações. */
  async verificar(agora = false): Promise<void> {
    if (!this.disponivel || this.ocupada() || this.estado() === 'pronta') return;
    if (!agora && Date.now() - this.ultima < INTERVALO) return;
    this.estado.set('verificando');
    this.erro.set(null);
    try {
      const resposta = await fetch(RELEASE, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
      if (!resposta.ok) throw new Error(`resposta ${resposta.status}`);
      const nova = versaoNovaDoRelease(await resposta.json(), VERSAO_APP);
      this.nova.set(nova);
      if (nova) {
        this.estado.set('baixando');
        await Atualizador.baixar({ url: nova.url, sha256: nova.sha256 });
      }
      this.ultima = Date.now();
      this.estado.set(nova ? 'pronta' : 'em-dia');
    } catch {
      // Sem internet é normal: tenta de novo na próxima abertura.
      this.erro.set('Não foi possível verificar agora. Confira a internet.');
      this.estado.set('erro');
    }
  }

  async instalar(): Promise<void> {
    if (this.estado() !== 'pronta') return;
    this.estado.set('instalando');
    this.erro.set(null);
    try {
      await Atualizador.instalar();
    } catch (e) {
      const { code, message } = e as { code?: string; message?: string };
      if (code !== 'CANCELADA') this.erro.set(message ?? 'Não foi possível instalar.');
    }
    this.estado.set('pronta');
  }
}
