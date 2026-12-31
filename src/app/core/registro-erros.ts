import { ErrorHandler, Injectable } from '@angular/core';
import { gravarLocal, lerLocal } from './armazenamento-local';

interface ErroGuardado {
  quando: string;
  tela: string;
  mensagem: string;
}
const CHAVE = 'erros-recentes';
const MAXIMO = 5;

/** Guarda os últimos erros só neste aparelho; vão junto de um relato se a pessoa quiser. */
@Injectable({ providedIn: 'root' })
export class RegistroErros extends ErrorHandler {
  override handleError(erro: unknown): void {
    super.handleError(erro);
    const e = erro as { message?: string } | null;
    const novo: ErroGuardado = {
      quando: new Date().toISOString(),
      tela: location.pathname.replace(/\/lancar\/.+/, '/lancar/...'),
      mensagem: String(e?.message ?? erro).slice(0, 300),
    };
    gravarLocal(CHAVE, [novo, ...(lerLocal<ErroGuardado[]>(CHAVE) ?? [])].slice(0, MAXIMO));
  }

  /** Texto para acompanhar um relato. */
  resumo(): string {
    return (lerLocal<ErroGuardado[]>(CHAVE) ?? []).map((e) => `${e.quando} ${e.tela}: ${e.mensagem}`).join('\n');
  }
}
