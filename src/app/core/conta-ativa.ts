import { computed, inject, Injectable, linkedSignal, Signal, signal } from '@angular/core';
import { gravarLocal, lerLocal } from './armazenamento-local';
import { Autenticacao } from './autenticacao';

/** De quem são os dados na tela: a conta que entrou ou o exemplo. */
@Injectable({ providedIn: 'root' })
export class ContaAtiva {
  private readonly auth = inject(Autenticacao);
  /** Dados de exemplo: ficam só na memória, nada vai para o servidor. */
  readonly exemplo = signal(false);
  readonly id = computed(() => (this.exemplo() ? 'exemplo' : (this.auth.usuario()?.uid ?? null)));
}

export interface PreferenciaLocal<T> {
  valor: Signal<T>;
  gravar: (v: T) => void;
}

/**
 * Preferência guardada neste aparelho, separada por conta. Até a 1.22 era uma só
 * para todas: a primeira conta que abrir fica com ela. Usar em contexto de injeção.
 */
export function preferenciaPorConta<T>(chave: string, padrao: T): PreferenciaLocal<T> {
  const conta = inject(ContaAtiva);
  const valor = linkedSignal<string | null, T>({ source: conta.id, computation: (id) => (id ? lerDaConta(chave, id, padrao) : padrao) });
  return {
    valor: valor.asReadonly(),
    gravar: (v) => {
      valor.set(v);
      const id = conta.id();
      if (id && id !== 'exemplo') gravarLocal(`${chave}:${id}`, v);
    },
  };
}

function lerDaConta<T>(chave: string, id: string, padrao: T): T {
  if (id === 'exemplo') return padrao;
  const daConta = lerLocal<T>(`${chave}:${id}`);
  if (daConta !== null) return daConta;
  const antiga = lerLocal<T>(chave);
  if (antiga === null) return padrao;
  gravarLocal(`${chave}:${id}`, antiga);
  try {
    localStorage.removeItem(chave);
  } catch {
    // sem armazenamento local
  }
  return antiga;
}
