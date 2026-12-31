import { Component, computed, inject } from '@angular/core';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Visao } from '../../dados/visao';
import { DataPipe } from '../../ui/formatos';
import { Valor } from '../../ui/valor';
import { PassoMetas } from '../configuracao/passo-metas';

/** Metas: progresso de cada uma e edição. */
@Component({
  selector: 'app-metas',
  imports: [MatProgressBarModule, DataPipe, Valor, PassoMetas],
  template: `
    @if (lista().length) {
      <div class="lista">
        @for (m of lista(); track m.meta.id) {
          <div class="meta">
            <div class="topo"><strong>{{ m.meta.nome }}</strong><span class="suave">até {{ m.meta.prazo | data }}</span></div>
            <div class="numeros"><app-valor [centavos]="m.guardado" /> <span class="suave">de</span> <app-valor [centavos]="m.corrigido" /></div>
            <mat-progress-bar mode="determinate" [value]="m.pct" [attr.aria-label]="'Progresso da meta ' + m.meta.nome" />
            @if (!m.falta) { <div class="suave rodape">Meta alcançada</div> }
            @else if (m.vencida) { <div class="rodape vencida">O prazo passou e faltam <app-valor [centavos]="m.falta" />. Escolha um novo prazo abaixo.</div> }
            @else { <div class="suave rodape">Guardar <app-valor [centavos]="m.porMes" /> por mês · {{ m.meses }} meses · valor corrigido pela inflação</div> }
          </div>
        }
      </div>
    }
    <h2 class="secao">Editar metas</h2>
    <app-passo-metas rotuloSalvar="Salvar metas" (salvo)="salvo()" />
  `,
  styles: `
    .lista { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); margin-bottom: 32px; }
    .meta { padding: 20px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); display: grid; gap: 12px; }
    .topo { display: flex; justify-content: space-between; gap: 8px; }
    .numeros { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; font: var(--mat-sys-title-medium); }
    .rodape { font: var(--mat-sys-body-small); }
    .vencida { color: var(--mat-sys-error); }
    .secao { font: var(--mat-sys-title-small); color: var(--mat-sys-on-surface-variant); }
  `,
})
export class Metas {
  private readonly visao = inject(Visao);
  private readonly snack = inject(MatSnackBar);
  protected readonly lista = computed(() =>
    this.visao.metas().map((m) => ({ ...m, pct: m.corrigido > 0 ? Math.min(100, (m.guardado / m.corrigido) * 100) : 0 })),
  );
  protected salvo(): void {
    this.snack.open('Metas salvas.', undefined, { duration: 2500 });
  }
}
