import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { collection, getDocsFromServer, Timestamp } from 'firebase/firestore';
import { Autenticacao } from '../../core/autenticacao';
import { FIREBASE } from '../../core/firebase';
import { esperaVisivel } from '../../ui/espera';
import { Relogio } from '../../core/relogio';
import { ListaRelatos } from './lista-relatos';

interface Ficha {
  uid: string;
  email: string;
  nome: string | null;
  plataforma: 'web' | 'android';
  versao: string;
  primeiroAcesso: Date | null;
  ultimoAcesso: Date | null;
  ultimaAlteracao: Date | null;
}

/**
 * Quem usa o app (só o dono; garantido pelas regras do Firestore).
 * Mostra só a ficha de uso; os dados financeiros de cada pessoa continuam fechados.
 */
@Component({
  selector: 'app-usuarios',
  imports: [MatButtonModule, MatIconModule, ListaRelatos],
  template: `
    <p class="ajuda">
      Qualquer pessoa pode criar uma conta e usar o app, cada uma com os próprios dados. Aqui aparecem só as contas e quando
      usaram; os dados financeiros não aparecem no app, nem para você (só pelo console do Firebase, que você administra). As datas são atualizadas no máximo a cada hora
      (acesso) e a cada 10 minutos (alteração).
    </p>
    <div class="topo">
      @if (fichas().length) {
        <div class="numeros">
          <div class="numero"><strong>{{ fichas().length }}</strong><span>contas</span></div>
          <div class="numero"><strong>{{ ativos7() }}</strong><span>ativas nos últimos 7 dias</span></div>
        </div>
      }
      <button mat-stroked-button (click)="carregar()" [disabled]="carregando()">@if (atualizando()) { <span class="giro" aria-hidden="true"></span> } @else { <mat-icon>refresh</mat-icon> } {{ atualizando() ? 'Atualizando…' : 'Atualizar' }}</button>
    </div>
    @if (erro(); as e) { <p class="erro" role="alert">{{ e }}</p> }
    @if (!fichas().length && atualizando()) {
      <ul class="lista" aria-busy="true" aria-label="Carregando contas">
        @for (i of [1, 2, 3]; track i) {
          <li class="ficha"><span class="esqueleto" style="width: 40px; height: 40px; border-radius: 50%"></span><div class="texto"><span class="esqueleto" style="height: 14px; width: 60%"></span><span class="esqueleto" style="height: 12px; width: 40%"></span></div><span class="esqueleto" style="height: 32px; width: 160px"></span></li>
        }
      </ul>
    } @else if (fichas().length || (!carregando() && !erro())) {
      <ul class="lista" aria-label="Contas">
        @for (f of fichas(); track f.uid) {
          <li class="ficha">
            <span class="avatar" aria-hidden="true">{{ inicial(f) }}</span>
            <div class="texto">
              <strong>{{ f.nome || f.email }}@if (f.uid === meuUid()) { <span class="voce">você</span> }</strong>
              @if (f.nome) { <span class="sub">{{ f.email }}</span> }
              <span class="sub">
                <mat-icon class="mini" aria-hidden="true">{{ f.plataforma === 'android' ? 'smartphone' : 'language' }}</mat-icon>
                {{ f.plataforma === 'android' ? 'App Android' : 'Site' }} · versão {{ f.versao }}@if (f.primeiroAcesso) { · desde {{ data(f.primeiroAcesso) }} }
              </span>
            </div>
            <dl class="datas">
              <div><dt>Último acesso</dt><dd>{{ relativo(f.ultimoAcesso) }}</dd></div>
              <div><dt>Última alteração</dt><dd>{{ relativo(f.ultimaAlteracao) }}</dd></div>
            </dl>
          </li>
        } @empty {
          <li class="sub">Ninguém registrado ainda.</li>
        }
      </ul>
    }
    <app-lista-relatos />
  `,
  styles: `
    .ajuda { color: var(--mat-sys-on-surface-variant); margin-top: 0; max-width: 760px; }
    .topo { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
    .numeros { display: flex; gap: 12px; flex-wrap: wrap; }
    .numero { display: flex; flex-direction: column; padding: 10px 16px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
    .numero strong { font: var(--mat-sys-headline-small); }
    .numero span, .sub { font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .lista { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; max-width: 960px; }
    .ficha { display: grid; grid-template-columns: auto 1fr auto; gap: 12px; align-items: center; padding: 12px 16px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
    .avatar { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); font: var(--mat-sys-title-medium); }
    .texto { display: flex; flex-direction: column; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
    .voce { margin-left: 8px; padding: 1px 8px; border-radius: 999px; background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); font: var(--mat-sys-label-small); }
    .mini { font-size: 14px; width: 14px; height: 14px; vertical-align: -2px; }
    .datas { display: flex; gap: 16px; margin: 0; }
    .datas div { display: flex; flex-direction: column; }
    dt { font: var(--mat-sys-label-small); color: var(--mat-sys-on-surface-variant); }
    dd { margin: 0; font: var(--mat-sys-body-medium); white-space: nowrap; }
    .erro { color: var(--mat-sys-error); }
    @media (max-width: 599px) { .ficha { grid-template-columns: auto 1fr; } .datas { grid-column: 1 / -1; } }
  `,
})
export class Usuarios implements OnInit {
  private readonly fb = inject(FIREBASE);
  private readonly auth = inject(Autenticacao);
  private readonly relogio = inject(Relogio);

