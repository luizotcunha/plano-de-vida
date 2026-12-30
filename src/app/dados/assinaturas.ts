import { computed, inject, Injectable, signal } from '@angular/core';
import { gravarLocal, lerLocal } from '../core/armazenamento-local';
import { Relogio } from '../core/relogio';
import { detectarAssinaturas } from '../dominio';
import { Dados } from './dados';

const CHAVE = 'assinaturas-ignoradas';

/** Cobranças que parecem mensais e ainda não são recorrentes. */
@Injectable({ providedIn: 'root' })
export class Assinaturas {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  /** "Não é mensal" (neste aparelho). */
  private readonly ignoradas = signal<string[]>(lerLocal<string[]>(CHAVE) ?? []);

  readonly lista = computed(() => {
    const ignoradas = new Set(this.ignoradas());
    return detectarAssinaturas({
      hoje: this.relogio.hoje(),
      categorias: this.dados.categorias(),
      contas: this.dados.contas(),
      lancamentos: this.dados.lancamentos(),
      pagamentos: this.dados.pagamentosFatura(),
      recorrencias: this.dados.recorrencias(),
    }).filter((s) => !ignoradas.has(s.chave));
  });
  readonly total = computed(() => this.lista().reduce((s, x) => s + x.valor, 0));

  ignorar(chave: string): void {
    this.ignoradas.update((l) => [...l, chave]);
    gravarLocal(CHAVE, this.ignoradas());
  }
  desfazer(chave: string): void {
    this.ignoradas.update((l) => l.filter((x) => x !== chave));
    gravarLocal(CHAVE, this.ignoradas());
  }
}
