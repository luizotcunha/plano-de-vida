import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Dados } from '../dados/dados';
import { Visao } from '../dados/visao';
import { agendaDeLembretes, Cartao } from '../dominio';
import { preferenciaPorConta } from './conta-ativa';

export interface PreferenciasLembretes {
  ativo: boolean;
  diasAntes: number;
  hora: string;
  incluirContasFixas: boolean;
  fechamento: boolean;
  entradas: boolean;
  porDia: boolean;
  resumos: boolean;
}

const CHAVE = 'lembretes';
const CANAL = 'vencimentos';
const PADRAO: PreferenciasLembretes = { ativo: false, diasAntes: 3, hora: '09:00', incluirContasFixas: true, fechamento: true, entradas: true, porDia: true, resumos: true };

/**
 * Lembretes de vencimento de fatura (e contas fixas) por notificação local
 * no Android. Sem servidor: o próprio app agenda os próximos ~2 meses e
 * reagenda sempre que os dados mudam. Preferência por aparelho.
 */
@Injectable({ providedIn: 'root' })
export class Lembretes {
  private readonly dados = inject(Dados);
  private readonly visao = inject(Visao);
  readonly disponivel = Capacitor.isNativePlatform();
  private readonly guardadas = preferenciaPorConta<Partial<PreferenciasLembretes>>(CHAVE, {});
  readonly preferencias = computed<PreferenciasLembretes>(() => ({ ...PADRAO, ...this.guardadas.valor() }));
  readonly agendados = signal(0);
  readonly erro = signal<string | null>(null);

  private readonly agenda = computed(() => {
    const p = this.preferencias();
    if (!p.ativo || !this.dados.carregado()) return [];
    return agendaDeLembretes({
      agora: agoraLocal(),
      cartoes: this.dados.cartoes() as Cartao[],
      contas: this.dados.contas(),
      lancamentos: this.dados.lancamentos(),
      pagamentos: this.dados.pagamentosFatura(),
      recorrencias: this.dados.recorrencias(),
      diasAntes: p.diasAntes,
      hora: p.hora,
      incluirContasFixas: p.incluirContasFixas,
      negativo: this.visao.previsao().primeiroNegativo,
      avisarFechamento: p.fechamento,
      avisarEntradas: p.entradas,
      resumos: p.resumos,
      porDia: p.porDia && this.visao.previsao().seguroParaGastar.temEntrada ? this.visao.previsao().seguroParaGastar : null,
    });
  });

  private temporizador: ReturnType<typeof setTimeout> | null = null;

  iniciar(): void {
    if (!this.disponivel) return;
    void LocalNotifications.createChannel({
      id: CANAL,
      name: 'Vencimentos',
      description: 'Lembretes de faturas e contas a pagar',
      importance: 4,
    }).catch(() => undefined);
    // Sincroniza a agenda com o sistema (API externa) quando algo muda.
    effect(() => {
      const lista = this.agenda();
      const ativo = this.preferencias().ativo;
      untracked(() => this.reagendar(ativo ? lista : []));
    });
  }

  async alterar(p: Partial<PreferenciasLembretes>): Promise<void> {
    const novo = { ...this.preferencias(), ...p };
    if (p.ativo && this.disponivel) {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') {
        this.erro.set('Permita as notificações do Plano de Vida nas configurações do Android.');
        novo.ativo = false;
      } else this.erro.set(null);
    }
    this.guardadas.gravar(novo);
  }

  /** Manda uma notificação em alguns segundos, para conferir se chega. */
  async testar(): Promise<void> {
    try {
      await LocalNotifications.schedule({
        notifications: [{ id: 1, title: 'Plano de Vida', body: 'As notificações estão funcionando.', channelId: CANAL, schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true }, isExactNotification: false }],
      });
      this.erro.set(null);
    } catch (e) {
      this.erro.set(`Não foi possível enviar o teste: ${(e as Error).message}`);
    }
  }

  /** Cancela os lembretes anteriores e agenda os atuais (com atraso curto para juntar mudanças). */
  private reagendar(lista: ReturnType<typeof agendaDeLembretes>): void {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = setTimeout(async () => {
      try {
        const pendentes = await LocalNotifications.getPending();
        const nossos = pendentes.notifications.filter((n) => n.extra?.['app'] === 'plano-de-vida');
        if (nossos.length) await LocalNotifications.cancel({ notifications: nossos.map((n) => ({ id: n.id })) });
        if (lista.length) {
          await LocalNotifications.schedule({
            notifications: lista.map((l) => ({
              id: l.id,
              title: l.titulo,
              body: l.corpo,
              channelId: CANAL,
              schedule: { at: new Date(l.quando), allowWhileIdle: true },
              isExactNotification: false,
              extra: { app: 'plano-de-vida' },
            })),
          });
        }
        this.agendados.set(lista.length);
      } catch (e) {
        this.erro.set(`Não foi possível agendar os lembretes: ${(e as Error).message}`);
      }
    }, 1500);
  }
}

/** Data e hora local no formato AAAA-MM-DDTHH:mm. */
function agoraLocal(): string {
  const d = new Date();
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
}