  protected readonly fichas = signal<Ficha[]>([]);
  protected readonly carregando = signal(true);
  /** Só aparece se demorar; ao atualizar, a lista anterior continua na tela. */
  protected readonly atualizando = esperaVisivel(computed(() => (this.carregando() ? true : null)));
  protected readonly erro = signal<string | null>(null);
  protected readonly meuUid = computed(() => this.auth.usuario()?.uid);
  protected readonly ativos7 = computed(() => {
    const limite = this.agora() - 7 * 86400000;
    return this.fichas().filter((f) => (f.ultimoAcesso?.getTime() ?? 0) >= limite).length;
  });

  ngOnInit(): void {
    void this.carregar();
  }

  protected async carregar(): Promise<void> {
    this.carregando.set(true);
    try {
      const r = await getDocsFromServer(collection(this.fb.db, 'diretorio'));
      const data = (v: unknown) => (v instanceof Timestamp ? v.toDate() : null);
      this.fichas.set(
        r.docs
          .map((d) => ({
            uid: d.id,
            email: String(d.get('email') ?? ''),
            nome: (d.get('nome') as string | null) ?? null,
            plataforma: d.get('plataforma') === 'android' ? ('android' as const) : ('web' as const),
            versao: String(d.get('versao') ?? ''),
            primeiroAcesso: data(d.get('primeiroAcesso')),
            ultimoAcesso: data(d.get('ultimoAcesso')),
            ultimaAlteracao: data(d.get('ultimaAlteracao')),
          }))
          .sort((a, b) => (b.ultimoAcesso?.getTime() ?? 0) - (a.ultimoAcesso?.getTime() ?? 0)),
      );
      this.erro.set(null);
    } catch {
      this.erro.set('Sem internet: esta lista precisa de conexão.');
    } finally {
      this.carregando.set(false);
    }
  }

  private agora(): number {
    return new Date(this.relogio.agoraISO()).getTime();
  }

  protected inicial(f: Ficha): string {
    return (f.nome || f.email).trim().charAt(0).toUpperCase() || '?';
  }

  protected data(d: Date): string {
    return d.toLocaleDateString('pt-BR');
  }

  protected relativo(d: Date | null): string {
    if (!d) return '—';
    const min = Math.max(0, Math.round((this.agora() - d.getTime()) / 60000));
    if (min < 2) return 'agora';
    if (min < 60) return `há ${min} min`;
    const h = Math.round(min / 60);
    if (h < 24) return `há ${h} h`;
    const dias = Math.round(h / 24);
    if (dias < 30) return dias === 1 ? 'ontem' : `há ${dias} dias`;
    return d.toLocaleDateString('pt-BR');
  }
}
