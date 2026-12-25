// Etapa 4: o app buildado (PWA com service worker) abre e lança sem internet.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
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
    await p().getByRole('heading', { name: 'Início' }).waitFor();
    // service worker ativo e controlando a página, com os arquivos em cache
    await p().evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await p().reload();
    await p().getByRole('heading', { name: 'Início' }).waitFor();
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
    await p().getByRole('heading', { name: 'Início' }).waitFor({ timeout: 15000 });
    await p().getByRole('status').getByText('Sem internet').waitFor();
    await capturar(p(), 'pwa-offline');

    // lança sem internet
    await p().getByRole('link', { name: 'Lançar' }).click();
    await p().getByLabel('Valor (R$)').fill('12,34');
    await p().getByRole('listbox', { name: 'Categoria' }).getByRole('option', { name: 'Alimentação', exact: true }).click();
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

  /** "Publica" outra versão: muda o index.html (com uma marca), o hash dele e o versao.json. */
  async function publicar(marca, versao) {
    const pasta = 'dist/pwa-teste/browser';
    const html = (await readFile(`${pasta}/index.html`, 'utf8')).replace(/<meta name="marca"[^>]*>|(?=<\/head>)/, `<meta name="marca" content="${marca}">`);
    const ngsw = JSON.parse(await readFile(`${pasta}/ngsw.json`, 'utf8'));
    ngsw.hashTable['/index.html'] = createHash('sha1').update(html).digest('hex');
    ngsw.timestamp = Date.now();
    await writeFile(`${pasta}/index.html`, html);
    await writeFile(`${pasta}/ngsw.json`, JSON.stringify(ngsw));
    await writeFile(`${pasta}/versao.json`, JSON.stringify({ versao }));
  }
  const marca = () => p().evaluate(() => document.querySelector('meta[name="marca"]')?.getAttribute('content') ?? null).catch(() => null);
  const semaforo = (texto) => p().getByRole('button', { name: texto });

  it('versão nova no site: semáforo vermelho, aviso, e "Atualizar" traz a nova', async () => {
    const atual = JSON.parse(await readFile('public/versao.json', 'utf8')).versao;
    await publicar('nova', '99.0.0');
    await p().reload();
    await semaforo(/há a versão 99\.0\.0/).waitFor();
    assert.equal(await marca(), null, 'a primeira abertura ainda é a versão guardada');
    await capturar(p(), 'v111-semaforo-vermelho');
    await publicar('nova', atual);
    await p().getByRole('button', { name: 'Atualizar', exact: true }).click();
    assert.equal(await esperarValor(marca, (m) => m === 'nova', 15000), 'nova');
    await semaforo(/é a mais recente/).waitFor();
    await p().getByText('Lançado sem internet').waitFor();
    await capturar(p(), 'v111-semaforo-verde');
  });

  it('"Atualizar cache geral": recusa sem internet; com internet recarrega app e dados', async () => {
    const atual = JSON.parse(await readFile('public/versao.json', 'utf8')).versao;
    await p().goto(`${URL_PWA}/ajustes`);
    await p().evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    const cursores = () => p().evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cursor:')).length).catch(() => -1);
    assert.ok((await esperarValor(cursores, (n) => n > 0)) > 0);
    const botao = p().getByRole('button', { name: 'Atualizar cache geral' });

    await b.contexto.setOffline(true);
    await botao.click();
    await p().getByText('Atualizar o cache exige internet.').waitFor();
    assert.ok((await p().evaluate(async () => (await caches.keys()).length)) > 0, 'nada foi apagado');
    await b.contexto.setOffline(false);

    await publicar('cache', atual);
    // marca os cursores para provar que foram refeitos pela carga completa
    await p().evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cursor:')).forEach((k) => localStorage.setItem(k, JSON.stringify({ atualizadoEmMs: 9e12, ultimaCargaCompletaMs: Date.now() }))));
    await botao.click();
    assert.equal(await esperarValor(marca, (m) => m === 'cache', 15000), 'cache');
    const refeitos = () => p().evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('cursor:')).every((k) => JSON.parse(localStorage.getItem(k)).atualizadoEmMs < 9e12)).catch(() => false);
    assert.equal(await esperarValor(refeitos, Boolean), true);
    await p().goto(`${URL_PWA}/extrato`);
    await p().getByText('Lançado sem internet').waitFor();
  });

  it('nenhum erro do Angular', () => {
    assert.deepEqual(b.erros, []);
  });
});
