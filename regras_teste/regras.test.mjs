// Testes das regras do Firestore (seção 8). Rodar com: npm run test:regras
import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  query,
  where,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const DONO = 'uid-dono';
const OUTRO = 'uid-outro';

let ambiente;
const [host, porta] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');

before(async () => {
  const regras = readFileSync('firestore.rules', 'utf8').replace(/uid == '[^']*'; \/\/ DONO/, `uid == '${DONO}'; // DONO`);

  ambiente = await initializeTestEnvironment({
    projectId: 'demo-regras',
    firestore: { rules: regras, host, port: Number(porta) },
  });
});

after(async () => {
  await ambiente?.cleanup();
});

beforeEach(async () => {
  await ambiente.clearFirestore();
});

const token = (email, extra = {}) => ({ email, email_verified: true, ...extra });
const dbDono = () => ambiente.authenticatedContext(DONO, token('dono@exemplo.com')).firestore();
const dbOutro = () => ambiente.authenticatedContext(OUTRO, token('outro@exemplo.com')).firestore();
const dbAnonimo = () => ambiente.unauthenticatedContext().firestore();
const USUARIA = 'uid-usuaria';
const dbUsuaria = (extra = {}) => ambiente.authenticatedContext(USUARIA, token('usuaria@exemplo.com', extra)).firestore();
const ficha = (extra = {}) => ({
  email: 'usuaria@exemplo.com',
  nome: 'Usuária',
  plataforma: 'web',
  versao: '1.5.0',
  primeiroAcesso: serverTimestamp(),
  ultimoAcesso: serverTimestamp(),
  ...extra,
});

const comum = () => ({ criadoEm: '2026-12-25T10:00:00.000Z', atualizadoEm: serverTimestamp(), excluidoEm: null });

const lancamento = (extra = {}) => ({
  ...comum(),
  tipo: 'saida',
  data: '2026-12-25',
  valor: 1050,
  contaId: 'cc',
  categoriaId: 'cat1',
  descricao: 'Mercado',
  ...extra,
});

const caminho = (uid, colecao, id) => `usuarios/${uid}/${colecao}/${id}`;

async function semear(colecao, id, dados) {
  await ambiente.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), caminho(DONO, colecao, id)), dados);
  });
}

describe('vários usuários', () => {
  it('qualquer conta Google usa só os próprios dados', async () => {
    const db = dbUsuaria();
    await assertSucceeds(setDoc(doc(db, caminho(USUARIA, 'lancamentos', 'l1')), lancamento()));
    await assertSucceeds(getDoc(doc(db, caminho(USUARIA, 'lancamentos', 'l1'))));
  });

  it('ninguém lê os dados de outro, nem o dono', async () => {
    await semear('lancamentos', 'l1', { ...lancamento(), atualizadoEm: new Date() });
    await assertFails(getDoc(doc(dbUsuaria(), caminho(DONO, 'lancamentos', 'l1'))));
    await assertFails(getDocs(collection(dbUsuaria(), `usuarios/${DONO}/lancamentos`)));
    await assertSucceeds(setDoc(doc(dbUsuaria(), caminho(USUARIA, 'lancamentos', 'l9')), lancamento()));
    await assertFails(getDoc(doc(dbDono(), caminho(USUARIA, 'lancamentos', 'l9'))));
    await assertFails(getDoc(doc(dbOutro(), caminho(USUARIA, 'lancamentos', 'l9'))));
    await assertFails(getDocs(collection(dbDono(), 'usuarios')));
  });

  it('e-mail não verificado não entra', async () => {
    const db = dbUsuaria({ email_verified: false });
    await assertFails(setDoc(doc(db, caminho(USUARIA, 'lancamentos', 'l1')), lancamento()));
  });
});

