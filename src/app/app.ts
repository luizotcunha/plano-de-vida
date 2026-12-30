import { Component, inject } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationSkipped, Router, RouterOutlet, RoutesRecognized } from '@angular/router';
import { falhaNaAbertura, fecharAbertura, textoDaAbertura } from './core/abertura';
import { Atividade } from './core/atividade';
import { tituloDaRota } from './core/titulo-rota';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {
  constructor() {
    // Ícones Material Symbols: fonte reduzida aos ícones usados (scripts/icones.mjs).
    inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-outlined');
    // Abertura até a primeira tela; depois, "Abrindo …" se a tela demorar a baixar.
    const atividade = inject(Atividade);
    let aberto = false;
    let fim: (() => void) | undefined;
    textoDaAbertura('Conferindo seu login…');
    inject(Router).events.subscribe((e) => {
      if (e instanceof RoutesRecognized) {
        const titulo = tituloDaRota(e.state.root);
        fim?.();
        if (aberto) fim = atividade.iniciar(titulo ? `Abrindo ${titulo}` : 'Abrindo');
        else textoDaAbertura(titulo ? `Abrindo ${titulo}…` : 'Conferindo seu login…');
      } else if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError || e instanceof NavigationSkipped) {
        fim?.();
        fim = undefined;
        if (e instanceof NavigationEnd && !aberto) {
          aberto = true;
          fecharAbertura();
        } else if (e instanceof NavigationError && !aberto) falhaNaAbertura();
      }
    });
  }
}
