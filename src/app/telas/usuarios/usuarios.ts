import { Component, inject, OnInit, signal } from '@angular/core';
import { form, FormField, maxLength, pattern, required, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { collection, deleteDoc, doc, getDocsFromServer, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { Arquivos } from '../../core/arquivos';
import { Autenticacao } from '../../core/autenticacao';
import { FIREBASE } from '../../core/firebase';
import { Dialogos } from '../../ui/dialogo';

interface Convite {
  email: string;
  nome: string | null;
  convidadoEm: Date | null;
}

const SITE = 'https://plano-de-vida-luizin.web.app';

/** Convites: quem pode usar o app (só o dono vê). Precisa de internet. */
@Component({
  selector: 'app-usuarios',
  imports: [FormField, MatButtonModule, MatIconModule, MatInputModule],
  template: `
    <p class="ajuda">
      Cada pessoa liberada entra com a própria conta Google e tem os <strong>próprios dados, separados</strong>.
      Ninguém vê os dados de outro, nem você. Remover o acesso não apaga os dados da pessoa.
    </p>

    <form class="novo" (submit)="adicionar($event)">
      <mat-form-field subscriptSizing="dynamic">
        <mat-label>E-mail da conta Google</mat-label>
        <input matInput type="email" inputmode="email" autocomplete="off" [formField]="f.email" />
        @if (f.email().touched() && f.email().invalid()) { <mat-error>Informe um e-mail válido.</mat-error> }
      </mat-form-field>
      <mat-form-field subscriptSizing="dynamic">
        <mat-label>Nome (opcional)</mat-label>
        <input matInput [formField]="f.nome" />
      </mat-form-field>
      <button mat-flat-button type="submit" [disabled]="salvando()"><mat-icon>person_add</mat-icon> Liberar acesso</button>
    </form>
    @if (erro(); as e) { <p class="erro" role="alert">{{ e }}</p> }

    <section class="bloco">
      <h2>Com acesso</h2>
      <div class="linha">
        <mat-icon aria-hidden="true">shield_person</mat-icon>
        <span class="texto"><strong>{{ auth.usuario()?.email }}</strong><span class="sub">Você (administra os acessos)</span></span>
      </div>
      @if (carregando()) {
        <p class="sub">Carregando…</p>
      } @else {
        @for (c of convites(); track c.email) {
          <div class="linha">
            <mat-icon aria-hidden="true">person</mat-icon>
            <span class="texto"><strong>{{ c.nome || c.email }}</strong>@if (c.nome) { <span class="sub">{{ c.email }}</span> }</span>
            <button mat-icon-button (click)="enviarConvite(c)" [attr.aria-label]="'Enviar convite para ' + c.email"><mat-icon>share</mat-icon></button>
            <button mat-icon-button (click)="remover(c)" [attr.aria-label]="'Remover acesso de ' + c.email"><mat-icon>person_remove</mat-icon></button>
          </div>
        } @empty {
          <p class="sub">Ninguém além de você ainda.</p>
        }
      }
    </section>
  `,
  styles: `
    .ajuda { color: var(--mat-sys-on-surface-variant); margin-top: 0; max-width: 720px; }
    .novo { display: grid; gap: 8px 12px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); align-items: center; margin-bottom: 16px; }
    .bloco { padding: 16px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); max-width: 720px; }
    .bloco h2 { margin: 0 0 8px; font: var(--mat-sys-title-medium); }
    .linha { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--mat-sys-outline-variant); }
    .linha:last-child { border-bottom: 0; }
    .texto { flex: 1; display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
    .sub { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .erro { color: var(--mat-sys-error); }
  `,
})
export class Usuarios implements OnInit {
  private readonly fb = inject(FIREBASE);
  protected readonly auth = inject(Autenticacao);
  private readonly dialogos = inject(Dialogos);
  private readonly snack = inject(MatSnackBar);
  private readonly arquivos = inject(Arquivos);

  protected readonly convites = signal<Convite[]>([]);
  protected readonly carregando = signal(true);
  protected readonly salvando = signal(false);
  protected readonly erro = signal<string | null>(null);

  private readonly modelo = signal({ email: '', nome: '' });
  protected readonly f = form(this.modelo, (s) => {
    required(s.email);
    pattern(s.email, /^\s*[^@/\s]{1,64}@[^@/\s]+\.[^@/\s]+\s*$/);
    maxLength(s.nome, 80);
  });

  ngOnInit(): void {
    void this.carregar();
  }

  private async carregar(): Promise<void> {
    this.carregando.set(true);
    try {
      const r = await getDocsFromServer(collection(this.fb.db, 'acesso'));
      this.convites.set(
        r.docs
          .map((d) => ({
            email: d.id,
            nome: (d.get('nome') as string | null) ?? null,
            convidadoEm: (d.get('convidadoEm') as Timestamp | null)?.toDate() ?? null,
          }))
          .sort((a, b) => (a.nome || a.email).localeCompare(b.nome || b.email, 'pt-BR')),
      );
      this.erro.set(null);
    } catch {
      this.erro.set('Sem internet: a lista de acessos precisa de conexão.');
    } finally {
      this.carregando.set(false);
    }
  }

  protected adicionar(ev: Event): void {
    ev.preventDefault();
    void submit(this.f, async () => {
      const email = this.modelo().email.trim().toLowerCase();
      const nome = this.modelo().nome.trim() || null;
      if (email === this.auth.usuario()?.email?.toLowerCase()) {
        this.erro.set('Esse é o seu e-mail; você já tem acesso.');
        return;
      }
      this.salvando.set(true);
      try {
        await comPrazo(setDoc(doc(this.fb.db, 'acesso', email), { nome, convidadoEm: serverTimestamp() }));
        this.modelo.set({ email: '', nome: '' });
        this.f().reset();
        await this.carregar();
        const c = this.convites().find((x) => x.email === email);
        const ref = this.snack.open(`Acesso liberado para ${email}.`, 'Enviar convite', { duration: 8000 });
        ref.onAction().subscribe(() => c && void this.enviarConvite(c));
      } catch {
        this.erro.set('Não foi possível liberar agora. Confira a internet e tente de novo.');
      } finally {
        this.salvando.set(false);
      }
    });
  }

  protected async remover(c: Convite): Promise<void> {
    const ok = await this.dialogos.confirmar(
      'Remover acesso?',
      `${c.nome || c.email} não vai mais conseguir abrir o app. Os dados dessa pessoa não são apagados; se liberar de novo, ela volta a vê-los.`,
      'Remover',
      true,
    );
    if (!ok) return;
    try {
      await comPrazo(deleteDoc(doc(this.fb.db, 'acesso', c.email)));
      await this.carregar();
    } catch {
      this.erro.set('Não foi possível remover agora. Confira a internet e tente de novo.');
    }
  }

  /** Mensagem pronta com os links do site e do app Android. */
  protected async enviarConvite(c: Convite): Promise<void> {
    const texto =
      `Liberei seu acesso ao Plano de Vida, um app de finanças pessoais. ` +
      `Entre com a conta Google ${c.email}.\n\n` +
      `Abra ${SITE} (no celular, dá para instalar pelo menu do navegador: "Instalar app" ou "Adicionar à tela inicial").`;
    const r = await this.arquivos.compartilharTexto('Convite para o Plano de Vida', texto);
    if (r === 'copiado') this.snack.open('Convite copiado. Cole numa mensagem.', undefined, { duration: 4000 });
  }
}

/** setDoc/deleteDoc só terminam com o servidor; sem internet, desiste em 15 s. */
function comPrazo<T>(p: Promise<T>): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rejeitar) => setTimeout(() => rejeitar(new Error('prazo')), 15000))]);
}
