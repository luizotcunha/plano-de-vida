import { computed, Injectable, signal } from '@angular/core';

export interface Andamento {
  texto: string;
  /** Com partes contáveis, mostra "4 de 10" e a barra. */
  feitas?: number;
  total?: number;
}

/** O que o app está fazendo agora e pode demorar (aviso no canto da tela). */
@Injectable({ providedIn: 'root' })
export class Atividade {
  private readonly lista = signal<readonly { texto: string }[]>([]);
  /** A mais recente. */
  readonly atual = computed<Andamento | null>(() => this.lista().at(-1) ?? null);

  /** Começa uma atividade; chamar o retorno quando ela terminar. */
  iniciar(texto: string): () => void {
    const item = { texto };
    this.lista.update((l) => [...l, item]);
    return () => this.lista.update((l) => l.filter((x) => x !== item));
  }

  async durante<T>(texto: string, fazer: () => Promise<T>): Promise<T> {
    const fim = this.iniciar(texto);
    try {
      return await fazer();
    } finally {
      fim();
    }
  }
}
