import { inject, Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { addDoc, collection, deleteDoc, doc, getDocsFromServer, limit, orderBy, query, serverTimestamp, Timestamp } from 'firebase/firestore';
import { VERSAO_APP } from '../versao';
import { Autenticacao } from './autenticacao';
import { FIREBASE } from './firebase';

export type TipoRelato = 'problema' | 'sugestao';
export interface Relato {
  id: string;
  email: string;
  tipo: TipoRelato;
  texto: string;
  detalhes: string | null;
  versao: string;
  plataforma: string;
  quando: Date | null;
}

/** "Relatar problema": cada pessoa envia o seu; só o dono do app lê todos. */
@Injectable({ providedIn: 'root' })
export class Relatos {
  private readonly fb = inject(FIREBASE);
  private readonly auth = inject(Autenticacao);

  /** Termina quando o servidor recebeu (offline, quem chama avisa antes). */
  async enviar(tipo: TipoRelato, texto: string, detalhes: string): Promise<void> {
    const u = this.auth.usuario();
    if (!u?.email) throw new Error('Entre na sua conta para enviar.');
    await addDoc(collection(this.fb.db, 'relatos'), {
      uid: u.uid,
      email: u.email,
      tipo,
      texto: texto.trim().slice(0, 2000),
      detalhes: detalhes.slice(0, 4000) || null,
      versao: VERSAO_APP,
      plataforma: Capacitor.isNativePlatform() ? 'android' : 'web',
      criadoEm: serverTimestamp(),
    });
  }

  async listar(): Promise<Relato[]> {
    const r = await getDocsFromServer(query(collection(this.fb.db, 'relatos'), orderBy('criadoEm', 'desc'), limit(100)));
    return r.docs.map((d) => {
      const q = d.get('criadoEm');
      return { ...(d.data() as Omit<Relato, 'id' | 'quando'>), id: d.id, quando: q instanceof Timestamp ? q.toDate() : null };
    });
  }

  async apagar(id: string): Promise<void> {
    await deleteDoc(doc(this.fb.db, 'relatos', id));
  }
}