describe('diretório de uso', () => {
  it('cada um grava a própria ficha e lê só a própria', async () => {
    const db = dbUsuaria();
    await assertSucceeds(setDoc(doc(db, 'diretorio', USUARIA), ficha()));
    await assertSucceeds(getDoc(doc(db, 'diretorio', USUARIA)));
    await assertSucceeds(setDoc(doc(db, 'diretorio', USUARIA), { ultimoAcesso: serverTimestamp(), ultimaAlteracao: serverTimestamp() }, { merge: true }));
  });

  it('só o dono lista as fichas; os outros não veem e-mails de ninguém', async () => {
    await assertSucceeds(setDoc(doc(dbUsuaria(), 'diretorio', USUARIA), ficha()));
    await assertSucceeds(getDocs(collection(dbDono(), 'diretorio')));
    await assertSucceeds(getDoc(doc(dbDono(), 'diretorio', USUARIA)));
    await assertFails(getDocs(collection(dbUsuaria(), 'diretorio')));
    await assertFails(getDocs(collection(dbOutro(), 'diretorio')));
    await assertFails(getDoc(doc(dbOutro(), 'diretorio', USUARIA)));
    await assertFails(getDocs(collection(dbAnonimo(), 'diretorio')));
  });

  it('não dá para gravar a ficha de outro, fingir outro e-mail, inventar datas ou campos', async () => {
    const db = dbUsuaria();
    await assertFails(setDoc(doc(db, 'diretorio', OUTRO), ficha()));
    await assertFails(setDoc(doc(db, 'diretorio', USUARIA), ficha({ email: 'dono@exemplo.com' })));
    await assertFails(setDoc(doc(db, 'diretorio', USUARIA), ficha({ ultimoAcesso: new Date('2020-01-01') })));
    await assertFails(setDoc(doc(db, 'diretorio', USUARIA), ficha({ admin: true })));
    await assertFails(setDoc(doc(db, 'diretorio', USUARIA), ficha({ plataforma: 'ios' })));
    await assertFails(setDoc(doc(db, 'diretorio', USUARIA), ficha({ nome: 'x'.repeat(81) })));
    await assertSucceeds(setDoc(doc(db, 'diretorio', USUARIA), ficha()));
    await assertFails(setDoc(doc(db, 'diretorio', USUARIA), { primeiroAcesso: new Date('2020-01-01') }, { merge: true }));
    await assertFails(setDoc(doc(dbDono(), 'diretorio', USUARIA), { nome: 'Outro' }, { merge: true }));
    await assertFails(deleteDoc(doc(dbOutro(), 'diretorio', USUARIA)));
    await assertSucceeds(deleteDoc(doc(dbDono(), 'diretorio', USUARIA)));
  });

  it('quem exclui a conta apaga a própria ficha', async () => {
    const db = dbUsuaria();
    await assertSucceeds(setDoc(doc(db, 'diretorio', USUARIA), ficha()));
    await assertSucceeds(deleteDoc(doc(db, 'diretorio', USUARIA)));
  });
});

describe('relatos de problema', () => {
  const relato = (extra = {}) => ({ uid: USUARIA, email: 'usuaria@exemplo.com', tipo: 'problema', texto: 'Não abre', detalhes: null, versao: '1.23.0', plataforma: 'web', criadoEm: serverTimestamp(), ...extra });

  it('cada um envia, vê e apaga só os seus; o dono lê e apaga todos', async () => {
    const db = dbUsuaria();
    await assertSucceeds(setDoc(doc(db, 'relatos', 'r1'), relato()));
    await assertSucceeds(getDocs(query(collection(db, 'relatos'), where('uid', '==', USUARIA))));
    await assertFails(getDocs(collection(db, 'relatos')));
    await assertFails(getDoc(doc(dbOutro(), 'relatos', 'r1')));
    await assertFails(deleteDoc(doc(dbOutro(), 'relatos', 'r1')));
    await assertFails(getDocs(collection(dbAnonimo(), 'relatos')));
    await assertFails(updateDoc(doc(db, 'relatos', 'r1'), { texto: 'mudei' }));
    await assertSucceeds(getDocs(collection(dbDono(), 'relatos')));
    await assertSucceeds(deleteDoc(doc(db, 'relatos', 'r1')));
    await assertSucceeds(setDoc(doc(db, 'relatos', 'r2'), relato()));
    await assertSucceeds(deleteDoc(doc(dbDono(), 'relatos', 'r2')));
  });

  it('recusa se passar por outro, texto vazio ou grande e campos a mais', async () => {
    const db = dbUsuaria();
    for (const x of [{ uid: OUTRO }, { email: 'dono@exemplo.com' }, { texto: '' }, { texto: 'x'.repeat(2001) }, { detalhes: 'x'.repeat(4001) }, { tipo: 'outro' }, { criadoEm: new Date('2020-01-01') }, { extra: 1 }]) {
      await assertFails(setDoc(doc(db, 'relatos', 'r3'), relato(x)));
    }
    await assertFails(setDoc(doc(dbUsuaria({ email_verified: false }), 'relatos', 'r3'), relato()));
  });
});

