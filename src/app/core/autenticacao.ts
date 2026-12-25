import { inject, Injectable, signal } from '@angular/core';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { FIREBASE } from './firebase';
import { environment } from '../../environments/environment';

export interface Usuario {
  uid: string;
  nome: string | null;
  email: string | null;
  foto: string | null;
}

@Injectable({ providedIn: 'root' })
export class Autenticacao {
  private readonly fb = inject(FIREBASE);

  /** undefined = ainda verificando; null = sem login. */
  readonly usuario = signal<Usuario | null | undefined>(undefined);
  readonly erro = signal<string | null>(null);

  /** Resolve quando o estado do login for conhecido. */
  readonly pronto: Promise<void>;

  constructor() {
    this.pronto = new Promise((resolver) => {
      onAuthStateChanged(this.fb.auth, (u) => {
        this.usuario.set(u ? paraUsuario(u) : null);
        resolver();
      });
    });
    if (environment.usarEmulador) {
      // Só no emulador: login de teste automático (usado pelos testes de ponta a ponta).
      (window as unknown as Record<string, unknown>)['__entrarComoTeste'] = (email: string) =>
        signInWithCredential(
          this.fb.auth,
          GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })),
        );
    }
  }

  async entrar(): Promise<void> {
    this.erro.set(null);
    const provedor = new GoogleAuthProvider();
    provedor.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(this.fb.auth, provedor);
    } catch (e: unknown) {
      const codigo = (e as { code?: string }).code ?? '';
      if (codigo === 'auth/popup-blocked' || codigo === 'auth/operation-not-supported-in-this-environment') {
        await signInWithRedirect(this.fb.auth, provedor);
        return;
      }
      if (codigo === 'auth/popup-closed-by-user' || codigo === 'auth/cancelled-popup-request') return;
      if (codigo === 'auth/network-request-failed') {
        this.erro.set('Sem internet. O primeiro login em cada aparelho precisa de conexão.');
        return;
      }
      this.erro.set('Não foi possível entrar. Tente de novo.');
      console.error(e);
    }
  }

  async sair(): Promise<void> {
    await signOut(this.fb.auth);
  }
}

function paraUsuario(u: User): Usuario {
  return { uid: u.uid, nome: u.displayName, email: u.email, foto: u.photoURL };
}
