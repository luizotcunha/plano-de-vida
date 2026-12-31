import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Salvar arquivos no aparelho. Na web, baixa pelo navegador. No Android,
 * grava no cache do app e abre o "Compartilhar" (salvar no Drive, enviar...).
 */
@Injectable({ providedIn: 'root' })
export class Arquivos {
  async salvar(nome: string, conteudo: Blob | string, tipo = 'application/octet-stream'): Promise<void> {
    const blob = typeof conteudo === 'string' ? new Blob([conteudo], { type: tipo }) : conteudo;
    if (Capacitor.isNativePlatform()) return this.salvarNativo(nome, blob);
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

  private async salvarNativo(nome: string, blob: Blob): Promise<void> {
    const dados = await paraBase64(blob);
    const arquivo = await Filesystem.writeFile({ path: nome, data: dados, directory: Directory.Cache });
    await Share.share({ title: nome, files: [arquivo.uri] }).catch((e: unknown) => {
      // Fechar a janela de compartilhar não é erro.
      if (!/cancel/i.test(String((e as { message?: string }).message ?? e))) throw e;
    });
  }

  /** Compartilha um texto (Android: menu Compartilhar; web: Web Share ou copia). */
  async compartilharTexto(titulo: string, texto: string): Promise<'compartilhado' | 'copiado' | 'cancelado'> {
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({ title: titulo, text: texto });
        return 'compartilhado';
      }
      if (navigator.share) {
        await navigator.share({ title: titulo, text: texto });
        return 'compartilhado';
      }
    } catch (e: unknown) {
      if (/cancel|abort/i.test(String((e as { message?: string; name?: string }).name ?? '') + String((e as { message?: string }).message ?? e))) return 'cancelado';
    }
    await navigator.clipboard.writeText(texto);
    return 'copiado';
  }

  /** Lê um arquivo escolhido pelo usuário como texto. */
  async lerTexto(arquivo: File): Promise<string> {
    const bytes = await arquivo.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      // Muitos bancos ainda exportam no formato antigo do Windows (acentos).
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }
}

function paraBase64(blob: Blob): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(String(leitor.result).split(',')[1] ?? '');
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsDataURL(blob);
  });
}
