import { totalDaFatura } from './cartao';
import { dadosDeExemplo } from './exemplo';
import { Cartao, Lancamento, PagamentoFatura } from './tipos';

describe('dados de exemplo', () => {
  for (const hoje of ['2026-12-30', '2027-03-01', '2027-02-28', '2027-05-10']) {
    it(`em ${hoje}: nada no futuro, sem IDs repetidos e faturas pagas pelo total`, () => {
      const d = dadosDeExemplo(hoje, 2);
      const lancamentos = d.lancamentos as unknown as Lancamento[];
      expect(lancamentos.length).toBeGreaterThan(30);
      expect(lancamentos.every((l) => l.data <= hoje && l.valor > 0 && !!l.contaId)).toBe(true);
      const ids = Object.values(d).flat().map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
      const cartao = d.contas[1] as unknown as Cartao;
      const pagas = d.pagamentosFatura as unknown as PagamentoFatura[];
      expect(pagas.length).toBeGreaterThanOrEqual(2);
      for (const p of pagas) expect(totalDaFatura(cartao, p.fatura, lancamentos)).toBe(p.valor);
      expect(d.config[0].configuracao.concluida).toBe(true);
    });
  }
});
