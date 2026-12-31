import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Diretorio } from './diretorio';
import { Autenticacao } from './autenticacao';
import { ContaAtiva } from './conta-ativa';

// inject() só funciona antes do primeiro await.
export const exigeLogin: CanActivateFn = async () => {
  const auth = inject(Autenticacao);
  const router = inject(Router);
  const conta = inject(ContaAtiva);
  await auth.pronto;
  if (conta.exemplo() || auth.usuario()) return true;
  return router.parseUrl(auth.aConfirmar() ? '/confirmar-email' : '/entrar');
};

export const somenteSemLogin: CanActivateFn = async () => {
  const auth = inject(Autenticacao);
  const router = inject(Router);
  await auth.pronto;
  if (auth.aConfirmar()) return router.parseUrl('/confirmar-email');
  return auth.usuario() ? router.parseUrl('/') : true;
};

export const somenteAConfirmar: CanActivateFn = async () => {
  const auth = inject(Autenticacao);
  const router = inject(Router);
  await auth.pronto;
  return auth.aConfirmar() ? true : router.parseUrl('/');
};


/** Telas de administração: só o dono. */
export const somenteDono: CanActivateFn = async () => {
  const auth = inject(Autenticacao);
  const diretorio = inject(Diretorio);
  const router = inject(Router);
  await auth.pronto;
  return diretorio.ehDono() ? true : router.parseUrl('/');
};