describe('avisos do celular', () => {
  const lote = (extra = {}) => ({ criadoEm: serverTimestamp(), itens: [{ app: 'a', titulo: 't', texto: 'x', quando: 1 }], ...extra });

  it('só o dono grava, na própria conta; ninguém mais lê', async () => {
    await assertSucceeds(setDoc(doc(dbDono(), caminho(DONO, 'notificacoes', 'n1')), lote()));
    await assertSucceeds(getDocs(collection(dbDono(), `usuarios/${DONO}/notificacoes`)));
    await assertFails(getDoc(doc(dbOutro(), caminho(DONO, 'notificacoes', 'n1'))));
    await assertFails(setDoc(doc(dbOutro(), caminho(OUTRO, 'notificacoes', 'n1')), lote()));
    await assertFails(setDoc(doc(dbDono(), caminho(OUTRO, 'notificacoes', 'n1')), lote()));
    await assertSucceeds(deleteDoc(doc(dbDono(), caminho(DONO, 'notificacoes', 'n1'))));
  });

  it('recusa formato errado', async () => {
    for (const x of [{ itens: [] }, { itens: Array(51).fill({ app: 'a' }) }, { itens: 'x' }, { criadoEm: new Date('2020-01-01') }, { extra: 1 }]) {
      await assertFails(setDoc(doc(dbDono(), caminho(DONO, 'notificacoes', 'n2')), lote(x)));
    }
  });
});

describe('acesso', () => {
  it('dono lê e grava os próprios dados', async () => {
    const db = dbDono();
    await assertSucceeds(setDoc(doc(db, caminho(DONO, 'lancamentos', 'l1')), lancamento()));
    await assertSucceeds(getDoc(doc(db, caminho(DONO, 'lancamentos', 'l1'))));
    await assertSucceeds(deleteDoc(doc(db, caminho(DONO, 'lancamentos', 'l1'))));
  });

  it('outro usuário não lê nem grava nada do dono', async () => {
    await semear('lancamentos', 'l1', { ...lancamento(), atualizadoEm: new Date() });
    const db = dbOutro();
    await assertFails(getDoc(doc(db, caminho(DONO, 'lancamentos', 'l1'))));
    await assertFails(setDoc(doc(db, caminho(DONO, 'lancamentos', 'l2')), lancamento()));
    await assertFails(deleteDoc(doc(db, caminho(DONO, 'lancamentos', 'l1'))));
  });

  it('outro usuário usa o próprio espaço, com as mesmas validações de formato', async () => {
    await assertSucceeds(setDoc(doc(dbOutro(), caminho(OUTRO, 'lancamentos', 'l1')), lancamento()));
    await assertFails(setDoc(doc(dbOutro(), caminho(OUTRO, 'lancamentos', 'l2')), lancamento({ valor: 'muito' })));
  });

  it('sem login, tudo negado', async () => {
    await semear('lancamentos', 'l1', { ...lancamento(), atualizadoEm: new Date() });
    await assertFails(getDoc(doc(dbAnonimo(), caminho(DONO, 'lancamentos', 'l1'))));
    await assertFails(setDoc(doc(dbAnonimo(), caminho(DONO, 'lancamentos', 'l2')), lancamento()));
  });

  it('fora de usuarios/{uid}, tudo negado', async () => {
    await assertFails(setDoc(doc(dbDono(), 'qualquer/coisa'), { a: 1 }));
    await assertFails(getDoc(doc(dbDono(), `usuarios/${DONO}`)));
    await assertFails(setDoc(doc(dbDono(), `usuarios/${DONO}`), { a: 1 }));
  });

  it('com as regras publicadas (UID real do dono), um usuário de teste não acessa', async () => {
    const regras = readFileSync('firestore.rules', 'utf8');
    assert.match(regras, /uid == '[A-Za-z0-9]{20,}'; \/\/ DONO/, 'regras publicadas com o UID do dono');
    const amb = await initializeTestEnvironment({
      projectId: 'demo-regras-sem-dono',
      firestore: { rules: regras, host, port: Number(porta) },
    });
    const db = amb.authenticatedContext(DONO).firestore();
    await assertFails(setDoc(doc(db, caminho(DONO, 'lancamentos', 'l1')), lancamento()));
    await assertFails(getDoc(doc(db, caminho(DONO, 'lancamentos', 'l1'))));
    await amb.cleanup();
  });

  it('coleção desconhecida é recusada', async () => {
    await assertFails(setDoc(doc(dbDono(), caminho(DONO, 'outra', 'x')), comum()));
  });
});

