import { inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { Diretorio } from './diretorio';
import { Autenticacao } from './autenticacao';
import { ContaAtiva } from './conta-ativa';

/**
 * A página de apresentação, em "/": só no navegador e sem login. No Android, no
 * site instalado como app e em qualquer outro endereço, vai direto ao login.
 */
export const visitanteNaWeb: CanMatchFn = async () => {
  const auth = inject(Autenticacao);
  const conta = inject(ContaAtiva);
  if (Capacitor.isNativePlatform() || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) return false;
  await auth.pronto;
  return !auth.usuario() && !auth.aConfirmar() && !conta.exemplo();
};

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
