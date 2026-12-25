import { Component, computed, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { RouterLink } from '@angular/router';
import { Visao } from '../../dados/visao';
import { DataPipe, DinheiroPipe, MesPipe } from '../../ui/formatos';

@Component({
  selector: 'app-previsao',
  imports: [RouterLink, MatCardModule, MatSlideToggleModule, DinheiroPipe, MesPipe, DataPipe],
  templateUrl: './previsao.html',
  styleUrl: './previsao.scss',
})
export class Previsao {
  protected readonly visao = inject(Visao);
  protected readonly p = this.visao.previsao;

  protected readonly negativo = computed(() => this.p().meses.find((m) => m.saldoFim < 0) ?? null);
  /** Próximos movimentos (até 40), para conferir de onde vem a previsão. */
  protected readonly proximos = computed(() => this.p().eventos.slice(0, 40));
}
