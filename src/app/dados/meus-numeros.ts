import { computed, inject, Injectable, signal } from '@angular/core';
import { gravarLocal, lerLocal } from '../core/armazenamento-local';
import { Relogio } from '../core/relogio';
import { mesTipico } from '../dominio';
import { Dados } from './dados';

const CHAVE = 'meus-numeros-ajustes';

/** O mês típico da pessoa, com os valores que ela corrigiu (guardados neste aparelho). */
@Injectable({ providedIn: 'root' })
export class MeusNumeros {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly ajustes = signal<Record<string, number>>(lerLocal<Record<string, number>>(CHAVE) ?? {});
  readonly temAjustes = computed(() => Object.keys(this.ajustes()).length > 0);

  /** Null enquanto não há um mês anterior com gastos. */
  readonly tipico = computed(() => {
    const hoje = this.relogio.hoje();
    return mesTipico({
      hoje,
      inicioUso: this.dados.perfil()?.inicioUso ?? hoje,
      categorias: this.dados.categorias(),
      contas: this.dados.contas(),
      lancamentos: this.dados.lancamentos(),
      pagamentos: this.dados.pagamentosFatura(),
      recorrencias: this.dados.recorrencias(),
      ajustes: this.ajustes(),
    });
  });

  /** null volta ao valor calculado. */
  ajustar(chave: string, valor: number | null): void {
    this.ajustes.update((a) => {
      const novo = { ...a };
      if (valor === null) delete novo[chave || '-'];
      else novo[chave || '-'] = valor;
      return novo;
    });
    gravarLocal(CHAVE, this.ajustes());
  }
  limpar(): void {
    this.ajustes.set({});
    gravarLocal(CHAVE, {});
  }
}
