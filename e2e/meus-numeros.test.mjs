// "Meus números" (v1.21): mês típico, ajustes, posso comprar e projeção com gastos reais.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, esperarValor, limparBanco, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;
const regiao = (nome) => p().getByRole('region', { name: nome });
const texto = async (l) => (await l.innerText()).replace(/\s+/g, ' ');

before(async () => {
  await limparBanco();
  b = await abrirNavegador();
  await p().clock.setFixedTime(new Date('2026-12-31T12:00:00'));
});
after(async () => b?.navegador.close());

describe('Meus números', () => {
  it('sem histórico, explica o que falta', async () => {
    await entrarComo(p(), 'dono@teste.local', '/configuracao');
    const contas = p().locator('app-passo-contas');
    await contas.getByLabel('Saldo (R$)').first().fill('5.000,00');
    await preencher(contas, 'Dia do fechamento', '3');
    await preencher(contas, 'Dia do vencimento', '10');
    await contas.getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-categorias').getByRole('button', { name: 'Salvar e continuar' }).click();
    const perfil = p().locator('app-passo-perfil');
    await preencher(perfil, 'Início do uso do app', '2026-10-01');
    await perfil.getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().getByRole('button', { name: 'Concluir agora' }).click();
    await p().waitForURL('**/painel');
    await p().goto(`${URL_APP}/meus-numeros`);
    await p().getByText(/precisa de pelo menos um mês anterior/).waitFor();
  });

  it('mês típico com peso maior no mês atual; ajuste guardado e desfeito', async () => {
    const csv = 'data;descricao;valor\n01/10/2026;Recebido;3000,00\n01/11/2026;Recebido;3000,00\n01/12/2026;Recebido;3000,00\n10/10/2026;Mercado;-700,00\n12/11/2026;Mercado;-1400,00\n15/12/2026;Mercado;-350,00\n';
    await p().goto(`${URL_APP}/importar`);
    await p().locator('input[type=file]').setInputFiles({ name: 'e.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await p().getByRole('button', { name: /Importar 6 selecionado/ }).click();
    await esperarValor(async () => (await documentosNoEmulador('lancamentos')).length, (n) => n === 6);
    await p().goto(`${URL_APP}/meus-numeros`);
    const mes = regiao('Seu mês típico');
    await mes.waitFor();
    // (4×350 + 2×1400 + 700) / 7 = 700
    assert.match(await texto(mes), /Entra R\$ 3\.000,00 Gasta R\$ 700,00 Sobra por mês R\$ 2\.300,00/);
    const campo = p().getByLabel('Sem categoria por mês');
    await campo.fill('1.000,00');
    await campo.press('Tab');
    await esperarValor(() => texto(mes), (t) => /Gasta R\$ 1\.000,00/.test(t));
    await p().reload();
    await mes.waitFor();
    assert.match(await texto(mes), /Gasta R\$ 1\.000,00/);
    await mes.getByRole('option', { name: '−10%' }).click();
    assert.match(await esperarValor(() => texto(mes), (t) => /Gasta R\$ 900,00/.test(t)), /Gasta R\$ 900,00/);
    await mes.getByRole('option', { name: 'Como está' }).click();
    await p().getByRole('button', { name: 'Voltar ao calculado: Sem categoria' }).click();
    assert.match(await esperarValor(() => texto(mes), (t) => /Gasta R\$ 700,00/.test(t)), /Gasta R\$ 700,00/);
  });

  it('posso comprar: cabe ou não cabe', async () => {
    const c = regiao('Posso comprar?');
    await c.getByLabel('Valor (R$)').fill('100,00');
    await c.getByText('Cabe.', { exact: true }).waitFor();
    await c.getByLabel('Valor (R$)').fill('900.000,00');
    await c.getByText(/Não cabe com folga|Agora não cabe/).waitFor();
    await capturar(p(), 'v121-meus-numeros');
  });

  it('projeção usa os gastos e deixa voltar às premissas', async () => {
    await p().goto(`${URL_APP}/projecao`);
    const aporte = p().getByLabel('Aporte mensal (R$)');
    assert.equal(await esperarValor(() => aporte.inputValue(), (v) => v === '2.300,00'), '2.300,00');
    assert.equal(await p().getByLabel('Renda mensal desejada (R$)').inputValue(), '700,00');
    await capturar(p(), 'v121-projecao');
    await p().getByRole('option', { name: 'Com minhas premissas' }).click();
    assert.notEqual(await esperarValor(() => aporte.inputValue(), (v) => v !== '2.300,00'), '2.300,00');
    assert.deepEqual(b.erros, []);
  });
});
