/** Textos do ícone de informação: o que é, em palavras simples, e como o app calcula. */
export const EXPLICACOES = {
  seguro: {
    titulo: 'Seguro para gastar',
    texto: 'Quanto você pode gastar até a próxima entrada de dinheiro sem faltar para o que já está marcado.',
    conta: 'Saldo das contas hoje, menos as contas a pagar e faturas previstas até a data mostrada. Gastos do dia a dia que você ainda não lançou não estão descontados.',
  },
  atencao: {
    titulo: 'Atenção',
    texto: 'O que pede alguma ação sua, do mais grave para o menos grave.',
    conta: 'O X esconde o aviso por alguns dias. Os graves, em vermelho, só somem quando o problema é resolvido.',
  },
  mes: {
    titulo: 'Entra, sai e sobra',
    texto: 'Como o mês deve terminar, juntando o que já aconteceu com o que ainda está previsto.',
    conta: 'O cartão conta no mês em que a fatura é paga ou vence, e não no dia da compra. A sobra já desconta os aportes. Transferências e ajustes de saldo não entram.',
  },
  categorias: {
    titulo: 'Gastos por categoria',
    texto: 'Onde o dinheiro do mês está indo, do maior gasto para o menor.',
    conta: 'Soma o que saiu das contas, as faturas do mês e as recorrentes previstas. A barra compara cada categoria com a maior. A média usa os 3 meses completos anteriores.',
  },
  proximos: {
    titulo: 'O que vem por aí',
    texto: 'As próximas entradas e saídas que o app já conhece.',
    conta: 'Vêm das recorrentes, das faturas em aberto e dos lançamentos com data futura.',
  },
  contas: {
    titulo: 'Contas',
    texto: 'Quanto há em cada conta hoje, pelo que está lançado no app.',
    conta: 'Se o banco mostrar outro valor, use "Conferir": o app cria um ajuste com a diferença.',
  },
  poupanca: {
    titulo: 'Taxa de poupança',
    texto: 'De tudo o que entra no mês, a parte que não vira gasto. Quanto maior, melhor.',
    conta: '(Entradas − saídas) ÷ entradas. Se for negativa, você gasta mais do que entra.',
  },
  comprometida: {
    titulo: 'Renda comprometida',
    texto: 'A parte do que entra que já tem dono antes de o mês começar. Quanto menor, mais folga.',
    conta: '(Recorrentes de saída + parcelas do cartão) ÷ entradas do mês.',
  },
  comparacao: {
    titulo: 'Gasto contra o mês anterior',
    texto: 'Quanto você gasta a mais (+) ou a menos (−) do que no mês anterior.',
    conta: 'Compara as saídas do mês, com as previstas, com o que saiu no mês anterior inteiro.',
  },
  origem: {
    titulo: 'De onde vem o gasto',
    texto: 'Por onde o dinheiro sai: direto da conta, pelas recorrentes ou pela fatura do cartão.',
    conta: '"Recorrentes que faltam" são as que ainda vão cair neste mês.',
  },
  historico: {
    titulo: 'Entrou e saiu por mês',
    texto: 'Quando a linha do que saiu fica acima da linha do que entrou, o mês fechou no vermelho.',
    conta: 'Mostra até 6 meses, desde o início do uso. O mês atual inclui o que está previsto.',
  },
  futuro: {
    titulo: 'Próximos meses',
    texto: 'Como os próximos três meses devem fechar com o que já está cadastrado. Toque em um para ver os detalhes.',
    conta: 'O valor maior é a sobra do mês; "contas" é o saldo previsto no último dia. Gastos do dia a dia que não são recorrentes não entram, então a realidade costuma ser menor.',
  },
  patrimonio: {
    titulo: 'Patrimônio líquido',
    texto: 'O que você tem menos o que você deve. Negativo quer dizer que as dívidas de hoje são maiores do que os bens cadastrados.',
    conta: 'Contas + reserva + investimentos + bens − dívidas − faturas em aberto, inclusive parcelas que ainda vão vencer. Salários futuros não entram.',
  },
  evolucao: {
    titulo: 'Evolução do patrimônio',
    texto: 'Se o seu patrimônio está crescendo ou diminuindo ao longo dos meses.',
    conta: 'O app guarda o valor de cada mês em que você o abre.',
  },
  faturas: {
    titulo: 'Próximas faturas',
    texto: 'O que falta pagar no cartão, por vencimento.',
    conta: 'Inclui as parcelas já lançadas nos meses seguintes e desconta pagamentos feitos em parte.',
  },
  reserva: {
    titulo: 'Reserva de emergência',
    texto: 'Dinheiro guardado para imprevistos, como ficar sem renda.',
    conta: 'A ideal é o seu gasto médio mensal vezes os meses de reserva escolhidos na configuração. O gasto médio é o do seu mês típico (veja em Meus números) ou, com menos de 3 meses completos de uso, o valor que você informou.',
  },
  tipico: {
    titulo: 'Seu mês típico',
    texto: 'Como deve ser um mês comum seu daqui para a frente, se você continuar gastando como agora.',
    conta: 'Usa até 6 meses de gastos. O mês atual é o que mais pesa, e cada mês anterior pesa metade do seguinte. As entradas são as recorrentes cadastradas ou, sem elas, a média.',
  },
  tipicoCategorias: {
    titulo: 'Quanto vou gastar por mês',
    texto: 'O valor esperado em cada categoria. Mude o que não vai se repetir, e tudo nesta tela e na Projeção se ajusta.',
    conta: 'Categoria com recorrente que cobre a maior parte dela usa a recorrente. O que apareceu em um só mês passado fica fora. O resto é a média, com mais peso para o mês atual.',
  },
  tipicoSaldo: {
    titulo: 'Seu saldo em 12 meses',
    texto: 'Uma linha mostra só o que já está marcado. A outra soma os gastos do dia a dia e costuma ficar mais perto da realidade.',
    conta: 'Parte da Previsão e desconta, em cada mês, o que falta para chegar ao seu gasto típico (e soma o que falta das entradas típicas). É uma estimativa: gastos no cartão podem pesar um mês depois.',
  },
  compra: {
    titulo: 'Posso comprar?',
    texto: 'Mostra se a compra cabe sem deixar suas contas negativas nos próximos 12 meses, contando os seus gastos típicos.',
    conta: 'À vista, desconta agora. Parcelada, desconta uma parcela por mês a partir do mês que vem, sem juros.',
  },
  objetivos: {
    titulo: 'Objetivos com esse ritmo',
    texto: 'Quanto você precisa juntar, pelo seu gasto real, e em quanto tempo chega lá guardando tudo o que sobra.',
    conta: 'Reserva: gasto típico vezes os meses escolhidos. Viver de renda: 12 meses de gasto divididos pela taxa de retirada, com o rendimento do cenário base. Um objetivo de cada vez.',
  },
  aporte: {
    titulo: 'Sugestão do aporte',
    texto: 'Uma forma de dividir o valor que você planeja guardar por mês.',
    conta: 'Primeiro completa a reserva, depois as metas e, por fim, o longo prazo, com as porcentagens da configuração. É um exemplo, não uma recomendação de investimento.',
  },
} as const satisfies Record<string, { titulo: string; texto: string; conta: string }>;

export type Termo = keyof typeof EXPLICACOES;
