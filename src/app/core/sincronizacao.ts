import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { waitForPendingWrites } from 'firebase/firestore';
import { FIREBASE } from './firebase';

export type EstadoSincronizacao = 'sincronizado' | 'pendente' | 'offline';

/**
 * Estado da sincronização mostrado na tela (seção 7):
 * "sem internet", "pendente de envio" ou "sincronizado".
 */
@Injectable({ providedIn: 'root' })
export class Sincronizacao {
  private readonly fb = inject(FIREBASE);
  readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  /** Há gravações locais ainda não confirmadas pelo servidor. */
  readonly pendente = signal(false);
  /** Erros de gravação (ex.: recusada pelas regras). */
  readonly erros = signal<string[]>([]);

  readonly estado = computed<EstadoSincronizacao>(() =>
    !this.online() ? 'offline' : this.pendente() ? 'pendente' : 'sincronizado',
  );

  private geracao = 0;

  constructor() {
    const atualizar = () => this.online.set(navigator.onLine);
    window.addEventListener('online', atualizar);
    window.addEventListener('offline', atualizar);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', atualizar);
      window.removeEventListener('offline', atualizar);
    });
  }

  /**
   * Marca que há envio pendente e acompanha até o servidor confirmar.
   * Não bloqueia a tela: a promessa só termina com o servidor.
   */
  acompanharPendencias(): void {
    const minha = ++this.geracao;
    this.pendente.set(true);
    waitForPendingWrites(this.fb.db)
      .then(() => {
        if (minha === this.geracao) this.pendente.set(false);
      })
      .catch(() => {
        // usuário saiu ou o app foi encerrado; nada a fazer
      });
  }

  registrarErro(mensagem: string): void {
    this.erros.update((lista) => [...lista.slice(-9), mensagem]);
  }

  limparErros(): void {
    this.erros.set([]);
  }
}
