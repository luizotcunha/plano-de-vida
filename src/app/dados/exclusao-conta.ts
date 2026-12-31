import { inject, Injectable } from '@angular/core';
import { clearIndexedDbPersistence, collection, deleteDoc, doc, getDocsFromServer, limit, Query, query, terminate, where, writeBatch } from 'firebase/firestore';
import { apagarLocais, apagarLocaisDe } from '../core/armazenamento-local';
import { Autenticacao } from '../core/autenticacao';
import { FIREBASE } from '../core/firebase';
import { COLECOES, MAXIMO_POR_LOTE } from './colecoes';
import { Dados } from './dados';
import { COLECAO_NOTIFICACOES } from './notificacoes';

/** Apaga a conta e tudo o que é dela, no servidor e neste aparelho. Não tem volta. */
@Injectable({ providedIn: 'root' })
export class ExclusaoConta {
  private readonly fb = inject(FIREBASE);
  private readonly auth = inject(Autenticacao);
  private readonly dados = inject(Dados);

  /**
   * Quem chama já confirmou a identidade (auth.confirmarIdentidade). O login é
   * o último a sair: se algo falhar no meio, dá para entrar e repetir.
   */
  async excluir(): Promise<void> {
    const uid = this.auth.usuario()?.uid;
    if (!uid) throw new Error('Entre na sua conta para excluir.');
    // Para de ouvir e de gravar sozinho, para nada ser recriado no meio.
    this.dados.pausar();
    try {
      // O perfil sai por último: enquanto existe, a conta não parece nova.
      for (const nome of [...COLECOES].reverse()) await this.apagarTudo(collection(this.fb.db, 'usuarios', uid, nome));
      await this.apagarTudo(collection(this.fb.db, 'usuarios', uid, COLECAO_NOTIFICACOES));
      await this.apagarTudo(query(collection(this.fb.db, 'relatos'), where('uid', '==', uid)));
      await deleteDoc(doc(this.fb.db, 'diretorio', uid));
      await this.auth.apagarLogin();
    } catch (e) {
      this.dados.retomar();
      throw e;
    }
    // Daqui em diante a conta já não existe: limpa o que ficou no aparelho.
    apagarLocais('cursor:'); // o cache é de todas as contas do aparelho: as outras baixam de novo
    apagarLocais('erros-recentes');
    apagarLocaisDe(uid);
    await terminate(this.fb.db)
      .then(() => clearIndexedDbPersistence(this.fb.db))
      .catch(() => undefined);
  }

  private async apagarTudo(consulta: Query): Promise<void> {
    for (;;) {
      const r = await getDocsFromServer(query(consulta, limit(MAXIMO_POR_LOTE)));
      if (r.empty) return;
      const lote = writeBatch(this.fb.db);
      for (const d of r.docs) lote.delete(d.ref);
      await lote.commit();
    }
  }
}
