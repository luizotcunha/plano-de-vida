package br.com.planodevida.app;

import android.app.Notification;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Set;

/**
 * Lê os avisos dos outros apps, só com o acesso liberado nas configurações do
 * Android e só o que a pessoa escolheu nos Ajustes (ver FilaNotificacoes).
 */
public class LeitorNotificacoes extends NotificationListenerService {

    /** Apps de banco cujas frases o app sabe ler (src/app/dominio/notificacoes.ts). */
    private static final Set<String> BANCOS = Set.of("com.mercadopago.wallet");
    private static final int TITULO = 200;
    private static final int TEXTO = 1000;

    private static volatile LeitorNotificacoes ligado;
    /** Avisa a página, se ela estiver aberta. */
    static volatile Runnable aoChegar;

    /** Lê o que já está na tela (ao ligar nos Ajustes). */
    static void lerAsDaTela() {
        LeitorNotificacoes l = ligado;
        if (l != null) l.varrer();
    }

    @Override
    public void onListenerConnected() {
        ligado = this;
        varrer();
    }

    @Override
    public void onListenerDisconnected() {
        ligado = null;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (guardar(sbn)) avisar();
    }

    private void varrer() {
        try {
            boolean alguma = false;
            for (StatusBarNotification sbn : getActiveNotifications()) alguma |= guardar(sbn);
            if (alguma) avisar();
        } catch (RuntimeException e) {
            // o Android desligou o acesso no meio
        }
    }

    private static void avisar() {
        Runnable r = aoChegar;
        if (r != null) r.run();
    }

    private boolean guardar(StatusBarNotification sbn) {
        FilaNotificacoes fila = FilaNotificacoes.de(this);
        String modo = fila.modo();
        String app = sbn.getPackageName();
        if (FilaNotificacoes.NADA.equals(modo) || app.equals(getPackageName())) return false;
        if (!FilaNotificacoes.TODAS.equals(modo) && !BANCOS.contains(app)) return false;
        Notification n = sbn.getNotification();
        // Fora: música tocando, download em andamento e o "resumo" de um grupo.
        if (sbn.isOngoing() || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return false;
        Bundle x = n.extras;
        String titulo = texto(x.getCharSequence(Notification.EXTRA_TITLE), TITULO);
        CharSequence longo = x.getCharSequence(Notification.EXTRA_BIG_TEXT);
        String corpo = texto(longo != null ? longo : x.getCharSequence(Notification.EXTRA_TEXT), TEXTO);
        if (titulo.isEmpty() && corpo.isEmpty()) return false;
        String chave = sbn.getKey() + "|" + titulo + "|" + corpo;
        return fila.guardar(chave, app, nome(app), titulo, corpo, n.category == null ? "" : n.category, sbn.getPostTime());
    }

    private static String texto(CharSequence t, int limite) {
        if (t == null) return "";
        String s = t.toString().trim();
        return s.length() > limite ? s.substring(0, limite) : s;
    }

    private String nome(String app) {
        try {
            PackageManager pm = getPackageManager();
            return texto(pm.getApplicationLabel(pm.getApplicationInfo(app, 0)), 80);
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }
}
