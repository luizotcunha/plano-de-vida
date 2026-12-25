import { inject, Injectable } from '@angular/core';
import { Dados } from '../dados/dados';
import { COLECOES, VERSAO_DADOS } from '../dados/colecoes';
import {
  ativo,
  Cartao,
  despesasPorMes,
  Lancamento,
  lerCopia,
  mesDaData,
  montarCopia,
  nomeArquivoCopia,
  ResultadoLeitura,
  resumoDoMes,
  saldosDasContas,
  ValoresOrcamento,
} from '../dominio';
import { Arquivos } from './arquivos';
import { Relogio } from './relogio';

const FORMATO_REAIS = '#,##0.00';
const TIPOS: Record<string, string> = { entrada: 'Entrada', saida: 'Saída', aporte: 'Aporte', transferencia: 'Transferência', ajuste: 'Ajuste de saldo' };

/** Exportar Excel, baixar cópia (JSON) e ler cópia para restaurar. */
@Injectable({ providedIn: 'root' })
export class Exportacao {
  private readonly dados = inject(Dados);
  private readonly arquivos = inject(Arquivos);
  private readonly relogio = inject(Relogio);

  /** Baixa a cópia completa (funciona offline, a partir do cache) e marca a data. */
  async baixarCopia(): Promise<void> {
    await this.dados.aguardarCarregamento(); // cópia nunca sai incompleta
    const hoje = this.relogio.hoje();
    const copia = montarCopia(VERSAO_DADOS, this.relogio.agoraISO(), this.dados.todasAsColecoes());
    await this.arquivos.salvar(nomeArquivoCopia(hoje), JSON.stringify(copia, null, 2), 'application/json');
    if (this.dados.perfil() && !this.dados.versaoMaisNova()) this.dados.atualizar('config', 'perfil', { ultimaCopia: hoje });
  }

  lerCopia(texto: string): ResultadoLeitura {
    return lerCopia(texto, VERSAO_DADOS, COLECOES);
  }

  /** Exporta os dados em Excel (.xlsx). A biblioteca só é carregada aqui. */
  async exportarExcel(): Promise<void> {
    await this.dados.aguardarCarregamento();
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const hoje = this.relogio.hoje();
    const nomes = this.dados.nomes();
    const contas = this.dados.contas();
    const lancamentos = this.dados.lancamentos();
    const pagamentos = this.dados.pagamentosFatura();
    const reais = (centavos: number) => ({ value: centavos / 100, type: Number, format: FORMATO_REAIS });
    const data = (iso: string) => iso.split('-').reverse().join('/');
    const titulo = (texto: string) => ({ value: texto, fontWeight: 'bold' as const });

    const linhasLanc = [...lancamentos]
      .sort((a, b) => a.data.localeCompare(b.data))
      .map((l: Lancamento) => [
        data(l.data),
        TIPOS[l.tipo],
        l.descricao ?? '',
        nomes.get(l.categoriaId ?? '') ?? '',
        nomes.get(l.contaId) ?? '',
        nomes.get(l.contaDestinoId ?? '') ?? '',
        l.fatura ?? '',
        l.totalParcelas ? `${l.parcela}/${l.totalParcelas}` : '',
        reais(l.tipo === 'entrada' || l.tipo === 'ajuste' ? l.valor : -l.valor),
      ]);

    const meses = new Set<string>(lancamentos.map((l) => mesDaData(l.data)));
    for (const m of despesasPorMes(contas, lancamentos, pagamentos).keys()) meses.add(m);
    const linhasMes = [...meses].sort().map((m) => {
      const r = resumoDoMes(m, contas, lancamentos, pagamentos);
      return [m, reais(r.entradas), reais(r.saidas), reais(r.aportes), reais(r.sobra)];
    });

    const ano = Number(hoje.slice(0, 4));
    const orc = this.dados.todos('orcamentos').find((o) => o.id === String(ano)) as
      | { valores?: ValoresOrcamento }
      | undefined;
    const linhasOrc = this.dados.categoriasAtivas().map((c) => [
      c.nome,
      c.tipo === 'entrada' ? 'Entrada' : 'Saída',
      ...Array.from({ length: 12 }, (_, i) => reais(orc?.valores?.[c.id]?.[i] ?? 0)),
    ]);

    const sheets = [
      {
        sheet: 'Lançamentos',
        data: [['Data', 'Tipo', 'Descrição', 'Categoria', 'Conta', 'Conta destino', 'Fatura', 'Parcela', 'Valor (R$)'].map(titulo), ...linhasLanc],
        columns: [{ width: 11 }, { width: 13 }, { width: 30 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 9 }, { width: 8 }, { width: 14 }],
      },
      {
        sheet: 'Resumo mensal',
        data: [['Mês', 'Entradas', 'Saídas', 'Aportes', 'Sobra'].map(titulo), ...linhasMes],
        columns: [{ width: 10 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }],
      },
      {
        sheet: 'Contas',
        data: [
          ['Conta', `Saldo em ${data(hoje)}`].map(titulo),
          ...saldosDasContas(contas, lancamentos, pagamentos, hoje).map((s) => [s.conta.nome, reais(s.saldo)]),
          [],
          ['Cartão', 'Fecha dia', 'Vence dia'].map(titulo),
          ...contas.filter((c): c is Cartao => c.tipo === 'cartao' && ativo(c)).map((c) => [c.nome, c.diaFechamento, c.diaVencimento]),
        ],
        columns: [{ width: 22 }, { width: 16 }, { width: 10 }],
      },
      {
        sheet: `Orçamento ${ano}`,
        data: [
          ['Categoria', 'Tipo', 'jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'].map(titulo),
          ...linhasOrc,
        ],
        columns: [{ width: 22 }, { width: 9 }, ...Array(12).fill({ width: 12 })],
      },
      {
        sheet: 'Metas',
        data: [
          ['Meta', 'Valor hoje', 'Guardado inicial', 'Prazo'].map(titulo),
          ...this.dados.metas().map((m) => [m.nome, reais(m.valorHoje), reais(m.guardadoInicial), data(m.prazo)]),
        ],
        columns: [{ width: 24 }, { width: 14 }, { width: 16 }, { width: 11 }],
      },
      {
        sheet: 'Patrimônio',
        data: [
          ['Item', 'Tipo', 'Saldo', 'Data do saldo'].map(titulo),
          ...this.dados.patrimonio().map((i) => [i.nome, i.tipo, reais(i.saldo), data(i.dataSaldo)]),
        ],
        columns: [{ width: 24 }, { width: 14 }, { width: 14 }, { width: 13 }],
      },
    ];
    const blob = await writeXlsxFile(sheets).toBlob();
    await this.arquivos.salvar(`plano-de-vida-${hoje}.xlsx`, blob);
  }
}