describe('formato dos lançamentos', () => {
  const gravar = (dados, id = 'l1') => setDoc(doc(dbDono(), caminho(DONO, 'lancamentos', id)), dados);

  it('aceita lançamentos válidos de cada tipo', async () => {
    await assertSucceeds(gravar(lancamento({ tipo: 'entrada' }), 'a'));
    await assertSucceeds(gravar(lancamento({ tipo: 'aporte', destinoAporte: 'longoPrazo' }), 'b'));
    await assertSucceeds(gravar(lancamento({ tipo: 'aporte', destinoAporte: 'meta', metaId: 'm1' }), 'c'));
    await assertSucceeds(gravar(lancamento({ tipo: 'transferencia', contaDestinoId: 'din' }), 'd'));
    await assertSucceeds(
      gravar(lancamento({ contaId: 'c1', fatura: '2027-01', parcela: 1, totalParcelas: 3, grupoId: 'g' }), 'e'),
    );
  });

  it('valor deve ser inteiro (centavos)', async () => {
    await assertFails(gravar(lancamento({ valor: 10.5 })));
    await assertFails(gravar(lancamento({ valor: '1050' })));
  });

  it('valor zero é recusado', async () => {
    await assertFails(gravar(lancamento({ valor: 0 })));
  });

  it('estorno (negativo) só em compra de cartão', async () => {
    await assertSucceeds(gravar(lancamento({ valor: -500, contaId: 'c1', fatura: '2027-01' })));
    await assertFails(gravar(lancamento({ valor: -500 }), 'l2'));
    await assertFails(gravar(lancamento({ tipo: 'entrada', valor: -500, fatura: '2027-01' }), 'l3'));
  });

  it('data e fatura no formato certo', async () => {
    await assertFails(gravar(lancamento({ data: '25/12/2026' })));
    await assertFails(gravar(lancamento({ data: '2026-13-01' })));
    await assertFails(gravar(lancamento({ fatura: '2027-1' })));
  });

  it('tipo e destino do aporte com valores permitidos', async () => {
    await assertFails(gravar(lancamento({ tipo: 'outro' })));
    await assertFails(gravar(lancamento({ tipo: 'aporte' })));
    await assertFails(gravar(lancamento({ tipo: 'aporte', destinoAporte: 'meta' })));
  });

  it('transferência precisa de conta destino diferente', async () => {
    await assertFails(gravar(lancamento({ tipo: 'transferencia' })));
    await assertFails(gravar(lancamento({ tipo: 'transferencia', contaDestinoId: 'cc' })));
  });

  it('atualizadoEm deve ser o horário do servidor', async () => {
    await assertFails(gravar({ ...lancamento(), atualizadoEm: new Date('2026-01-01') }));
    const semCampo = lancamento();
    delete semCampo.atualizadoEm;
    await assertFails(gravar(semCampo));
  });

  it('atualização também é validada', async () => {
    await assertSucceeds(gravar(lancamento()));
    const ref = doc(dbDono(), caminho(DONO, 'lancamentos', 'l1'));
    await assertSucceeds(updateDoc(ref, { valor: 2000, atualizadoEm: serverTimestamp() }));
    await assertFails(updateDoc(ref, { valor: 2000 })); // sem atualizadoEm novo
    await assertFails(updateDoc(ref, { valor: 1.5, atualizadoEm: serverTimestamp() }));
    // excluir (lixeira) e restaurar
    await assertSucceeds(
      updateDoc(ref, { excluidoEm: '2026-12-25T11:00:00.000Z', atualizadoEm: serverTimestamp() }),
    );
    await assertSucceeds(updateDoc(ref, { excluidoEm: null, atualizadoEm: serverTimestamp() }));
  });
});

