// Testes de ponta a ponta da Etapa 1 (app real + emulador do Firebase).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { FIRESTORE, PROJETO, URL_APP } from './util.mjs';

const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome-stable';

let navegador;
let contexto;
let pagina;
const errosDaPagina = [];

/** Documentos de uma coleção em todos os usuários (acesso de administrador do emulador). */
async function documentosNoEmulador(colecao) {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents:runQuery`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: colecao, allDescendants: true }] } }),
  });
  const linhas = await r.json();
  return linhas.filter((l) => l.document).map((l) => ({
    caminho: l.document.name,
    nome: l.document.fields?.nome?.stringValue,
  }));
}

async function entrarComo(email) {
  await pagina.goto(`${URL_APP}/entrar`);
  await pagina.waitForFunction(() => '__entrarComoTeste' in window);
  await pagina.evaluate((e) => window.__entrarComoTeste(e), email);
  await pagina.goto(`${URL_APP}/ajustes`);
  await pagina.getByRole('heading', { name: 'Ajustes' }).waitFor();
}

async function sair() {
  pagina.once('dialog', (d) => d.accept());
  await pagina.getByRole('button', { name: 'Sair' }).click();
  await pagina.waitForURL('**/entrar');
}

const indicador = () => pagina.getByRole('status');
const leiturasHoje = async () => {
  const texto = await pagina.getByText(/de 50\.000 por dia/).textContent();
  return Number(texto.split(' de ')[0].replace(/\./g, ''));
};

before(async () => {
  await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' });
  navegador = await chromium.launch({ executablePath: CHROME, headless: true });
  contexto = await navegador.newContext();
  pagina = await contexto.newPage();
  pagina.on('pageerror', (e) => errosDaPagina.push(e.message));
  pagina.on('console', (m) => {
    if (m.type() === 'error' && m.text().includes('ERROR')) errosDaPagina.push(m.text());
  });
});

after(async () => {
  await navegador?.close();
});

describe('Etapa 1', () => {
  it('sem login, vai para a tela de entrar', async () => {
    await pagina.goto(URL_APP);
    await pagina.getByRole('button', { name: 'Entrar com Google' }).waitFor();
    assert.match(pagina.url(), /\/entrar$/);
  });

  it('registro criado offline aparece no emulador ao reconectar', async () => {
    await entrarComo('dono@teste.local');
    await indicador().getByText('Sincronizado').waitFor();

    await contexto.setOffline(true);
    await indicador().getByText('Sem internet').waitFor();
    await pagina.getByRole('button', { name: 'Criar registro de teste' }).click();
    // aparece na tela na hora, mesmo offline
    await pagina.getByText('1 registro(s) de teste.').waitFor();
    assert.equal((await documentosNoEmulador('categorias')).length, 0, 'offline: ainda não chegou ao servidor');

    await contexto.setOffline(false);
    await indicador().getByText('Sincronizado').waitFor({ timeout: 30000 });
    const docs = await documentosNoEmulador('categorias');
    assert.equal(docs.length, 1);
    assert.match(docs[0].nome, /^Teste /);
  });

  it('reabrir o app só lê do servidor o que mudou', async () => {
    for (let i = 0; i < 20; i++) await pagina.getByRole('button', { name: 'Criar registro de teste' }).click();
    await pagina.getByText('21 registro(s) de teste.').waitFor();
    await indicador().getByText('Sincronizado').waitFor({ timeout: 30000 });
    assert.equal((await documentosNoEmulador('categorias')).length, 21);

    const antes = await leiturasHoje();
    await pagina.reload();
    await pagina.getByText('21 registro(s) de teste.').waitFor();
    await indicador().getByText('Sincronizado').waitFor();
    await pagina.waitForTimeout(1500);
    const depois = await leiturasHoje();
    assert.ok(depois - antes <= 2, `reabrir leu ${depois - antes} documentos (esperado ~0, eram 21)`);
  });

  it('outro usuário (sem convite) não entra nem lê nada', async () => {
    await sair();
    await pagina.goto(`${URL_APP}/entrar`);
    await pagina.waitForFunction(() => '__entrarComoTeste' in window);
    await pagina.evaluate((e) => window.__entrarComoTeste(e), 'outro@teste.local');
    await pagina.goto(`${URL_APP}/ajustes`);
    await pagina.getByRole('heading', { name: 'Ainda sem acesso' }).waitFor();
    assert.match(pagina.url(), /\/sem-acesso$/);
    assert.equal((await documentosNoEmulador('categorias')).length, 21, 'dados do dono intactos');
  });

  it('nenhum erro do Angular durante os testes', () => {
    assert.deepEqual(errosDaPagina, []);
  });
});
