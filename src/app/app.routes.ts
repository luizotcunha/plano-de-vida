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
        loadComponent: () => import('./telas/lancar/lancar').then((m) => m.Lancar),
      },
      {
        path: 'extrato',
        title: 'Extrato',
        loadComponent: () => import('./telas/extrato/extrato').then((m) => m.Extrato),
      },
      {
        path: 'cartoes',
        title: 'Cartões',
        loadComponent: () => import('./telas/cartoes/cartoes').then((m) => m.Cartoes),
      },
      {
        path: 'projecao',
        title: 'Projeção',
        loadComponent: () => import('./telas/em-construcao/em-construcao').then((m) => m.EmConstrucao),
        data: { titulo: 'Projeção', etapa: 3 },
      },
      {
        path: 'lancar/:id',
        title: 'Editar lançamento',
        loadComponent: () => import('./telas/lancar/lancar').then((m) => m.Lancar),
      },
      {
        path: 'configuracao',
        title: 'Configuração',
        loadComponent: () => import('./telas/configuracao/configuracao').then((m) => m.Configuracao),
      },
      {
        path: 'lixeira',
        title: 'Lixeira',
        loadComponent: () => import('./telas/lixeira/lixeira').then((m) => m.Lixeira),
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
