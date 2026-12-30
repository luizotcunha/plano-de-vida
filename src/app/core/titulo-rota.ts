import { ActivatedRouteSnapshot } from '@angular/router';

/** Título (fixo) da tela mais interna da rota. */
export function tituloDaRota(raiz: ActivatedRouteSnapshot): string {
  let titulo = '';
  for (let r: ActivatedRouteSnapshot | null = raiz; r; r = r.firstChild) {
    if (typeof r.routeConfig?.title === 'string') titulo = r.routeConfig.title;
  }
  return titulo;
}
