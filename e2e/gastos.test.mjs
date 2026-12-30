// "Para onde foi" (v1.19): gastos mês a mês, assinaturas e custo do crédito.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, esperarValor, janelaPronta, limparBanco, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;
const regiao = (nome) => p().getByRole('region', { name: nome });
const texto = async (l) => (await l.innerText()).replace(/\s+/g, ' ');

before(async () => {
  await limparBanco();
  b = await abrirNavegador();
  await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
});
after(async () => b?.navegador.close());

describe('Para onde foi', () => {
  it('prepara: importa três meses por CSV', async () => {
    await entrarComo(p(), 'dono@teste.local', '/configuracao');
    const contas = p().locator('app-passo-contas');
    await preencher(contas, 'Dia do fechamento', '3');
    await preencher(contas, 'Dia do vencimento', '10');
    await contas.getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-categorias').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-perfil').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().getByRole('button', { name: 'Concluir agora' }).click();
    await p().waitForURL('**/painel');
    const csv = 'data;descricao;valor\n10/10/2026;Mercado 1;-100,00\n12/11/2026;Mercado 2;-300,00\n15/12/2026;Mercado 3;-50,00\n16/12/2026;NETFLIX;-20,90\n17/12/2026;IOF atraso;-8,00\n';
    await p().goto(`${URL_APP}/importar`);
    await p().locator('input[type=file]').setInputFiles({ name: 'e.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    // a categoria escolhida vale para as linhas com a mesma descrição
    await p().getByRole('combobox', { name: 'Categoria de Mercado 1' }).click();
    await p().getByRole('option', { name: 'Alimentação', exact: true }).click();
    await p().getByText('2 lançamento(s) sem categoria').waitFor();
    await p().getByRole('button', { name: /Importar 5 selecionado/ }).click();
    await esperarValor(async () => (await documentosNoEmulador('lancamentos')).length, (n) => n === 5);
  });

  it('tabela por mês, maiores gastos com filtro e custo do crédito', async () => {
    await p().goto(`${URL_APP}/painel`);
    await p().getByRole('link', { name: 'Para onde foi' }).click();
    const tabela = regiao('Gastos por categoria');
    await tabela.waitFor();
    assert.match(await texto(tabela.locator('tbody tr').first()), /Alimentação R\$ 100,00 R\$ 300,00 R\$ 50,00 R\$ 450,00/);
    assert.match(await texto(tabela.locator('tfoot')), /R\$ 100,00 R\$ 300,00 R\$ 78,90 R\$ 478,90/);
    assert.match(await texto(tabela), /Média dos meses já fechados: R\$ 200,00/);
    assert.match(await texto(regiao('Maiores gastos')), /3 vezes ?R\$ 450,00/);
    await tabela.getByRole('button', { name: 'dez/2026' }).click();
    await regiao('Maiores gastos').getByText(/em 12\/2026/).waitFor();
    assert.match(await texto(regiao('Maiores gastos')), /R\$ 50,00/);
    assert.match(await texto(regiao('Custo do crédito')), /Juros, IOF e multas ?R\$ 8,00/);
    await capturar(p(), 'v119-gastos');
    await p().setViewportSize({ width: 390, height: 844 });
    await capturar(p(), 'v119-gastos-celular');
    await p().setViewportSize({ width: 1280, height: 900 });
  });

  it('assinatura: avisa no Início, cadastra como recorrente e some da lista', async () => {
    const a = regiao('Assinaturas');
    await a.getByText('NETFLIX').waitFor();
    await a.getByRole('button', { name: 'Ignorar NETFLIX' }).click();
    await a.getByText(/Nenhuma cobrança mensal/).waitFor();
    await p().getByRole('button', { name: 'Desfazer' }).click();
    await a.getByRole('button', { name: 'Tornar recorrente: NETFLIX' }).click();
    await janelaPronta(p());
    await capturar(p(), 'v119-recorrente');
    await p().getByRole('dialog').getByRole('combobox', { name: 'Categoria' }).click();
    await p().getByRole('option', { name: 'Assinaturas', exact: true }).click();
    await p().getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
    await p().getByText('Recorrente salva. Já entra na previsão.').waitFor();
    await a.getByText(/Nenhuma cobrança mensal/).waitFor();
    const r = await esperarValor(() => documentosNoEmulador('recorrencias'), (x) => x.length === 1);
    assert.deepEqual([r[0].campos.valor.integerValue, r[0].campos.inicio.stringValue], ['2090', '2027-01']);
    assert.deepEqual(b.erros, []);
  });
});
