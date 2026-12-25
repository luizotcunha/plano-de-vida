import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Autenticacao } from './autenticacao';

// inject() só funciona antes do primeiro await.
export const exigeLogin: CanActivateFn = async () => {
  const auth = inject(Autenticacao);
  const router = inject(Router);
  await auth.pronto;
  return auth.usuario() ? true : router.parseUrl('/entrar');
};

export const somenteSemLogin: CanActivateFn = async () => {
  const auth = inject(Autenticacao);
  const router = inject(Router);
  await auth.pronto;
  return auth.usuario() ? router.parseUrl('/') : true;
};
