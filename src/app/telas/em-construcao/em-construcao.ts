import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

@Component({
  selector: 'app-em-construcao',
  template: `
    <h1>{{ dados()?.['titulo'] }}</h1>
    <p>Esta tela será feita na Etapa {{ dados()?.['etapa'] }}.</p>
  `,
})
export class EmConstrucao {
  protected readonly dados = toSignal(inject(ActivatedRoute).data);
}
