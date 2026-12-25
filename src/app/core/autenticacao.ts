import { inject, Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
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
    if (Capacitor.isNativePlatform()) return this.entrarNativo();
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

  /** Android: login Google nativo e a credencial repassada ao SDK web. */
  private async entrarNativo(): Promise<void> {
    try {
      const r = await FirebaseAuthentication.signInWithGoogle();
      const idToken = r.credential?.idToken;
      if (!idToken) throw new Error('Login sem credencial do Google.');
      await signInWithCredential(this.fb.auth, GoogleAuthProvider.credential(idToken));
    } catch (e: unknown) {
      const msg = String((e as { message?: string }).message ?? e);
      if (/cancel/i.test(msg)) return;
      this.erro.set(
        /network|internet|offline/i.test(msg)
          ? 'Sem internet. O primeiro login em cada aparelho precisa de conexão.'
          : 'Não foi possível entrar. Tente de novo.',
      );
      console.error(e);
    }
  }

  async sair(): Promise<void> {
    if (Capacitor.isNativePlatform()) await FirebaseAuthentication.signOut().catch(() => undefined);
    await signOut(this.fb.auth);
  }
}

function paraUsuario(u: User): Usuario {
  return { uid: u.uid, nome: u.displayName, email: u.email, foto: u.photoURL };
}
