import { inject, Injectable } from '@angular/core';
import { ContaAtiva } from '../core/conta-ativa';
import { Relogio } from '../core/relogio';
import { dadosDeExemplo } from '../dominio';
import { VERSAO_DADOS } from './colecoes';
import { Dados } from './dados';

/** Experimentar o app com uma conta fictícia: só na memória, some ao sair ou recarregar. */
@Injectable({ providedIn: 'root' })
export class Exemplo {
  private readonly dados = inject(Dados);
  private readonly relogio = inject(Relogio);
  readonly aberto = inject(ContaAtiva).exemplo.asReadonly();

  abrir(): void {
    this.dados.abrirExemplo(dadosDeExemplo(this.relogio.hoje(), VERSAO_DADOS));
  }
  fechar(): void {
    this.dados.fecharExemplo();
  }
}