describe('formato das outras coleções', () => {
  const gravar = (colecao, id, dados) => setDoc(doc(dbDono(), caminho(DONO, colecao, id)), dados);

  it('contas e cartões', async () => {
    const conta = { ...comum(), tipo: 'conta', nome: 'Conta corrente', ativa: true, saldoInicial: 0, dataSaldo: '2026-12-25' };
    const cartao = {
      ...comum(),
      tipo: 'cartao',
      nome: 'Cartão',
      ativa: true,
      diaFechamento: 3,
      diaVencimento: 10,
      faturaInicial: 0,
      faturaInicialMes: null,
    };
    await assertSucceeds(gravar('contas', 'cc', conta));
    await assertSucceeds(gravar('contas', 'c1', cartao));
    await assertFails(gravar('contas', 'x1', { ...conta, saldoInicial: 1.5 }));
    await assertFails(gravar('contas', 'x2', { ...cartao, diaFechamento: 32 }));
    await assertSucceeds(gravar('contas', 'c2', { ...cartao, limite: 500000 }));
    await assertSucceeds(gravar('contas', 'c3', { ...cartao, limite: null }));
    await assertFails(gravar('contas', 'x3', { ...cartao, limite: -1 }));
    await assertFails(gravar('contas', 'x4', { ...cartao, limite: 'alto' }));
    await assertFails(gravar('contas', 'x3', { ...conta, tipo: 'poupanca' }));
    await assertFails(gravar('contas', 'x4', { ...conta, nome: '' }));
  });

  it('pagamento de fatura com ID fixo cartao_AAAA-MM', async () => {
    const pag = { ...comum(), cartaoId: 'c1', fatura: '2027-01', contaId: 'cc', data: '2027-01-10', valor: 13050 };
    await assertSucceeds(gravar('pagamentosFatura', 'c1_2027-01', pag));
    await assertFails(gravar('pagamentosFatura', 'aleatorio', pag));
  });

  it('metas, categorias, patrimônio e histórico', async () => {
    await assertSucceeds(gravar('metas', 'm1', { ...comum(), nome: 'Viagem', valorHoje: 400000, guardadoInicial: 0, prazo: '2027-12-31' }));
    await assertFails(gravar('metas', 'm2', { ...comum(), nome: 'Viagem', valorHoje: -1, guardadoInicial: 0, prazo: '2027-12-31' }));
    await assertSucceeds(gravar('categorias', 'k1', { ...comum(), nome: 'Mercado', tipo: 'saida', ordem: 1, ativa: true }));
    await assertFails(gravar('categorias', 'k2', { ...comum(), nome: 'Mercado', tipo: 'gasto', ordem: 1, ativa: true }));
    await assertSucceeds(gravar('patrimonio', 'p1', { ...comum(), nome: 'Reserva', tipo: 'reserva', saldo: 300000, dataSaldo: '2026-12-25' }));
    await assertSucceeds(gravar('historicoPatrimonio', '2026-12', { ...comum(), mes: '2026-12', valor: 800000 }));
    await assertFails(gravar('historicoPatrimonio', '2026-13', { ...comum(), mes: '2026-13', valor: 800000 }));
  });

  it('perfil e config/app', async () => {
    const perfil = {
      ...comum(),
      versaoDados: 1,
      idade: 30,
      anoBase: 2026,
      idadeAlvo: 60,
      aporteMensal: 150000,
      crescimentoAporte: 200,
      rendaDesejada: 500000,
      taxaRetirada: 400,
      mesesReserva: 6,
      pctReserva: 3000,
      gastoMedioManual: 450000,
      inicioUso: '2026-12-25',
      ultimaCopia: null,
      cenarios: { base: { inflacao: 450, ajuste: 0 } },
      classes: [],
    };
    await assertSucceeds(gravar('config', 'perfil', perfil));
    await assertFails(gravar('config', 'perfil', { ...perfil, taxaRetirada: 0.04 }));
    await assertFails(gravar('config', 'outro', perfil));
    await assertSucceeds(gravar('config', 'app', { ...comum(), versaoAndroid: '0.1.0' }));
  });
});

