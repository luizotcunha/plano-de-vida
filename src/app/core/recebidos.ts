import { effect, inject, Injectable, Injector, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { ContaAtiva } from './conta-ativa';

interface ArquivoRecebido {
  nome?: string;
  tipo?: string;
  /** Conteúdo em base64. */
  dados?: string;
  erro?: 'grande' | 'leitura';
}
interface RecebidosPlugin {
  addListener(evento: 'arquivo', ouvir: (a: ArquivoRecebido) => void): Promise<PluginListenerHandle>;
}

const Plugin = registerPlugin<RecebidosPlugin>('Recebidos');

/**
 * Extrato ou fatura que chegou pelo "Compartilhar" do Android. Fica só na memória
 * até a tela de importar pegar; sem login, espera a pessoa entrar.
 */
@Injectable({ providedIn: 'root' })
export class Recebidos {
  private readonly router = inject(Router);
  private readonly conta = inject(ContaAtiva);
  private readonly injector = inject(Injector);
  readonly pendente = signal<File | { erro: string } | null>(null);

  iniciar(): void {
    if (Capacitor.getPlatform() !== 'android') return;
    void Plugin.addListener('arquivo', (a) => this.pendente.set(converter(a)));
    effect(
      () => {
        if (this.pendente() && this.conta.id()) untracked(() => this.abrirImportar());
      },
      { injector: this.injector },
    );
    // Abrir o app e entrar na conta também navegam: se elas vencerem, leva de novo.
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.abrirImportar();
    });
  }

  private abrirImportar(): void {
    if (this.pendente() && this.conta.id() && !this.router.url.startsWith('/importar')) void this.router.navigateByUrl('/importar');
  }

  /** Entrega uma vez só. */
  pegar(): File | { erro: string } | null {
    const a = this.pendente();
    this.pendente.set(null);
    return a;
  }
}

function converter(a: ArquivoRecebido): File | { erro: string } {
  if (a.erro === 'grande') return { erro: 'O arquivo compartilhado é grande demais (o limite é 15 MB).' };
  if (a.erro || !a.dados) return { erro: 'Não consegui abrir o arquivo compartilhado. Salve no celular e use "Escolher arquivo".' };
  const bytes = Uint8Array.from(atob(a.dados), (c) => c.charCodeAt(0));
  return new File([bytes], a.nome || 'arquivo compartilhado', { type: a.tipo ?? '' });
}
