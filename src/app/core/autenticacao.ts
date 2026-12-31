import { inject, Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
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
  /** Entra com e-mail e senha (e não com o Google). */
  comSenha: boolean;
}

@Injectable({ providedIn: 'root' })
export class Autenticacao {
  private readonly fb = inject(FIREBASE);

  /** undefined = ainda verificando; null = sem login. */
  readonly usuario = signal<Usuario | null | undefined>(undefined);
  readonly erro = signal<string | null>(null);
  /** E-mail da conta criada com senha que ainda não foi confirmado: até lá, não entra. */
  readonly aConfirmar = signal<string | null>(null);

  /** Resolve quando o estado do login for conhecido. */
  readonly pronto: Promise<void>;

  /** As regras do banco só aceitam e-mail confirmado (o Google já vem confirmado). */
  private aplicar(u: User | null): void {
    const falta = !!u && !u.emailVerified;
    this.aConfirmar.set(falta ? u.email : null);
    this.usuario.set(u && !falta ? paraUsuario(u) : null);
  }

  constructor() {
    this.fb.auth.languageCode = 'pt-BR';
    this.pronto = new Promise((resolver) => {
      onAuthStateChanged(this.fb.auth, (u) => {
        this.aplicar(u);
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

  async entrarComSenha(email: string, senha: string): Promise<void> {
    await this.tentar(async () => {
      await signInWithEmailAndPassword(this.fb.auth, email.trim(), senha);
    });
  }

  /** Cria a conta e manda o e-mail de confirmação. */
  async criarConta(email: string, senha: string): Promise<void> {
    await this.tentar(async () => {
      const r = await createUserWithEmailAndPassword(this.fb.auth, email.trim(), senha);
      await sendEmailVerification(r.user);
    });
  }

  async reenviarConfirmacao(): Promise<boolean> {
    return this.tentar(async () => {
      if (this.fb.auth.currentUser) await sendEmailVerification(this.fb.auth.currentUser);
    });
  }

  /** Confere se o link do e-mail já foi aberto. */
  async conferirConfirmacao(): Promise<boolean> {
    await this.tentar(async () => {
      const u = this.fb.auth.currentUser;
      if (!u) return;
      await reload(u);
      if (!u.emailVerified) return;
      // O token antigo ainda diz "não confirmado", e o banco recusaria.
      await u.getIdToken(true);
      this.aplicar(u);
    });
    return !!this.usuario();
  }

  /** Não diz se a conta existe, para ninguém descobrir quem usa o app. */
  async esqueciSenha(email: string): Promise<boolean> {
    return this.tentar(async () => {
      await sendPasswordResetEmail(this.fb.auth, email.trim()).catch((e: { code?: string }) => {
        if (e.code !== 'auth/user-not-found') throw e;
      });
    });
  }

  /** Pede o login de novo: o Firebase só apaga a conta de quem entrou há pouco. */
  async confirmarIdentidade(senha: string): Promise<boolean> {
    return this.tentar(async () => {
      const u = this.fb.auth.currentUser;
      if (!u?.email) throw new Error('Sem login.');
      if (this.usuario()?.comSenha) {
        await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, senha));
      } else if (Capacitor.isNativePlatform()) {
        const r = await FirebaseAuthentication.signInWithGoogle();
        await reauthenticateWithCredential(u, GoogleAuthProvider.credential(r.credential?.idToken));
      } else {
        await reauthenticateWithPopup(u, new GoogleAuthProvider());
      }
    });
  }

  async apagarLogin(): Promise<void> {
    if (this.fb.auth.currentUser) await deleteUser(this.fb.auth.currentUser);
    if (Capacitor.isNativePlatform()) await FirebaseAuthentication.signOut().catch(() => undefined);
  }

  private async tentar(acao: () => Promise<void>): Promise<boolean> {
    this.erro.set(null);
    try {
      await acao();
      return true;
    } catch (e: unknown) {
      this.erro.set(mensagemDeErro(e));
      return false;
    }
  }

  async sair(): Promise<void> {
    if (Capacitor.isNativePlatform()) await FirebaseAuthentication.signOut().catch(() => undefined);
    await signOut(this.fb.auth);
  }
}

function paraUsuario(u: User): Usuario {
  return { uid: u.uid, nome: u.displayName, email: u.email, foto: u.photoURL, comSenha: !u.providerData.some((p) => p.providerId === 'google.com') };
}

const MENSAGENS: Record<string, string> = {
  'auth/invalid-credential': 'E-mail ou senha não conferem. Se você entrou com o Google antes, use o botão do Google.',
  'auth/wrong-password': 'E-mail ou senha não conferem.',
  'auth/user-not-found': 'E-mail ou senha não conferem.',
  'auth/invalid-email': 'Confira o e-mail digitado.',
  'auth/missing-password': 'Digite a senha.',
  'auth/weak-password': 'Use uma senha com pelo menos 8 caracteres.',
  'auth/password-does-not-meet-requirements': 'Use uma senha mais forte: pelo menos 8 caracteres, com letras e números.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Entre com a senha ou com o Google.',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
  'auth/network-request-failed': 'Sem internet. Conecte e tente de novo.',
  'auth/user-mismatch': 'Você escolheu outra conta do Google. Use a mesma em que está agora.',
  'auth/popup-closed-by-user': 'A janela do Google foi fechada antes de confirmar.',
  'auth/cancelled-popup-request': 'A janela do Google foi fechada antes de confirmar.',
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Libere e tente de novo.',
  'auth/operation-not-allowed': 'O login por e-mail ainda não está disponível. Use o Google.',
};

function mensagemDeErro(e: unknown): string {
  const codigo = (e as { code?: string }).code ?? '';
  if (!MENSAGENS[codigo]) console.error(e);
  return MENSAGENS[codigo] ?? 'Não deu certo. Tente de novo em instantes.';
}
