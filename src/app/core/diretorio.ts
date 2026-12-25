import { computed, inject, Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { environment } from '../../environments/environment';
import { VERSAO_APP } from '../versao';
import { Autenticacao } from './autenticacao';
import { FIREBASE } from './firebase';

const ACESSO_A_CADA = 60 * 60 * 1000;
const ALTERACAO_A_CADA = 10 * 60 * 1000;
const chave = (tipo: string, uid: string) => `plano-de-vida:diretorio:${tipo}:${uid}`;

/**
 * Ficha de uso em diretorio/{uid}: e-mail, nome, aparelho, versão e datas de
 * acesso/alteração. Só o dono lista as fichas (regras do Firestore); os dados
 * financeiros nunca entram aqui.
 *
 * Para gastar pouco da cota grátis: no máximo 1 gravação por hora para o acesso
 * e 1 a cada 10 minutos para "última alteração", por aparelho.
 */
@Injectable({ providedIn: 'root' })
export class Diretorio {
  private readonly fb = inject(FIREBASE);
  private readonly auth = inject(Autenticacao);
  private criada = new Set<string>();

  readonly ehDono = computed(() => {
    const u = this.auth.usuario();
    if (!u) return false;
    const d = environment.dono;
    return (!!d.uid && u.uid === d.uid) || (!!d.email && u.email === d.email);
  });

  /** Ao abrir o app. */
  registrarAcesso(): void {
    void this.registrar(false);
  }

  /** Depois de cada gravação de dados. */
  registrarAlteracao(): void {
    void this.registrar(true);
  }

  private async registrar(alteracao: boolean): Promise<void> {
    const u = this.auth.usuario();
    if (!u?.email) return;
    const agora = Date.now();
    const ultimo = numero(ler(chave(alteracao ? 'alteracao' : 'acesso', u.uid)));
    if (ultimo !== null && agora - ultimo < (alteracao ? ALTERACAO_A_CADA : ACESSO_A_CADA) && agora >= ultimo) return;
    gravar(chave(alteracao ? 'alteracao' : 'acesso', u.uid), String(agora));
    if (alteracao) gravar(chave('acesso', u.uid), String(agora));
    const ref = doc(this.fb.db, 'diretorio', u.uid);
    try {
      const dados: Record<string, unknown> = {
        email: u.email,
        nome: u.nome?.slice(0, 80) ?? null,
        plataforma: Capacitor.isNativePlatform() ? 'android' : 'web',
        versao: VERSAO_APP,
        ultimoAcesso: serverTimestamp(),
      };
      if (alteracao) dados['ultimaAlteracao'] = serverTimestamp();
      if (!this.criada.has(u.uid) && !(await getDoc(ref)).exists()) dados['primeiroAcesso'] = serverTimestamp();
      this.criada.add(u.uid);
      await setDoc(ref, dados, { merge: true });
    } catch {
      // Sem internet na primeira vez (não dá para saber se a ficha existe): tenta na próxima.
      gravar(chave(alteracao ? 'alteracao' : 'acesso', u.uid), '0');
    }
  }
}

function ler(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function gravar(k: string, v: string): void {
  try {
    localStorage.setItem(k, v);
  } catch {
    // sem armazenamento
  }
}
function numero(v: string | null): number | null {
  const n = v === null ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
}
