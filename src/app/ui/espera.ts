import { DestroyRef, effect, inject, signal, Signal, untracked } from '@angular/core';

/** Espera menor que isto não aparece. */
const ATRASO_MS = 200;
/** Depois de aparecer, fica pelo menos isto (para não piscar). */
const MINIMO_MS = 400;

/**
 * Versão "calma" de um sinal de espera (null = nada em andamento): só
 * aparece se demorar e, quando aparece, não some num piscar.
 * Usar em contexto de injeção (campo de classe).
 */
export function esperaVisivel<T>(fonte: Signal<T | null>): Signal<T | null> {
  const visivel = signal<T | null>(null);
  let desde = 0;
  let aparecer: ReturnType<typeof setTimeout> | undefined;
  let sumir: ReturnType<typeof setTimeout> | undefined;
  const cancelar = () => {
    clearTimeout(aparecer);
    clearTimeout(sumir);
    aparecer = sumir = undefined;
  };
  effect(() => {
    const valor = fonte();
    untracked(() => {
      if (valor !== null) {
        clearTimeout(sumir);
        sumir = undefined;
        if (visivel() !== null) visivel.set(valor);
        else
          aparecer ??= setTimeout(() => {
            aparecer = undefined;
            desde = performance.now();
            visivel.set(fonte());
          }, ATRASO_MS);
        return;
      }
      clearTimeout(aparecer);
      aparecer = undefined;
      if (visivel() !== null) sumir ??= setTimeout(() => {
        sumir = undefined;
        visivel.set(null);
      }, Math.max(0, MINIMO_MS - (performance.now() - desde)));
    });
  });
  inject(DestroyRef).onDestroy(cancelar);
  return visivel.asReadonly();
}
