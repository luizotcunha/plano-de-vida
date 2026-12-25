// Vários usuários: qualquer conta usa o próprio espaço; só o dono vê "Quem usa o app".
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, documentosNoEmulador, entrarComo, esperarValor, limparBanco, URL_APP } from './util.mjs';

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
  it('qualquer conta entra direto, com o próprio espaço', async () => {
    const p = amiga.pagina;
    await entrarComo(p, 'amiga@teste.local', '/painel');
    await p.getByText('Falta terminar a configuração inicial.').waitFor();
    await p.goto(`${URL_APP}/ajustes`);
    await p.getByRole('button', { name: 'Criar registro de teste' }).click();
    await p.getByText('1 registro(s) de teste.').waitFor();
    assert.equal(await p.getByRole('link', { name: /Quem usa o app/ }).count(), 0);
  });

  it('dados separados: cada um só vê o seu', async () => {
    const p = dono.pagina;
    await entrarComo(p, 'dono@teste.local');
    await p.getByText('0 registro(s) de teste.').waitFor();
    await p.getByRole('button', { name: 'Criar registro de teste' }).click();
    await p.getByText('1 registro(s) de teste.').waitFor();
    const todos = await esperarValor(() => documentosNoEmulador('categorias'), (d) => d.length === 2);
    assert.notEqual(uidDe(todos[0].caminho), uidDe(todos[1].caminho));
  });

  it('fichas de uso: e-mail, acesso e alteração, sem dados financeiros', async () => {
    const fichas = await esperarValor(
      () => documentosNoEmulador('diretorio'),
      (d) => d.length === 2 && d.every((f) => f.campos.ultimaAlteracao?.timestampValue),
      10000,
    );
    const amigaFicha = fichas.find((f) => f.campos.email.stringValue === 'amiga@teste.local');
    assert.ok(amigaFicha.campos.primeiroAcesso.timestampValue);
    assert.equal(amigaFicha.campos.plataforma.stringValue, 'web');
    assert.deepEqual(Object.keys(amigaFicha.campos).sort(), ['email', 'nome', 'plataforma', 'primeiroAcesso', 'ultimaAlteracao', 'ultimoAcesso', 'versao']);
  });

  it('só o dono vê a tela "Quem usa o app"', async () => {
    const p = dono.pagina;
    await p.getByRole('link', { name: /Quem usa o app/ }).click();
    const lista = p.getByRole('list', { name: 'Contas' });
    await lista.getByText('amiga@teste.local').waitFor();
    await lista.getByText('dono@teste.local').waitFor();
    await p.getByText('2', { exact: true }).first().waitFor();
    assert.equal(await lista.getByText('agora').count() >= 2, true);

    await amiga.pagina.goto(`${URL_APP}/usuarios`);
    await amiga.pagina.waitForURL(/\/painel$/);
  });

  it('nenhum erro do Angular', () => {
    assert.deepEqual([...dono.erros, ...amiga.erros], []);
  });
});
