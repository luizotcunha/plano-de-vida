import { Component, inject, linkedSignal, untracked } from '@angular/core';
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
  template: `
    <h1>{{ concluida() ? 'Configuração' : 'Configuração inicial' }}</h1>
    @if (!concluida()) {
      <p>Preencha no seu ritmo: cada passo é salvo ao continuar, e você pode parar e voltar depois.</p>
    }
    <mat-stepper #stepper [linear]="false" [orientation]="celular() ? 'vertical' : 'horizontal'" [selectedIndex]="passo()" (selectionChange)="passo.set($event.selectedIndex)">
      <mat-step label="Perfil"><app-passo-perfil (salvo)="avancar(0)" /></mat-step>
      <mat-step label="Premissas"><app-passo-premissas (salvo)="avancar(1)" /></mat-step>
      <mat-step label="Contas e cartões"><app-passo-contas (salvo)="avancar(2)" /></mat-step>
      <mat-step label="Categorias"><app-passo-categorias (salvo)="avancar(3)" /></mat-step>
      <mat-step label="Patrimônio"><app-passo-patrimonio (salvo)="avancar(4)" /></mat-step>
      <mat-step label="Metas"><app-passo-metas (salvo)="avancar(5)" /></mat-step>
    </mat-stepper>
  `,
})
export class Configuracao {
  private readonly dados = inject(Dados);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  protected readonly concluida = this.dados.configuracaoConcluida;
  /** Continua de onde parou: quando os dados carregam, abre o próximo passo não salvo. */
  protected readonly passo = linkedSignal({
    source: () => this.dados.carregado(),
    computation: () => untracked(() => (this.concluida() ? 0 : Math.min(this.dados.perfil()?.configuracao?.passo ?? 0, 5))),
  });
  protected readonly celular = toSignal(
    inject(BreakpointObserver).observe('(max-width: 839px)').pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  protected avancar(indice: number): void {
    const perfil = this.dados.perfil();
    const ultimo = indice === 5;
    if (perfil) {
      const atual = perfil.configuracao ?? { passo: 0, concluida: false };
      const novo = { passo: Math.max(atual.passo, indice + 1), concluida: atual.concluida || ultimo };
      if (novo.passo !== atual.passo || novo.concluida !== atual.concluida) {
        this.dados.atualizar('config', 'perfil', { configuracao: novo });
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