describe('auditoria: campos extras, tamanhos e criadoEm', () => {
  const gravar = (colecao, id, dados) => setDoc(doc(dbDono(), caminho(DONO, colecao, id)), dados);

  it('recusa campos fora do contrato', async () => {
    await assertFails(gravar('lancamentos', 'l1', lancamento({ lixo: 'x' })));
    await assertFails(gravar('metas', 'm1', { ...comum(), nome: 'A', valorHoje: 1, guardadoInicial: 0, prazo: '2027-01-01', extra: 1 }));
  });

  it('recusa IDs e textos grandes demais', async () => {
    await assertFails(gravar('lancamentos', 'l1', lancamento({ contaId: 'x'.repeat(101) })));
    await assertFails(gravar('lancamentos', 'l2', lancamento({ descricao: 'x'.repeat(201) })));
    await assertFails(gravar('lancamentos', 'l3', { ...lancamento(), criadoEm: 'x'.repeat(41) }));
    await assertFails(gravar('config', 'app', { ...comum(), versaoAndroid: 'x'.repeat(21) }));
  });

  it('criadoEm não pode mudar depois de criado', async () => {
    await assertSucceeds(gravar('lancamentos', 'l1', lancamento()));
    const ref = doc(dbDono(), caminho(DONO, 'lancamentos', 'l1'));
    await assertFails(updateDoc(ref, { criadoEm: '2020-01-01T00:00:00.000Z', atualizadoEm: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { descricao: 'ok', atualizadoEm: serverTimestamp() }));
  });
});

describe('v1.1: ajuste, recorrências, regras e importação', () => {
  const gravar = (colecao, id, dados) => setDoc(doc(dbDono(), caminho(DONO, colecao, id)), dados);

  it('ajuste de saldo aceita valor negativo, mas não zero nem com fatura', async () => {
    await assertSucceeds(gravar('lancamentos', 'a1', lancamento({ tipo: 'ajuste', valor: -850, categoriaId: null })));
    await assertSucceeds(gravar('lancamentos', 'a2', lancamento({ tipo: 'ajuste', valor: 1200, categoriaId: null })));
    await assertFails(gravar('lancamentos', 'a3', lancamento({ tipo: 'ajuste', valor: 0 })));
    await assertFails(gravar('lancamentos', 'a4', lancamento({ tipo: 'ajuste', valor: -10, fatura: '2027-01' })));
  });

  it('lançamento gerado por recorrência ou importado', async () => {
    await assertSucceeds(gravar('lancamentos', 'r1_2026-12', lancamento({ recorrenciaId: 'r1' })));
    await assertSucceeds(gravar('lancamentos', 'i1', lancamento({ importadoId: 'x:abc123' })));
    await assertFails(gravar('lancamentos', 'i2', lancamento({ importadoId: 'x'.repeat(101) })));
  });

  it('recorrência válida e inválida', async () => {
    const r = { ...comum(), descricao: 'Aluguel', tipo: 'saida', valor: 150000, contaId: 'cc', categoriaId: 'mor', dia: 5, inicio: '2026-12', fim: null, ultimoMesGerado: null, ativa: true };
    await assertSucceeds(gravar('recorrencias', 'r1', r));
    await assertFails(gravar('recorrencias', 'r2', { ...r, dia: 32 }));
    await assertFails(gravar('recorrencias', 'r3', { ...r, valor: 0 }));
    await assertFails(gravar('recorrencias', 'r4', { ...r, tipo: 'transferencia' }));
    await assertSucceeds(gravar('recorrencias', 'r5', { ...r, diaUtil: 'anterior' }));
    await assertSucceeds(gravar('recorrencias', 'r6', { ...r, diaUtil: 'proximo' }));
    await assertSucceeds(gravar('recorrencias', 'r7', { ...r, diaUtil: null }));
    await assertFails(gravar('recorrencias', 'r8', { ...r, diaUtil: 'qualquer' }));
    await assertFails(gravar('recorrencias', 'r5', { ...r, tipo: 'aporte' }));
    await assertFails(gravar('recorrencias', 'r6', { ...r, extra: 1 }));
  });

  it('regra de categoria', async () => {
    await assertSucceeds(gravar('regras', 'g1', { ...comum(), contem: 'uber', categoriaId: 'transp', tipo: 'saida' }));
    await assertFails(gravar('regras', 'g2', { ...comum(), contem: '', categoriaId: 'transp', tipo: 'saida' }));
    await assertFails(gravar('regras', 'g3', { ...comum(), contem: 'uber', categoriaId: 'transp', tipo: 'aporte' }));
  });
});

