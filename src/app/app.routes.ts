import { Routes } from '@angular/router';
import { exigeLogin, somenteAConfirmar, somenteDono, somenteSemLogin, visitanteNaWeb } from './core/guardas';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Plano de Vida: controle financeiro pessoal',
    canMatch: [visitanteNaWeb],
    loadComponent: () => import('./telas/landing/landing').then((m) => m.Landing),
  },
  {
    path: 'entrar',
    canActivate: [somenteSemLogin],
    loadComponent: () => import('./telas/entrar/entrar').then((m) => m.Entrar),
  },
  {
    path: 'confirmar-email',
    title: 'Confirme seu e-mail',
    canActivate: [somenteAConfirmar],
    loadComponent: () => import('./telas/entrar/confirmar-email').then((m) => m.ConfirmarEmail),
  },
  {
    path: 'privacidade',
    title: 'Política de privacidade',
    loadComponent: () => import('./telas/legal/privacidade').then((m) => m.Privacidade),
  },
  {
    path: 'termos',
    title: 'Termos de uso',
    loadComponent: () => import('./telas/legal/termos').then((m) => m.Termos),
  },
  {
    path: 'excluir-conta',
    title: 'Excluir minha conta',
    canActivate: [exigeLogin],
    loadComponent: () => import('./telas/excluir-conta/excluir-conta').then((m) => m.ExcluirConta),
  },
  {
    path: '',
    canActivate: [exigeLogin],
    loadComponent: () => import('./telas/casca/casca').then((m) => m.Casca),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'painel' },
      {
        path: 'painel',
        title: 'Início',
        loadComponent: () => import('./telas/painel/painel').then((m) => m.Painel),
      },
      {
        path: 'dashboard',
        title: 'Dashboard',
        loadComponent: () => import('./telas/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'meus-numeros',
        title: 'Meus números',
        loadComponent: () => import('./telas/meus-numeros/meus-numeros').then((m) => m.TelaMeusNumeros),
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
        loadComponent: () => import('./telas/projecao/projecao').then((m) => m.Projecao),
      },
      {
        path: 'lancar/:id',
        title: 'Editar lançamento',
        loadComponent: () => import('./telas/lancar/lancar').then((m) => m.Lancar),
      },
      {
        path: 'comecar',
        title: 'Vamos começar',
        loadComponent: () => import('./telas/comecar/comecar').then((m) => m.Comecar),
      },
      {
        path: 'relatar',
        title: 'Relatar problema',
        loadComponent: () => import('./telas/relatar/relatar').then((m) => m.Relatar),
      },
      {
        path: 'configuracao',
        title: 'Configuração',
        loadComponent: () => import('./telas/configuracao/configuracao').then((m) => m.Configuracao),
      },
      {
        path: 'usuarios',
        title: 'Quem usa o app',
        canActivate: [somenteDono],
        loadComponent: () => import('./telas/usuarios/usuarios').then((m) => m.Usuarios),
      },
      {
        path: 'previsao',
        title: 'Previsão',
        loadComponent: () => import('./telas/previsao/previsao').then((m) => m.Previsao),
      },
      {
        path: 'recorrencias',
        title: 'Recorrentes',
        loadComponent: () => import('./telas/recorrencias/recorrencias').then((m) => m.Recorrencias),
      },
      {
        path: 'regras',
        title: 'Regras de categoria',
        loadComponent: () => import('./telas/regras/regras').then((m) => m.Regras),
      },
      {
        path: 'importar',
        title: 'Importar extrato',
        loadComponent: () => import('./telas/importar/importar').then((m) => m.Importar),
      },
      {
        path: 'calculadoras',
        title: 'Calculadoras',
        loadComponent: () => import('./telas/calculadoras/calculadoras').then((m) => m.Calculadoras),
      },
      {
        path: 'gastos',
        title: 'Para onde foi',
        loadComponent: () => import('./telas/gastos/gastos').then((m) => m.Gastos),
      },
      {
        path: 'planejar',
        title: 'Planejar',
        loadComponent: () => import('./telas/planejar/planejar').then((m) => m.Planejar),
      },
      {
        path: 'metas',
        title: 'Metas',
        loadComponent: () => import('./telas/metas/metas').then((m) => m.Metas),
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
