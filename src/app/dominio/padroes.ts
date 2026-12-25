import { Cenario, NomeCenario, Perfil } from './tipos';

/** Contas iniciais (seção 2), que podem ser renomeadas. */
export const CONTAS_INICIAIS = [
  { nome: 'Conta corrente', tipo: 'conta' as const },
  { nome: 'Dinheiro', tipo: 'conta' as const },
  { nome: 'Cartão', tipo: 'cartao' as const },
];

export const CATEGORIAS_PADRAO: { nome: string; tipo: 'entrada' | 'saida' }[] = [
  { nome: 'Salário', tipo: 'entrada' },
  { nome: 'Renda extra', tipo: 'entrada' },
  { nome: 'Rendimentos', tipo: 'entrada' },
  { nome: 'Pensão', tipo: 'entrada' },
  { nome: 'Outras entradas', tipo: 'entrada' },
  { nome: 'Moradia', tipo: 'saida' },
  { nome: 'Alimentação', tipo: 'saida' },
  { nome: 'Transporte', tipo: 'saida' },
  { nome: 'Saúde', tipo: 'saida' },
  { nome: 'Educação', tipo: 'saida' },
  { nome: 'Lazer', tipo: 'saida' },
  { nome: 'Compras', tipo: 'saida' },
  { nome: 'Assinaturas', tipo: 'saida' },
  { nome: 'Impostos e taxas', tipo: 'saida' },
  { nome: 'Pensão', tipo: 'saida' },
  { nome: 'Outras saídas', tipo: 'saida' },
];

/**
 * Premissas de exemplo (mesmas da planilha). São hipóteses, não
 * recomendação de investimento.
 */
export const CENARIOS_EXEMPLO: Record<NomeCenario, Cenario> = {
  pessimista: { inflacao: 550, ajuste: -200 },
  base: { inflacao: 450, ajuste: 0 },
  otimista: { inflacao: 350, ajuste: 150 },
};

export type DadosPerfil = Omit<Perfil, 'id' | 'criadoEm' | 'atualizadoEm' | 'excluidoEm'>;

export function perfilPadrao(hoje: string, versaoDados: number): DadosPerfil {
  return {
    versaoDados,
    inicioUso: hoje,
    idade: 30,
    anoBase: Number(hoje.slice(0, 4)),
    idadeAlvo: 60,
    aporteMensal: 0,
    crescimentoAporte: 200,
    rendaDesejada: 0,
    taxaRetirada: 400,
    mesesReserva: 6,
    pctReserva: 3000,
    gastoMedioManual: 0,
    ultimaCopia: null,
    configuracao: { passo: 0, concluida: false },
    cenarios: structuredClone(CENARIOS_EXEMPLO),
    classes: [{ nome: 'Carteira', percentual: 10000, rendimento: 900 }],
  };
}

/**
 * Categorias que passaram a ser padrão depois que o usuário já configurou o app.
 * Entram uma vez, com ID fixo (dois aparelhos não duplicam); se o usuário
 * excluir, não voltam (a exclusão fica no documento).
 */
export const CATEGORIAS_NOVAS: { id: string; nome: string; tipo: 'entrada' | 'saida' }[] = [
  { id: 'padrao-pensao-saida', nome: 'Pensão', tipo: 'saida' },
  { id: 'padrao-pensao-entrada', nome: 'Pensão', tipo: 'entrada' },
];
