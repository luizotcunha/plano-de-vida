import { Injectable } from '@angular/core';

/**
 * Salvar arquivos no aparelho. Na web, baixa pelo navegador.
 * No Android (Etapa 5) será trocado por Filesystem + Share do Capacitor.
 */
@Injectable({ providedIn: 'root' })
export class Arquivos {
  async salvar(nome: string, conteudo: Blob | string, tipo = 'application/octet-stream'): Promise<void> {
    const blob = typeof conteudo === 'string' ? new Blob([conteudo], { type: tipo }) : conteudo;
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = nome;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  }

  /** Lê um arquivo escolhido pelo usuário como texto. */
  lerTexto(arquivo: File): Promise<string> {
    return arquivo.text();
  }
}
