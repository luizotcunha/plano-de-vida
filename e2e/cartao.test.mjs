// Cartão (v1.7): parcelado com valor da parcela, compra já em andamento, limite e parcelamentos.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, escolherOpcao, esperarValor, janelaPronta, limparBanco, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;

before(async () => {
  await limparBanco();
  b = await abrirNavegador();
  // 20/12/2026: cartão fecha dia 3 e vence dia 10 -> compra de hoje vai para a fatura de jan/2027.
  await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
});
after(async () => b?.navegador.close());

const parcelasDo = async (descricao) =>
  (await documentosNoEmulador('lancamentos'))
    .filter((l) => l.campos.descricao?.stringValue === descricao)
    .map((l) => ({ parcela: Number(l.campos.parcela.integerValue), total: Number(l.campos.totalParcelas.integerValue), fatura: l.campos.fatura.stringValue, valor: Number(l.campos.valor.integerValue) }))
    .sort((a, b) => a.parcela - b.parcela);

/** Ajusta a fatura atual, digitando só depois de a janela montar. */
async function ajustarPara(valor) {
  await p().locator('.plastico').getByRole('button', { name: 'Ajustar valor' }).click();
  const campo = p().getByLabel('Valor certo da fatura (R$)');
  await janelaPronta(p());
  await campo.fill(valor);
  const janela = p().locator('mat-dialog-container');
  await p().getByRole('button', { name: 'Salvar' }).click({ timeout: 5000 }).catch(async (e) => {
    throw new Error(`Salvar indisponível: campo "${await campo.inputValue()}", janela "${await janela.textContent()}"`, { cause: e });
  });
  await janela.waitFor({ state: 'detached' });
}

