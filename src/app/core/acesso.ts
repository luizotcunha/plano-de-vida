import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { doc, getDocFromServer } from 'firebase/firestore';
import { environment } from '../../environments/environment';
import { Autenticacao } from './autenticacao';
import { FIREBASE } from './firebase';

export type EstadoAcesso = 'liberado' | 'semConvite' | 'semInternet';

const CHAVE = (uid: string) => `plano-de-vida:acesso:${uid}`;

/**
 * Quem pode usar o app: o dono e os e-mails convidados (acesso/{email}).
 * Quem garante são as regras do Firestore; aqui só decide qual tela mostrar.
 * Depois do primeiro acesso confirmado, entra na hora (inclusive offline) e
 * confere em segundo plano se o convite continua valendo.
 */
@Injectable({ providedIn: 'root' })
export class Acesso {
  private readonly fb = inject(FIREBASE);
  private readonly auth = inject(Autenticacao);
  private readonly router = inject(Router);

  readonly estado = signal<EstadoAcesso | null>(null);

  readonly ehDono = computed(() => {
    const u = this.auth.usuario();
    if (!u) return false;
    const d = environment.dono;
    return (!!d.uid && u.uid === d.uid) || (!!d.email && u.email === d.email);
  });

  /** Para a guarda: true se pode entrar. */
  async verificar(): Promise<boolean> {
    const u = this.auth.usuario();
    if (!u) return false;
    if (this.ehDono()) return this.definir('liberado');
    if (lerMarca(u.uid)) {
      void this.conferirEmSegundoPlano(u.uid);
      return this.definir('liberado');
    }
    const r = await this.consultar();
    if (r === 'liberado') gravarMarca(u.uid, true);
    return this.definir(r);
  }

  /** Consulta o convite no servidor. */
  private async consultar(): Promise<EstadoAcesso> {
    const email = this.auth.usuario()?.email?.trim().toLowerCase();
    if (!email) return 'semConvite';
    try {
      const d = await getDocFromServer(doc(this.fb.db, 'acesso', email));
      return d.exists() ? 'liberado' : 'semConvite';
    } catch (e: unknown) {
      return (e as { code?: string }).code === 'permission-denied' ? 'semConvite' : 'semInternet';
    }
  }

  private async conferirEmSegundoPlano(uid: string): Promise<void> {
    const r = await this.consultar();
    if (r !== 'semConvite' || this.auth.usuario()?.uid !== uid) return;
    gravarMarca(uid, false);
    this.estado.set('semConvite');
    await this.router.navigateByUrl('/sem-acesso');
  }

  private definir(e: EstadoAcesso): boolean {
    this.estado.set(e);
    return e === 'liberado';
  }
}

function lerMarca(uid: string): boolean {
  try {
    return localStorage.getItem(CHAVE(uid)) === '1';
  } catch {
    return false;
  }
}

function gravarMarca(uid: string, ok: boolean): void {
  try {
    if (ok) localStorage.setItem(CHAVE(uid), '1');
    else localStorage.removeItem(CHAVE(uid));
  } catch {
    // sem armazenamento: confere a cada abertura
  }
}
