import { ativo, Centavos, DataISO, ItemPatrimonio, Lancamento } from './tipos';

function somaAportes(
  lancamentos: readonly Lancamento[],
  destino: 'reserva' | 'longoPrazo',
  depoisDe: DataISO,
  hoje: DataISO,
): Centavos {
  return lancamentos.reduce(
    (soma, l) =>
      ativo(l) && l.tipo === 'aporte' && l.destinoAporte === destino && l.data > depoisDe && l.data <= hoje
        ? soma + l.valor
        : soma,
    0,
  );
}

function atualPorTipo(
  itens: readonly ItemPatrimonio[],
  lancamentos: readonly Lancamento[],
  tipo: 'reserva' | 'investimento',
  hoje: DataISO,
): Centavos {
  const doTipo = itens.filter((i) => i.tipo === tipo);
  const saldo = doTipo.reduce((s, i) => s + i.saldo, 0);
  // Aportes contam depois da data de saldo mais recente dos itens do tipo.
  const ultimaData = doTipo.reduce((d, i) => (i.dataSaldo > d ? i.dataSaldo : d), '0000-00-00');
  return saldo + somaAportes(lancamentos, tipo === 'reserva' ? 'reserva' : 'longoPrazo', ultimaData, hoje);
}

/** Reserva atual = saldo dos itens de reserva + aportes "reserva" depois da data desse saldo. */
export function reservaAtual(
  itens: readonly ItemPatrimonio[],
  lancamentos: readonly Lancamento[],
  hoje: DataISO,
): Centavos {
  return atualPorTipo(itens, lancamentos, 'reserva', hoje);
}

/** Investimentos atuais = saldo dos itens de investimento + aportes "longo prazo" depois. */
export function investimentosAtuais(
  itens: readonly ItemPatrimonio[],
  lancamentos: readonly Lancamento[],
  hoje: DataISO,
): Centavos {
  return atualPorTipo(itens, lancamentos, 'investimento', hoje);
}

/** Patrimônio líquido = bens + investimentos + reserva - dívidas (saldos informados). */
export function patrimonioLiquido(itens: readonly ItemPatrimonio[]): Centavos {
  return itens.reduce((s, i) => (i.tipo === 'divida' ? s - i.saldo : s + i.saldo), 0);
}