describe('Cartão', () => {
  it('configura com limite de R$ 5.000', async () => {
    await entrarComo(p(), 'dono@teste.local', '/configuracao');
    const contas = p().locator('app-passo-contas');
    await preencher(contas, 'Dia do fechamento', '3');
    await preencher(contas, 'Dia do vencimento', '10');
    await preencher(contas, 'Limite (R$, opcional)', '5.000,00');
    await contas.getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-categorias').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-perfil').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().getByRole('button', { name: 'Concluir agora' }).click();
    await p().waitForURL('**/painel');
    const cartao = await esperarValor(async () => (await documentosNoEmulador('contas')).find((c) => c.campos.tipo.stringValue === 'cartao'), (c) => !!c?.campos.limite);
    assert.equal(cartao.campos.limite.integerValue, '500000');
  });

  it('"Nova compra" no cartão: 10x informando o valor da parcela', async () => {
    await p().goto(`${URL_APP}/cartoes`);
    await p().getByRole('link', { name: 'Nova compra' }).click();
    await p().waitForURL(/\/lancar\?conta=/);
    await p().getByLabel('Valor (R$)').fill('99,90');
    await escolherOpcao(p(), 'Categoria', 'Compras');
    await p().getByLabel('Descrição (opcional)').fill('Geladeira');
    await escolherOpcao(p(), 'Parcelas', '10x');
    await p().getByRole('radio', { name: 'Valor da parcela' }).click();
    const previa = p().locator('.previa-parcelas');
    await previa.getByText(/10x de R\$\s99,90/).waitFor();
    await previa.getByText(/compra de R\$\s999,00/).waitFor();
    await previa.getByText(/parcela 1 na fatura de jan\/2027.*última \(10\) em out\/2027/).waitFor();
    await capturar(p(), 'v17-lancar-parcelado');
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('10 lançamentos criados.').waitFor();
    const ps = await esperarValor(() => parcelasDo('Geladeira'), (x) => x.length === 10);
    assert.ok(ps.every((x) => x.valor === 9990 && x.total === 10));
    assert.deepEqual([ps[0].fatura, ps[9].fatura], ['2027-01', '2027-10']);
  });

  it('compra já em andamento: parcela 4 de 6 em diante', async () => {
    await p().goto(`${URL_APP}/lancar`);
    await escolherOpcao(p(), 'Conta', 'Cartão');
    await p().getByLabel('Valor (R$)').fill('600,00');
    await escolherOpcao(p(), 'Categoria', 'Compras');
    await p().getByLabel('Descrição (opcional)').fill('Celular');
    await escolherOpcao(p(), 'Parcelas', '6x');
    await p().getByText('Compra já em andamento').click();
    await preencher(p(), 'Próxima parcela', '4');
    await p().locator('.previa-parcelas').getByText(/Lança 3 parcela\(s\) \(R\$\s300,00\)/).waitFor();
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('3 lançamentos criados.').waitFor();
    const ps = await esperarValor(() => parcelasDo('Celular'), (x) => x.length === 3);
    assert.deepEqual(ps.map((x) => [x.parcela, x.fatura, x.valor]), [[4, '2027-01', 10000], [5, '2027-02', 10000], [6, '2027-03', 10000]]);
  });

  it('Cartões: limite disponível, próximas faturas e parcelamentos em andamento', async () => {
    await p().goto(`${URL_APP}/cartoes`);
    const limite = p().locator('.bloco').filter({ hasText: 'Limite disponível' });
    // 999,00 + 300,00 = 1.299,00 usados -> 3.701,00 disponíveis
    await limite.getByText(/R\$\s1\.299,00 usados de R\$\s5\.000,00/).waitFor();
    assert.match((await limite.locator('strong').textContent()).replace(/ /g, ' '), /3\.701,00/);
    const proximas = p().getByRole('list', { name: 'Próximas faturas' });
    assert.equal(await proximas.locator('li').count(), 6);
    const parc = p().getByRole('list', { name: 'Parcelamentos em andamento' });
    await parc.getByText('Geladeira').waitFor();
    await parc.getByText(/0\/10 pagas · 10x de R\$\s99,90 · até out\/2027/).waitFor();
    await parc.getByText(/3\/6 pagas · 3x de R\$\s100,00 · até mar\/2027/).waitFor();
    await capturar(p(), 'v17-cartoes');
  });

  it('extrato: parcelas aparecem no mês em que são pagas', async () => {
    await p().goto(`${URL_APP}/extrato`);
    const bloco = p().getByRole('region', { name: 'Parcelas deste mês' });
    // dezembro é o mês da compra: nenhuma fatura vence nele
    await p().getByText('Geladeira').first().waitFor();
    assert.equal(await bloco.count(), 0);
    for (const _ of [1, 2]) await p().getByRole('button', { name: /próximo mês/i }).click();
    // fevereiro/2027: Geladeira 2/10 (99,90) + Celular 5/6 (100,00)
    await bloco.getByText('2/10').waitFor();
    await bloco.getByText('5/6').waitFor();
    assert.equal(await bloco.locator('li').count(), 2);
    await bloco.getByText(/vence em 10\/02/).first().waitFor();
    await p().getByText(/\+ R\$\s199,90 em faturas \(compras de outros meses\)/).waitFor();
    const total = p().getByRole('group', { name: 'Total previsto' });
    await total.getByText(/entra R\$\s0,00 · sai R\$\s199,90/).waitFor();
    assert.match((await total.locator('app-valor').textContent()).replace(/\u00a0/g, ' '), /−R\$ 199,90/);
    const faturas = p().getByRole('region', { name: 'Faturas do cartão' });
    await faturas.getByRole('link', { name: 'Ver fatura Cartão' }).getByText(/vence em 10\/02/).waitFor();
    assert.equal(await faturas.locator('li').count(), 1);
    await p().getByRole('button', { name: /^Versão .* é a mais recente$/ }).waitFor();
    await capturar(p(), 'v110-extrato-parcelas');
  });

  it('Dashboard: resumo do mês e dos próximos, e abre o extrato do mês escolhido', async () => {
    await p().goto(`${URL_APP}/dashboard`);
    const resumo = p().getByRole('region', { name: 'Resumo do mês' });
    const meses = resumo.getByRole('list', { name: 'Próximos meses' });
    await meses.waitFor();
    assert.equal(await meses.locator('li').count(), 3);
    await capturar(p(), 'v120-dashboard');
    // jan e fev: 99,90 + 100,00
    await meses.getByRole('button', { name: /fev\/2027.*sai R\$\s199,90/ }).click();
    const gasto = resumo.getByRole('list', { name: 'De onde vem o gasto' });
    await gasto.getByText(/R\$\s199,90 são parcelas/).waitFor();
    await resumo.getByRole('list', { name: 'Próximos compromissos' }).getByText('Fatura Cartão').waitFor();
    await capturar(p(), 'v120-dashboard-fevereiro');
    await p().setViewportSize({ width: 390, height: 844 });
    await resumo.evaluate((e) => e.scrollIntoView());
    await capturar(p(), 'v120-dashboard-celular');
    await p().setViewportSize({ width: 1280, height: 900 });
    await resumo.getByRole('link', { name: 'Ver extrato' }).click();
    await p().getByText('fevereiro de 2027').waitFor();
    await p().getByRole('group', { name: 'Total previsto' }).getByText(/sai R\$\s199,90/).waitFor();
  });

  it('Cartões: ajusta o valor da fatura e abre a compra para editar', async () => {
    const ajuste = async () => (await documentosNoEmulador('lancamentos')).filter((l) => l.campos.descricao?.stringValue === 'Ajuste da fatura' && !l.campos.excluidoEm?.stringValue && !l.campos.excluidoEm?.timestampValue);
    await p().goto(`${URL_APP}/cartoes`);
    // jan/2027: 99,90 + 100,00 = 199,90
    await ajustarPara('250,00');
    await p().locator('.plastico .total').getByText(/250,00/).waitFor();
    let docs = await esperarValor(ajuste, (x) => x.length === 1);
    assert.equal(docs[0].campos.valor.integerValue, '5010');
    await capturar(p(), 'v114-cartoes-ajuste');
    await ajustarPara('199,90');
    await p().locator('.plastico .total').getByText(/199,90/).waitFor();
    await esperarValor(ajuste, (x) => x.length === 0);
    await p().locator('mat-expansion-panel-header').first().click();
    await p().locator('.compras .editar').filter({ hasText: 'Geladeira' }).first().click();
    await p().waitForURL(/\/lancar\/.+de=cartoes/);
    await p().getByRole('link', { name: 'Cancelar' }).click();
    await p().waitForURL('**/cartoes');
  });

  it('Início: fatura vencida continua avisando, com número no menu, e o adiável some', async () => {
    await p().clock.setFixedTime(new Date('2027-01-15T12:00:00'));
    await p().goto(`${URL_APP}/painel`);
    const atencao = p().getByRole('region', { name: 'Atenção' });
    const vencida = atencao.getByRole('alert').filter({ hasText: /Fatura Cartão de R\$\s199,90 venceu há 5 dias/ });
    await vencida.waitFor();
    assert.equal(await vencida.getByRole('button', { name: 'Lembrar depois' }).count(), 0);
    const total = async () => Number(await p().locator('.numero-avisos.grave').first().textContent());
    const antes = await total();
    assert.ok(antes >= 2);
    await capturar(p(), 'v115-atencao');
    const adiaveis = atencao.getByRole('button', { name: 'Lembrar depois' });
    if (!(await adiaveis.count())) await atencao.getByRole('button', { name: /Ver todos/ }).click();
    await adiaveis.first().click();
    assert.equal(await esperarValor(total, (x) => x === antes - 1), antes - 1);
    await p().setViewportSize({ width: 390, height: 844 });
    await capturar(p(), 'v115-atencao-celular');
    await p().setViewportSize({ width: 1280, height: 900 });
    await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
  });

  it('Dashboard: indicadores, evolução do patrimônio e aviso de lançamento sem categoria', async () => {
    // O ajuste da fatura entra sem categoria: o aviso leva ao extrato filtrado.
    await p().goto(`${URL_APP}/cartoes`);
    await ajustarPara('250,00');
    await p().clock.setFixedTime(new Date('2027-01-15T12:00:00'));
    await p().goto(`${URL_APP}/dashboard`);
    const saude = p().getByRole('group', { name: 'Indicadores do mês' });
    await saude.getByText('sem entradas no mês').waitFor();
    await saude.getByText(/R\$\s199,90 em recorrentes e parcelas/).waitFor();
    // dez/2026 foi gravado nas visitas anteriores; o patrimônio é negativo
    const evolucao = p().getByRole('region', { name: 'Evolução do patrimônio' });
    await evolucao.getByRole('button', { name: 'Ver como tabela' }).click();
    await evolucao.getByRole('cell', { name: 'dez/2026' }).waitFor();
    assert.equal(await evolucao.locator('tbody tr').count(), 2);
    await evolucao.scrollIntoViewIfNeeded();
    await capturar(p(), 'v116-evolucao');
    await saude.scrollIntoViewIfNeeded();
    await capturar(p(), 'v116-indicadores');
    // o gráfico não pode alargar a coluna nem a página
    const cabe = () => p().evaluate(() => {
      const col = document.querySelector('.principal').getBoundingClientRect();
      return [...document.querySelectorAll('.principal > *')].every((e) => e.getBoundingClientRect().right <= col.right + 1) && document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth + 1;
    });
    assert.ok(await cabe());
    await p().setViewportSize({ width: 390, height: 844 });
    assert.ok(await esperarValor(cabe, Boolean));
    await capturar(p(), 'v116-indicadores-celular');
    await evolucao.scrollIntoViewIfNeeded();
    await capturar(p(), 'v116-evolucao-celular');
    await p().setViewportSize({ width: 1280, height: 900 });
    await p().goto(`${URL_APP}/painel`);
    const atencao = p().getByRole('region', { name: 'Atenção' });
    await atencao.waitFor();
    const aviso = atencao.locator('.aviso').filter({ hasText: '1 lançamento sem categoria em 12/2026' });
    if (!(await aviso.count())) await atencao.getByRole('button', { name: /Ver todos/ }).click();
    await aviso.getByRole('link', { name: 'Classificar' }).click();
    await p().waitForURL(/extrato\?mes=2026-12&categoria=sem/);
    await p().getByText('Ajuste da fatura').first().waitFor();
    assert.equal(await p().getByText('Geladeira').count(), 0);
    await p().clock.setFixedTime(new Date('2026-12-20T12:00:00'));
  });

  it('nenhum erro do Angular', () => {
    assert.deepEqual(b.erros, []);
  });
});
