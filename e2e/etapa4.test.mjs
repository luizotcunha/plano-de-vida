// Etapa 4: o app buildado (PWA com service worker) abre e lança sem internet.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, esperarValor, FIRESTORE, limparBanco, PROJETO } from './util.mjs';

const URL_PWA = process.env.URL_PWA ?? 'http://127.0.0.1:4301';
let b;
const p = () => b.pagina;

/** Grava direto no emulador (como administrador) os dados mínimos para lançar. */
async function semear(uid) {
  const agora = new Date().toISOString();
  const base = `${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents/usuarios/${uid}`;
  const docs = [
    ['contas', 'cc', { tipo: { stringValue: 'conta' }, nome: { stringValue: 'Conta corrente' }, ativa: { booleanValue: true }, saldoInicial: { integerValue: '0' }, dataSaldo: { stringValue: '2026-01-01' } }],
    ['categorias', 'ali', { nome: { stringValue: 'Alimentação' }, tipo: { stringValue: 'saida' }, ordem: { integerValue: '1' }, ativa: { booleanValue: true } }],
  ];
  for (const [col, id, campos] of docs) {
    await fetch(`${base}/${col}?documentId=${id}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { ...campos, criadoEm: { stringValue: agora }, excluidoEm: { nullValue: null }, atualizadoEm: { timestampValue: agora } } }),
    });
  }
}

before(async () => {
  await limparBanco();
  b = await abrirNavegador();
});
after(async () => b?.navegador.close());

describe('Etapa 4 - PWA', () => {
  it('manifesto e service worker do app buildado', async () => {
    const manifesto = await (await fetch(`${URL_PWA}/manifest.webmanifest`)).json();
    assert.equal(manifesto.name, 'Plano de Vida');
    assert.equal(manifesto.display, 'standalone');
    assert.ok(manifesto.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
    const ngsw = await (await fetch(`${URL_PWA}/ngsw.json`)).json();
    const urls = ngsw.assetGroups.flatMap((g) => g.urls);
    assert.ok(urls.some((u) => u.includes('material-symbols')), 'fonte de ícones no cache');
    assert.ok(ngsw.assetGroups.every((g) => g.installMode === 'prefetch'), 'tudo baixado na instalação');
  });

  it('abre e lança sem internet; ao voltar, envia ao banco', async () => {
    await p().goto(`${URL_PWA}/entrar`);
    await p().waitForFunction(() => '__entrarComoTeste' in window);
    const uid = await p().evaluate(async () => (await window.__entrarComoTeste('dono@teste.local')).user.uid);
    assert.ok(uid, 'usuário do emulador');
    await semear(uid);

    await p().goto(`${URL_PWA}/painel`);
    await p().getByRole('heading', { name: 'Painel' }).waitFor();
    // service worker ativo e controlando a página, com os arquivos em cache
    await p().evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await p().reload();
    await p().getByRole('heading', { name: 'Painel' }).waitFor();
    assert.equal(await p().evaluate(() => !!navigator.serviceWorker.controller), true, 'página controlada pelo SW');
    await esperarValor(
      () => p().evaluate(async () => (await caches.keys()).length),
      (n) => n >= 2,
      15000,
    );
    await p().waitForTimeout(2000); // termina de baixar os arquivos do app

    // sem internet: recarrega e o app abre
    await b.contexto.setOffline(true);
    await p().reload();
    await p().getByRole('heading', { name: 'Painel' }).waitFor({ timeout: 15000 });
    await p().getByRole('status').getByText('Sem internet').waitFor();
    await capturar(p(), 'pwa-offline');

    // lança sem internet
    await p().getByRole('link', { name: 'Lançar' }).click();
    await p().getByLabel('Valor (R$)').fill('12,34');
    await p().getByRole('combobox', { name: 'Categoria' }).click();
    await p().getByRole('option', { name: 'Alimentação', exact: true }).click();
    await p().getByLabel('Descrição (opcional)').fill('Lançado sem internet');
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('Lançado.').waitFor();

    // fecha e abre de novo, ainda sem internet: o lançamento continua lá
    await p().close();
    b.pagina = await b.contexto.newPage();
    await p().goto(`${URL_PWA}/extrato`);
    await p().getByText('Lançado sem internet').waitFor({ timeout: 15000 });
    assert.equal((await documentosNoEmulador('lancamentos')).length, 0, 'ainda não chegou ao servidor');

    // volta a internet: envia
    await b.contexto.setOffline(false);
    const enviados = await esperarValor(() => documentosNoEmulador('lancamentos'), (d) => d.length === 1, 30000);
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0].campos.descricao.stringValue, 'Lançado sem internet');
    assert.equal(enviados[0].campos.valor.integerValue, '1234');
  });

  it('nenhum erro do Angular', () => {
    assert.deepEqual(b.erros, []);
  });
});
