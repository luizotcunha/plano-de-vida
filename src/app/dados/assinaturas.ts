import { computed, inject, Injectable } from '@angular/core';
import { preferenciaPorConta } from '../core/conta-ativa';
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
  private readonly preferencia = preferenciaPorConta<string[]>(CHAVE, []);
  private readonly ignoradas = this.preferencia.valor;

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
    this.preferencia.gravar([...this.ignoradas(), chave]);
  }
  desfazer(chave: string): void {
    this.preferencia.gravar(this.ignoradas().filter((x) => x !== chave));
  }
}
