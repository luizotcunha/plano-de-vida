// Vários usuários por convite (v1.4).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, documentosNoEmulador, entrarComo, esperarValor, limparBanco, preencher, URL_APP } from './util.mjs';

let dono;
let amiga;

before(async () => {
  await limparBanco();
  dono = await abrirNavegador();
  amiga = await abrirNavegador();
});

after(async () => {
  await dono?.navegador.close();
  await amiga?.navegador.close();
});

const uidDe = (caminho) => caminho.split('/usuarios/')[1].split('/')[0];

describe('Vários usuários', () => {
  it('sem convite: a amiga vê "Ainda sem acesso"', async () => {
    await entrarComo(amiga.pagina, 'amiga@teste.local');
    await amiga.pagina.getByRole('heading', { name: 'Ainda sem acesso' }).waitFor();
    await amiga.pagina.getByText('amiga@teste.local').waitFor();
  });

  it('o dono libera o e-mail em Ajustes → Usuários', async () => {
    const p = dono.pagina;
    await entrarComo(p, 'dono@teste.local');
    await p.getByRole('link', { name: /Usuários/ }).click();
    await p.getByText('Ninguém além de você ainda.').waitFor();
    await preencher(p, 'E-mail da conta Google', ' Amiga@Teste.local ');
    await preencher(p, 'Nome (opcional)', 'Amiga');
    await p.getByRole('button', { name: 'Liberar acesso' }).click();
    await p.getByRole('button', { name: 'Remover acesso de amiga@teste.local' }).waitFor();
    const convites = await documentosNoEmulador('acesso');
    assert.equal(convites.length, 1);
    assert.match(convites[0].caminho, /\/acesso\/amiga@teste\.local$/);
  });

  it('a amiga entra com os próprios dados, separados, e não vê a tela de usuários', async () => {
    const p = amiga.pagina;
    await p.getByRole('button', { name: 'Tentar de novo' }).click();
    await p.getByText('Falta terminar a configuração inicial.').waitFor();
    await p.goto(`${URL_APP}/ajustes`);
    await p.getByRole('heading', { name: 'Ajustes' }).waitFor();
    assert.equal(await p.getByRole('link', { name: /Usuários/ }).count(), 0);
    await p.getByRole('button', { name: 'Criar registro de teste' }).click();
    await p.getByText('1 registro(s) de teste.').waitFor();
    const docs = await esperarValor(() => documentosNoEmulador('categorias'), (d) => d.length === 1);

    // O dono cria o dele: ficam em pastas diferentes e cada um só vê o seu.
    await dono.pagina.goto(`${URL_APP}/ajustes`);
    await dono.pagina.getByRole('button', { name: 'Criar registro de teste' }).click();
    await dono.pagina.getByText('1 registro(s) de teste.').waitFor();
    const todos = await esperarValor(() => documentosNoEmulador('categorias'), (d) => d.length === 2);
    assert.notEqual(uidDe(todos[0].caminho), uidDe(todos[1].caminho));
    await p.reload();
    await p.getByText('1 registro(s) de teste.').waitFor();
    assert.ok(docs[0].caminho);

    await p.goto(`${URL_APP}/usuarios`);
    await p.waitForURL(/\/painel$/);
  });

  it('acesso removido: ao reabrir, a amiga cai em "Ainda sem acesso"', async () => {
    const p = dono.pagina;
    await p.goto(`${URL_APP}/usuarios`);
    await p.getByRole('button', { name: 'Remover acesso de amiga@teste.local' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Remover' }).click();
    await p.getByText('Ninguém além de você ainda.').waitFor();
    assert.equal((await documentosNoEmulador('acesso')).length, 0);

    await amiga.pagina.reload();
    await amiga.pagina.getByRole('heading', { name: 'Ainda sem acesso' }).waitFor({ timeout: 15000 });
  });

  it('nenhum erro do Angular', () => {
    assert.deepEqual([...dono.erros, ...amiga.erros], []);
  });
});
