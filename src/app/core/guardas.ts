import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Diretorio } from './diretorio';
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


/** Telas de administração: só o dono. */
export const somenteDono: CanActivateFn = async () => {
  const auth = inject(Autenticacao);
  const diretorio = inject(Diretorio);
  const router = inject(Router);
  await auth.pronto;
  return diretorio.ehDono() ? true : router.parseUrl('/');
};
