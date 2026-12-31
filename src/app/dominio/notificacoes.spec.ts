import { describe, expect, it } from 'vitest';
import { AvisoDoCelular, contaDoMovimento, jaLancado, lancamentoDoMovimento, lerAviso, ocultarCodigos } from './notificacoes';
import { Conta, Lancamento } from './tipos';

const FATURA = 'O valor vai entrar na próxima fatura do seu Cartão Mercado Pago.';
const quando = new Date(2026, 11, 30, 23, 30).getTime();
const aviso = (titulo: string, texto = '', app = 'com.mercadopago.wallet'): AvisoDoCelular => ({ id: 7, app, nomeApp: '', titulo, texto, categoria: '', quando });
const cartao = { id: 'k', tipo: 'cartao', nome: 'Cartão', ativa: true, diaFechamento: 29, diaVencimento: 4, faturaInicial: 0 } as unknown as Conta;
const banco = { id: 'b', tipo: 'conta', nome: 'Outro banco', ativa: true } as unknown as Conta;
const mp = { id: 'm', tipo: 'conta', nome: 'Mercado Pago', ativa: true } as unknown as Conta;

describe('avisos do Mercado Pago', () => {
  it('compra no cartão vira gasto na fatura', () => {
    const m = lerAviso(aviso('Você pagou R$ 10,99 a FARMACIA 1455', FATURA))!;
    expect(m).toMatchObject({ tipo: 'saida', valor: 1099, descricao: 'FARMACIA 1455', onde: 'cartao', data: '2026-12-30' });
    expect(contaDoMovimento(m, [banco, mp, cartao])?.id).toBe('k');
    // Fecha dia 29: a compra do dia 30 vai para a fatura seguinte.
    expect(lancamentoDoMovimento(m, cartao, null, [])).toMatchObject({ contaId: 'k', valor: 1099, fatura: '2027-02' });
  });

  it('sem falar em fatura, sai da conta do banco; aceita milhar e valor sem centavos', () => {
    const m = lerAviso(aviso('Você pagou R$ 1.234,50 a Loja'))!;
    expect(m).toMatchObject({ valor: 123450, onde: 'conta' });
    expect(contaDoMovimento(m, [banco, mp, cartao])?.id).toBe('m');
    expect(lancamentoDoMovimento(m, mp, 'c', [])).toMatchObject({ contaId: 'm', categoriaId: 'c', fatura: null });
    expect(lerAviso(aviso('Você recebeu R$ 480 de Fulano.'))).toMatchObject({ tipo: 'entrada', valor: 48000, descricao: 'Fulano' });
  });

  it('ignora cashback, propaganda, compra recusada, extrato e outros apps', () => {
    for (const [t, x] of [
      ['Você ganhou R$ 0,05 de cashback', 'Continue usando seu Cartão de Crédito Mercado Pago para ganhar mais.'],
      ['Saldo insuficiente na sua conta', 'Deposite dinheiro e pague R$ 848,85 para Mercado'],
      ['Aproveite seus R$ 480 disponivel!', 'Aproveite o Mercado Parcelado para comprar agora e pagar em até 12x'],
      ['Seu salário caiu e já está rendendo', 'Aproveite também as Reservas'],
      ['Seu extrato de conta em pdf está pronto', 'Baixe e confira quais foram suas transações.'],
    ]) expect(lerAviso(aviso(t, x))).toBeNull();
    expect(lerAviso(aviso('Você pagou R$ 10,99 a Loja', FATURA, 'com.whatsapp'))).toBeNull();
  });

  it('reconhece o que já foi lançado, com até um dia de diferença', () => {
    const m = lerAviso(aviso('Você pagou R$ 10,99 a Loja', FATURA))!;
    const l = { id: 'l', tipo: 'saida', valor: 1099, contaId: 'k', data: '2026-12-31' } as Lancamento;
    expect(jaLancado(m, 'k', [l])?.id).toBe('l');
    expect(jaLancado(m, 'k', [{ ...l, data: '2027-01-02' }])).toBeNull();
    expect(jaLancado(m, 'k', [{ ...l, excluidoEm: '2026-12-31' }])).toBeNull();
    expect(jaLancado(m, 'm', [l])).toBeNull();
  });

  it('esconde códigos de acesso, e só eles', () => {
    expect(ocultarCodigos('Seu código é 123-456. Não compartilhe.')).toBe('Seu código é ••••. Não compartilhe.');
    expect(ocultarCodigos('445566', 'Código de verificação 445566')).toBe('••••');
    expect(ocultarCodigos('Você pagou R$ 1234,50 a Loja')).toBe('Você pagou R$ 1234,50 a Loja');
  });
});
