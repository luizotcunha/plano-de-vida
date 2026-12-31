import { comprasPositivas, lerCsv, lerExtrato } from './importacao';

/** Arquivos montados à mão, no jeito que cada banco costuma exportar (não são arquivos reais). */
const resumo = (csv: string) => lerCsv(csv).transacoes.map((t) => [t.data, t.valor, t.descricao]);

describe('CSV de vários bancos', () => {
  it('fatura com title e amount: é cartão, com compras positivas', () => {
    const e = lerCsv('date,title,amount\n2026-12-02,Padaria,12.50\n2026-12-03,Loja - Parcela 2/5,100.00\n2026-12-05,Pagamento recebido,-300.00');
    expect(e.cartao).toBe(true);
    expect(e.comprasPositivas).toBe(true);
    expect(e.transacoes[1]).toMatchObject({ valor: 10000, parcela: 2, totalParcelas: 5 });
    expect(e.transacoes[0].parcela).toBeUndefined();
  });
  it('conta com identificador no meio', () => {
    expect(resumo('Data,Valor,Identificador,Descrição\n01/12/2026,-50.00,6500-aa,Transferência enviada\n02/12/2026,1200.00,6500-bb,Salário')).toEqual([
      ['2026-12-01', -5000, 'Transferência enviada'],
      ['2026-12-02', 120000, 'Salário'],
    ]);
  });
  it('texto antes do cabeçalho, histórico e descrição separados', () => {
    expect(resumo(' Extrato Conta Corrente \nConta ;123\nPeríodo ;01/12/2026 a 31/12/2026\nSaldo ;1.000,00\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n03/12/2026;Pix enviado;Mercado;-1.234,56;10,00')).toEqual([
      ['2026-12-03', -123456, 'Pix enviado - Mercado'],
    ]);
  });
  it('crédito e débito em colunas separadas, sem as linhas de saldo', () => {
    expect(resumo('Extrato de: Ag: 1 | Conta: 2\nData;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)\n01/12/2026;SALDO ANTERIOR;;;;100,00\n02/12/2026;PIX RECEBIDO;1;500,00;;600,00\n03/12/2026;CONTA DE LUZ;2;;-150,00;450,00')).toEqual([
      ['2026-12-02', 50000, 'PIX RECEBIDO'],
      ['2026-12-03', -15000, 'CONTA DE LUZ'],
    ]);
    expect(resumo('Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)\n02/12/2026,02/12/2026,Pix enviado,Fulano,0.00,25.00,10.00')).toEqual([['2026-12-02', -2500, 'Pix enviado - Fulano']]);
  });
  it('sem cabeçalho: data;descrição;valor', () => {
    expect(resumo('01/12/2026;PADARIA CENTRAL;-12,34\n02/12/2026;SALDO DO DIA;100,00\n03/12/2026;TED;99,00')).toEqual([
      ['2026-12-01', -1234, 'PADARIA CENTRAL'],
      ['2026-12-03', 9900, 'TED'],
    ]);
  });
  it('fatura com valor em dólar e coluna de parcela: usa o valor em reais', () => {
    const e = lerCsv('Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)\n01/12/2026;X;1234;Lojas;LOJA;1/3;0;0;89.90\n02/12/2026;X;1234;Lojas;CAFE;Única;0;0;7.50');
    expect(e.cartao).toBe(true);
    expect(e.transacoes.map((t) => [t.valor, t.descricao, t.parcela])).toEqual([[8990, 'LOJA', 1], [750, 'CAFE', undefined]]);
  });
  it('mantém o ID de importações antigas e recusa o que não é extrato', () => {
    const [t] = lerCsv('Data;Descrição;Valor\n01/12/2026;Mercado;-10,00').transacoes;
    const [comDetalhe] = lerCsv('Data;Histórico;Descrição;Valor\n01/12/2026;Mercado;Loja 1;-10,00').transacoes;
    expect(comDetalhe.id).toBe(t.id);
    expect(comDetalhe.descricao).toBe('Mercado - Loja 1');
    expect(() => lerExtrato('nome;idade\nana;30')).toThrow(/colunas/);
    expect(() => lerCsv('')).toThrow(/vazio/);
    expect(comprasPositivas([])).toBe(false);
  });
});
