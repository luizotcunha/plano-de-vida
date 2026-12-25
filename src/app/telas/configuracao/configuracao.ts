import { Component, computed, inject, linkedSignal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatStepperModule } from '@angular/material/stepper';
import { Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { Dados } from '../../dados/dados';
import { PassoCategorias } from './passo-categorias';
import { PassoContas } from './passo-contas';
import { PassoMetas } from './passo-metas';
import { PassoPatrimonio } from './passo-patrimonio';
import { PassoPerfil } from './passo-perfil';
import { PassoPremissas } from './passo-premissas';

/** Configuração inicial: passo a passo, podendo parar e continuar. */
@Component({
  selector: 'app-configuracao',
  imports: [MatStepperModule, MatButtonModule, PassoPerfil, PassoPremissas, PassoContas, PassoCategorias, PassoPatrimonio, PassoMetas],
  styles: `
    .ajuda { color: var(--mat-sys-on-surface-variant); margin-top: 0; }
    .concluir { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 16px; padding: 12px 16px; border-radius: var(--raio); background: var(--mat-sys-surface-container-low); }
    .concluir span { flex: 1; }
  `,
  template: `
    @if (!concluida()) {
      <p class="ajuda">Leva uns 5 minutos. Cada passo é salvo ao continuar; você pode parar e voltar depois.</p>
    }
    <mat-stepper #stepper [linear]="false" [orientation]="celular() ? 'vertical' : 'horizontal'" [selectedIndex]="passo()" (selectionChange)="passo.set($event.selectedIndex)">
      <mat-step label="Contas e cartões"><app-passo-contas (salvo)="avancar(0)" /></mat-step>
      <mat-step label="Categorias"><app-passo-categorias (salvo)="avancar(1)" /></mat-step>
      <mat-step label="Seus números"><app-passo-perfil (salvo)="avancar(2)" /></mat-step>
      <mat-step label="Metas" [optional]="true"><app-passo-metas (salvo)="avancar(3)" /></mat-step>
      <mat-step label="Patrimônio" [optional]="true"><app-passo-patrimonio (salvo)="avancar(4)" /></mat-step>
      <mat-step label="Investimentos (avançado)" [optional]="true"><app-passo-premissas rotuloSalvar="Salvar e concluir" (salvo)="avancar(5)" /></mat-step>
    </mat-stepper>
    @if (!concluida() && podeConcluir()) {
      <div class="concluir">
        <span>O essencial está pronto. Metas, patrimônio e investimentos são opcionais.</span>
        <button mat-stroked-button (click)="concluirAgora()">Concluir agora</button>
      </div>
    }
  `,
})
export class Configuracao {
  private readonly dados = inject(Dados);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  protected readonly concluida = this.dados.configuracaoConcluida;
  /** Continua de onde parou: quando os dados carregam, abre o próximo passo não salvo. */
  protected readonly passo = linkedSignal({
    source: this.dados.carregado,
    computation: () => untracked(() => (this.concluida() ? 0 : Math.min(this.dados.perfil()?.configuracao?.passo ?? 0, 5))),
  });
  protected readonly celular = toSignal(
    inject(BreakpointObserver).observe('(max-width: 839px)').pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  /** Contas, categorias e perfil salvos: o resto é opcional. */
  protected readonly podeConcluir = computed(() => !!this.dados.perfil() && (this.dados.perfil()?.configuracao?.passo ?? 0) >= 3);

  protected async concluirAgora(): Promise<void> {
    const atual = this.dados.perfil()?.configuracao ?? { passo: 3, concluida: false };
    await this.dados.atualizar('config', 'perfil', { configuracao: { passo: atual.passo, concluida: true } });
    this.snack.open('Configuração concluída. Você pode completar o resto depois em Ajustes.', undefined, { duration: 4000 });
    void this.router.navigateByUrl('/painel');
  }

  protected async avancar(indice: number): Promise<void> {
    const perfil = this.dados.perfil();
    const ultimo = indice === 5;
    if (perfil) {
      const atual = perfil.configuracao ?? { passo: 0, concluida: false };
      const novo = { passo: Math.max(atual.passo, indice + 1), concluida: atual.concluida || ultimo };
      if (novo.passo !== atual.passo || novo.concluida !== atual.concluida) {
        await this.dados.atualizar('config', 'perfil', { configuracao: novo });
      }
    }
    if (ultimo) {
      this.snack.open('Configuração salva.', undefined, { duration: 3000 });
      void this.router.navigateByUrl('/painel');
    } else {
      this.snack.open('Salvo.', undefined, { duration: 1500 });
      this.passo.set(indice + 1);
    }
  }
}
