// Testes de ponta a ponta da Etapa 2: configuração, lançamentos, cartões, extrato e lixeira.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { abrirNavegador, capturar, documentosNoEmulador, entrarComo, escolherOpcao, esperarValor, FIRESTORE, limparBanco, opcaoEscolhida, preencher, URL_APP } from './util.mjs';

let b;
const p = () => b.pagina;

before(async () => {
  await limparBanco();
  b = await abrirNavegador();
});
after(async () => b?.navegador.close());

function mesAtualLongo() {
  const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const d = new Date();
  return { atual: `${meses[d.getMonth()]} de ${d.getFullYear()}`, d };
}

describe('Etapa 2', () => {
  it('configuração inicial: passo a passo com contas e cartões padrão', async () => {
    await entrarComo(p(), 'dono@teste.local', '/painel');
    await p().getByRole('heading', { name: 'Vamos começar' }).waitFor();
    await p().getByRole('link', { name: /Começar/ }).click();
    await p().getByRole('link', { name: 'Prefiro configurar tudo' }).click();
    await p().getByRole('heading', { name: 'Configuração' }).waitFor();

    // Contas: padrões
    const passoContas = p().locator('app-passo-contas');
    await passoContas.getByRole('textbox', { name: 'Nome' }).first().waitFor();
    const nomes = await passoContas.getByRole('textbox', { name: 'Nome' }).evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(nomes, ['Conta corrente', 'Dinheiro', 'Cartão']);
    await passoContas.getByLabel('Saldo (R$)').first().fill('1.000,00');
    await preencher(passoContas, 'Dia do fechamento', '3');
    await preencher(passoContas, 'Dia do vencimento', '10');
    await capturar(p(), 'config-contas');
    await passoContas.getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-categorias').getByRole('button', { name: 'Salvar e continuar' }).click();
    // Seus números (perfil)
    const perfil = p().locator('app-passo-perfil');
    await preencher(perfil, 'Aporte mensal (R$)', '1.500,00');
    await preencher(perfil, 'Gasto médio mensal inicial (R$)', '4.500,00');
    await perfil.getByRole('button', { name: 'Salvar e continuar' }).click();
    // Metas, patrimônio e investimentos (opcionais)
    await p().locator('app-passo-metas').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().locator('app-passo-patrimonio').getByRole('button', { name: 'Salvar e continuar' }).click();
    await p().getByText('Soma das partes: 100% (deve ser 100%)').waitFor();
    await capturar(p(), 'config-premissas');
    await p().locator('app-passo-premissas').getByRole('button', { name: 'Salvar e concluir' }).click();
    await p().waitForURL('**/painel');
    await assert.rejects(p().getByText('Falta terminar a configuração inicial.').waitFor({ timeout: 1500 }));

    const contas = await documentosNoEmulador('contas');
    assert.equal(contas.length, 3);
    const cc = contas.find((c) => c.campos.nome.stringValue === 'Conta corrente');
    assert.equal(cc.campos.saldoInicial.integerValue, '100000');
    assert.ok((await documentosNoEmulador('categorias')).length >= 10);
  });

  it('lança compra parcelada no cartão: 1 lançamento por parcela', async () => {
    await p().getByRole('link', { name: 'Lançar' }).click();
    await p().getByRole('heading', { name: 'Lançar' }).waitFor();
    await p().getByLabel('Valor (R$)').fill('300,00');
    await escolherOpcao(p(), 'Conta', 'Cartão');
    await escolherOpcao(p(), 'Categoria', 'Alimentação');
    await escolherOpcao(p(), 'Parcelas', '3x');
    await p().getByLabel('Descrição (opcional)').fill('Mercado parcelado');
    await capturar(p(), 'lancar');
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('3 lançamentos criados.').waitFor();

    // também uma saída simples na conta corrente
    await escolherOpcao(p(), 'Conta', 'Conta corrente');
    await p().getByLabel('Valor (R$)').fill('50,00');
    await escolherOpcao(p(), 'Categoria', 'Transporte');
    await p().getByRole('button', { name: 'Lançar', exact: true }).click();
    await p().getByText('Lançado.').waitFor();

    await p().waitForTimeout(500);
    const lanc = await documentosNoEmulador('lancamentos');
    assert.equal(lanc.length, 4);
    const parcelas = lanc.filter((l) => l.campos.totalParcelas?.integerValue === '3');
    assert.deepEqual(parcelas.map((l) => l.campos.valor.integerValue).sort(), ['10000', '10000', '10000']);
    assert.equal(new Set(parcelas.map((l) => l.campos.fatura.stringValue)).size, 3);
  });

  it('abrir Lançar direto (recarregando) já vem com a última conta e categoria', async () => {
    await p().goto(`${URL_APP}/lancar`);
    await p().getByLabel('Valor (R$)').waitFor();
    assert.equal(await esperarValor(() => opcaoEscolhida(p(), 'Conta'), (t) => t.includes('Conta corrente')), 'Conta corrente');
    assert.match(await opcaoEscolhida(p(), 'Categoria'), /Transporte/);
  });

  it('a despesa muda de mês conforme o pagamento da fatura', async () => {
    const { atual } = mesAtualLongo();
    await p().getByRole('link', { name: 'Cartões' }).click();
    await p().getByRole('heading', { name: 'Cartões' }).waitFor();
    const painel = p().locator('mat-expansion-panel').filter({ hasText: 'R$ 100,00' }).first();
    await painel.locator('mat-expansion-panel-header').click();
    const info = painel.locator('.info');
    const antes = (await info.textContent()) ?? '';
    assert.match(antes, /previsão: mês do vencimento/);
    assert.ok(!antes.includes(atual), `antes de pagar não deveria contar em ${atual}: ${antes}`);

    await painel.getByRole('button', { name: /Pagar R\$ 100,00/ }).click();
    await p().getByRole('dialog').getByRole('button', { name: 'Pagar' }).click();
    await p().getByText('Fatura paga. As compras dela ficaram travadas.').waitFor();
    const paga = p().locator('mat-expansion-panel').filter({ hasText: 'Paga em' }).first();
    await paga.locator('mat-expansion-panel-header').click();
    await paga.getByText(`Despesa conta em ${atual}.`).waitFor();
    await capturar(p(), 'cartoes');
    assert.equal((await documentosNoEmulador('pagamentosFatura')).length, 1);
  });

  it('extrato: parcela de fatura paga fica travada; excluir este e os próximos', async () => {
    await p().getByRole('link', { name: 'Extrato', exact: true }).click();
    await p().getByRole('heading', { name: 'Extrato' }).waitFor();
    await p().getByText('Mercado parcelado').first().waitFor();
    assert.equal(await p().locator('.dia .lancamento').count(), 4);
    assert.equal(await p().locator('.dia .lancamento .cadeado').count(), 1);
    // a parcela paga neste mês também aparece no bloco de parcelas
    assert.equal(await p().getByRole('region', { name: 'Parcelas deste mês' }).getByText(/paga em/).count(), 1);
    await capturar(p(), 'extrato');
    if (process.env.CAPTURAS) {
      await p().setViewportSize({ width: 390, height: 844 });
      await capturar(p(), 'extrato-celular');
      await p().goto(`${URL_APP}/lancar`);
      await p().getByLabel('Valor (R$)').waitFor();
      await capturar(p(), 'lancar-celular');
      await p().setViewportSize({ width: 1280, height: 900 });
      await p().goto(`${URL_APP}/extrato`);
      await p().getByText('Mercado parcelado').first().waitFor();
    }

    await p().locator('.dia .lancamento').filter({ hasText: '2/3' }).click();
    await p().getByRole('button', { name: 'Excluir' }).click();
    await p().getByRole('button', { name: 'Este e os próximos (2)' }).click();
    await p().getByText('2 lançamentos na lixeira.').waitFor();
    assert.equal(await esperarValor(() => p().locator('.dia .lancamento').count(), (n) => n === 2), 2);

    // busca sem acento
    await p().getByRole('button', { name: 'Mostrar busca' }).click();
    await p().getByLabel('Buscar').fill('transporte');
    assert.equal(await esperarValor(() => p().locator('.dia .lancamento').count(), (n) => n === 1), 1);
    await p().getByRole('button', { name: 'Limpar filtros' }).click();
  });

  it('lixeira: restaura um item', async () => {
    await p().goto(`${URL_APP}/lixeira`);
    await p().getByRole('heading', { name: 'Lixeira' }).waitFor();
    await p().getByText(/Mercado parcelado \(2\/3\)/).waitFor();
    assert.equal(await p().getByRole('button', { name: 'Restaurar' }).count(), 2);
    await p().locator('li').filter({ hasText: '(2/3)' }).getByRole('button', { name: 'Restaurar' }).click();
    await p().getByText('Restaurado.').waitFor();
    await p().locator('li').filter({ hasText: '(2/3)' }).waitFor({ state: 'detached' });
    assert.equal(await p().getByRole('button', { name: 'Restaurar' }).count(), 1);
    await p().waitForTimeout(500);
    const lanc = await documentosNoEmulador('lancamentos');
    assert.equal(lanc.filter((l) => !('nullValue' in (l.campos.excluidoEm ?? { nullValue: null }))).length, 1);
  });

  it('desfazer pagamento destrava a compra', async () => {
    await p().getByRole('link', { name: 'Cartões' }).click();
    const paga = p().locator('mat-expansion-panel').filter({ hasText: 'Paga em' }).first();
    await paga.locator('mat-expansion-panel-header').click();
    await paga.getByRole('button', { name: 'Desfazer pagamento' }).click();
    await p().getByRole('dialog').getByRole('button', { name: 'Desfazer' }).click();
    await p().getByText('Pagamento desfeito.').waitFor();
    await p().getByRole('link', { name: 'Extrato', exact: true }).click();
    await p().getByText('Mercado parcelado').first().waitFor();
    assert.equal(await esperarValor(() => p().locator('.lancamento .cadeado').count(), (n) => n === 0), 0);
  });

  it('ao abrir, apaga de vez o que está há mais de 30 dias na lixeira', async () => {
    const [qualquer] = await documentosNoEmulador('contas');
    const base = qualquer.caminho.replace(/\/contas\/[^/]+$/, '');
    const antigo = new Date(Date.now() - 31 * 86400000).toISOString();
    const recente = new Date(Date.now() - 2 * 86400000).toISOString();
    for (const [id, excluidoEm] of [['velha', antigo], ['nova', recente]]) {
      await fetch(`${FIRESTORE}/v1/${base}/metas?documentId=${id}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            nome: { stringValue: `Meta ${id}` },
            valorHoje: { integerValue: '100' },
            guardadoInicial: { integerValue: '0' },
            prazo: { stringValue: '2030-01-01' },
            criadoEm: { stringValue: antigo },
            excluidoEm: { stringValue: excluidoEm },
            atualizadoEm: { timestampValue: new Date().toISOString() },
          },
        }),
      });
    }
    await p().goto(`${URL_APP}/ajustes`);
    await p().getByRole('button', { name: 'Recarregar tudo' }).click();
    await p().goto(`${URL_APP}/lixeira`);
    await p().getByText('Meta nova').waitFor();
    // recarrega o app: a limpeza roda ao abrir, com os dados carregados
    await p().reload();
    await p().getByText('Meta nova').waitFor();
    let nomes = [];
    for (let i = 0; i < 20; i++) {
      nomes = (await documentosNoEmulador('metas')).map((d) => d.campos.nome.stringValue);
      if (!nomes.includes('Meta velha')) break;
      await p().waitForTimeout(250);
    }
    assert.deepEqual(nomes, ['Meta nova']);
    assert.equal(await p().getByText('Meta velha').count(), 0);
  });

  it('nenhum erro do Angular durante os testes', () => {
    assert.deepEqual(b.erros, []);
  });
});
