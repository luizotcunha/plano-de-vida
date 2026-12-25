import { Routes } from '@angular/router';
import { exigeLogin, somenteSemLogin } from './core/guardas';

export const routes: Routes = [
  {
    path: 'entrar',
    canActivate: [somenteSemLogin],
    loadComponent: () => import('./telas/entrar/entrar').then((m) => m.Entrar),
  },
  {
    path: '',
    canActivate: [exigeLogin],
    loadComponent: () => import('./telas/casca/casca').then((m) => m.Casca),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'painel' },
      {
        path: 'painel',
        title: 'Painel',
        loadComponent: () => import('./telas/em-construcao/em-construcao').then((m) => m.EmConstrucao),
        data: { titulo: 'Painel', etapa: 3 },
      },
      {
        path: 'lancar',
        title: 'Lançar',
        loadComponent: () => import('./telas/em-construcao/em-construcao').then((m) => m.EmConstrucao),
        data: { titulo: 'Lançar', etapa: 2 },
      },
      {
        path: 'extrato',
        title: 'Extrato',
        loadComponent: () => import('./telas/em-construcao/em-construcao').then((m) => m.EmConstrucao),
        data: { titulo: 'Extrato', etapa: 2 },
      },
      {
        path: 'cartoes',
        title: 'Cartões',
        loadComponent: () => import('./telas/em-construcao/em-construcao').then((m) => m.EmConstrucao),
        data: { titulo: 'Cartões', etapa: 2 },
      },
      {
        path: 'projecao',
        title: 'Projeção',
        loadComponent: () => import('./telas/em-construcao/em-construcao').then((m) => m.EmConstrucao),
        data: { titulo: 'Projeção', etapa: 3 },
      },
      {
        path: 'ajustes',
        title: 'Ajustes',
        loadComponent: () => import('./telas/ajustes/ajustes').then((m) => m.Ajustes),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
