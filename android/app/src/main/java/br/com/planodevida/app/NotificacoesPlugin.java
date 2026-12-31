package br.com.planodevida.app;

import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Liga a página ao LeitorNotificacoes: acesso, o que ler e a fila do que chegou. */
@CapacitorPlugin(name = "Notificacoes")
public class NotificacoesPlugin extends Plugin {

    @Override
    public void load() {
        LeitorNotificacoes.aoChegar = () -> notifyListeners("chegou", new JSObject());
    }

    @Override
    protected void handleOnDestroy() {
        LeitorNotificacoes.aoChegar = null;
    }

    private FilaNotificacoes fila() {
        return FilaNotificacoes.de(getContext());
    }

    @PluginMethod
    public void estado(PluginCall call) {
        boolean acesso = NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName());
        call.resolve(new JSObject().put("acesso", acesso));
    }

    /** Abre a tela do Android em que a pessoa libera (ou tira) o acesso. */
    @PluginMethod
    public void abrirAcesso(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Intent direto = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
                direto.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(getContext(), LeitorNotificacoes.class).flattenToString());
                getActivity().startActivity(direto);
                call.resolve();
                return;
            }
        } catch (RuntimeException e) {
            // celular sem essa tela: abre a lista
        }
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("Abra as configurações do Android e procure por \"Acesso a notificações\".");
        }
    }

    @PluginMethod
    public void configurar(PluginCall call) {
        String modo = call.getString("modo", FilaNotificacoes.NADA);
        fila().configurar(modo, call.getString("conta", ""));
        if (!FilaNotificacoes.NADA.equals(modo)) LeitorNotificacoes.lerAsDaTela();
        call.resolve();
    }

    @PluginMethod
    public void pegar(PluginCall call) {
        call.resolve(new JSObject().put("itens", fila().pegar(call.getInt("limite", 50))));
    }

    /** A página já guardou até este id: sai da fila. */
    @PluginMethod
    public void confirmar(PluginCall call) {
        // Não usar call.getLong: devolve o padrão quando o número é pequeno (chega como Integer).
        fila().confirmar(call.getData().optLong("ate", 0));
        call.resolve();
    }
}
