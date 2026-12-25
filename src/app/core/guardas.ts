import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Acesso } from './acesso';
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

/** Só o dono e os convidados entram no app. */
export const exigeAcesso: CanActivateFn = async () => {
  const auth = inject(Autenticacao);
  const acesso = inject(Acesso);
  const router = inject(Router);
  await auth.pronto;
  if (!auth.usuario()) return router.parseUrl('/entrar');
  return (await acesso.verificar()) ? true : router.parseUrl('/sem-acesso');
};

/** Telas de administração (convites): só o dono. */
export const somenteDono: CanActivateFn = () => {
  const acesso = inject(Acesso);
  return acesso.ehDono() ? true : inject(Router).parseUrl('/');
};
