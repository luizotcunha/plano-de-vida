import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Relato, Relatos } from '../../core/relatos';

/** Relatos recebidos (só o dono; garantido pelas regras do Firestore). */
@Component({
  selector: 'app-lista-relatos',
  imports: [MatButtonModule, DatePipe],
  template: `
    <h2>Relatos recebidos</h2>
    @if (erro()) { <p class="erro" role="alert">{{ erro() }}</p> }
    <ul aria-label="Relatos">
      @for (r of lista(); track r.id) {
        <li>
          <strong>{{ r.tipo === 'problema' ? 'Problema' : 'Sugestão' }}</strong>
          <span class="sub">{{ r.email }} · {{ r.quando | date: 'dd/MM/yyyy HH:mm' }} · {{ r.plataforma === 'android' ? 'Android' : 'site' }} {{ r.versao }}</span>
          <p>{{ r.texto }}</p>
          @if (r.detalhes) { <details><summary>Erros do app</summary><pre>{{ r.detalhes }}</pre></details> }
          <button mat-button (click)="apagar(r.id)">Resolvido, apagar</button>
        </li>
      } @empty {
        @if (carregou()) { <li class="sub">Nenhum relato.</li> }
      }
    </ul>
  `,
  styles: `
    h2 { font: var(--mat-sys-title-medium); margin: 24px 0 8px; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; max-width: 960px; }
    li { padding: 12px 16px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); overflow-wrap: anywhere; }
    li p { white-space: pre-line; margin: 6px 0; }
    pre { white-space: pre-wrap; font-size: 12px; }
    .sub { display: block; font: var(--mat-sys-body-small); color: var(--mat-sys-on-surface-variant); }
    .erro { color: var(--mat-sys-error); }
  `,
})
export class ListaRelatos implements OnInit {
  private readonly relatos = inject(Relatos);
  protected readonly lista = signal<Relato[]>([]);
  protected readonly carregou = signal(false);
  protected readonly erro = signal('');

  async ngOnInit(): Promise<void> {
    try {
      this.lista.set(await this.relatos.listar());
      this.carregou.set(true);
    } catch {
      this.erro.set('Não foi possível carregar os relatos. Confira a internet.');
    }
  }
  protected async apagar(id: string): Promise<void> {
    try {
      await this.relatos.apagar(id);
      this.lista.update((l) => l.filter((r) => r.id !== id));
    } catch {
      this.erro.set('Não foi possível apagar. Tente de novo.');
    }
  }
}
