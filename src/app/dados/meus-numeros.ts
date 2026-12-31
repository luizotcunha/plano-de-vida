import { computed, inject, Injectable } from '@angular/core';
import { preferenciaPorConta } from '../core/conta-ativa';
import { Relogio } from '../core/relogio';
import { mesTipico } from '../dominio';
import { Dados } from './dados';

const CHAVE = 'meus-numeros-ajustes';

/** O mês típico da pessoa, com os valores que ela corrigiu (guardados neste aparelho). */
@Injectable({ providedIn: 'root' })
export class MeusNumeros {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  private readonly preferencia = preferenciaPorConta<Record<string, number>>(CHAVE, {});
  private readonly ajustes = this.preferencia.valor;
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
    const novo = { ...this.ajustes() };
    if (valor === null) delete novo[chave || '-'];
    else novo[chave || '-'] = valor;
    this.preferencia.gravar(novo);
  }
  limpar(): void {
    this.preferencia.gravar({});
  }
}
