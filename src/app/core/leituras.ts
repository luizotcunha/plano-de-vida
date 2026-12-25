import { Injectable, signal } from '@angular/core';
import { gravarLocal, lerLocal } from './armazenamento-local';
import { dataLocal } from '../dominio';

/** Limite diário de leituras do plano Spark. */
export const LIMITE_LEITURAS_DIA = 50000;

/**
 * Contador aproximado de leituras feitas no servidor hoje, neste
 * aparelho (para acompanhar a cota gratuita).
 */
@Injectable({ providedIn: 'root' })
export class ContadorLeituras {
  private readonly chave = 'leituras-dia';
  readonly hoje = signal(this.carregar());

  registrar(quantidade: number): void {
    if (quantidade <= 0) return;
    const dia = dataLocal(new Date());
    const atual = lerLocal<{ dia: string; total: number }>(this.chave);
    const total = (atual?.dia === dia ? atual.total : 0) + quantidade;
    gravarLocal(this.chave, { dia, total });
    this.hoje.set(total);
  }

  private carregar(): number {
    const atual = lerLocal<{ dia: string; total: number }>(this.chave);
    return atual?.dia === dataLocal(new Date()) ? atual.total : 0;
  }
}
