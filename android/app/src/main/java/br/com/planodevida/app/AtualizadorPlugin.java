package br.com.planodevida.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Atualização do app pelos Releases do GitHub: baixa o APK, confere o SHA-256
 * e entrega ao instalador do Android (que só aceita APK assinado com a mesma chave).
 */
@CapacitorPlugin(name = "Atualizador")
public class AtualizadorPlugin extends Plugin {

    private static final String ORIGEM = "https://github.com/luizotcunha/plano-de-vida/releases/download/";
    private static final String ACAO_RESULTADO = "br.com.planodevida.app.RESULTADO_INSTALACAO";

    private final ExecutorService fila = Executors.newSingleThreadExecutor();
    private PluginCall instalacao;

    private final BroadcastReceiver resultado = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int estado = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (estado == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirmar = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirmar != null && getActivity() != null) getActivity().startActivity(confirmar);
                else terminar("Não foi possível abrir o instalador do Android.", null);
            } else if (estado == PackageInstaller.STATUS_SUCCESS) {
                terminar(null, null);
            } else if (estado == PackageInstaller.STATUS_FAILURE_ABORTED) {
                terminar("Instalação cancelada.", "CANCELADA");
            } else {
                terminar("O Android recusou a instalação: " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE), null);
            }
        }
    };

    @Override
    public void load() {
        ContextCompat.registerReceiver(getContext(), resultado, new IntentFilter(ACAO_RESULTADO), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void handleOnDestroy() {
        getContext().unregisterReceiver(resultado);
        fila.shutdown();
    }

    /** Baixa o APK para o cache do app (ou aproveita o já baixado, se o hash conferir). */
    @PluginMethod
    public void baixar(PluginCall call) {
        String url = call.getString("url", "");
        String sha256 = call.getString("sha256", "");
        if (!url.startsWith(ORIGEM) || !sha256.matches("[0-9a-f]{64}")) {
            call.reject("Endereço ou hash da atualização inválido.");
            return;
        }
        fila.execute(() -> {
            File destino = arquivo();
            try {
                if (!destino.exists() || !sha256.equals(hash(destino))) {
                    baixarPara(url, destino);
                    if (!sha256.equals(hash(destino))) {
                        destino.delete();
                        call.reject("O arquivo baixado não confere com o publicado.");
                        return;
                    }
                }
                call.resolve();
            } catch (Exception e) {
                destino.delete();
                call.reject("Falha ao baixar a atualização: " + e.getMessage());
            }
        });
    }

    /** Instala o APK baixado. Com sucesso o Android encerra o app, então a resposta pode não chegar. */
    @PluginMethod
    public void instalar(PluginCall call) {
        fila.execute(() -> {
            File apk = arquivo();
            if (!apk.exists()) {
                call.reject("A atualização ainda não foi baixada.");
                return;
            }
            PackageInstaller instalador = getContext().getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(getContext().getPackageName());
            // Android 12+: depois que o próprio app se instalou uma vez, dispensa a confirmação.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            }
            int id = -1;
            try {
                id = instalador.createSession(params);
                try (PackageInstaller.Session sessao = instalador.openSession(id)) {
                    try (InputStream de = new FileInputStream(apk); OutputStream para = sessao.openWrite("app.apk", 0, apk.length())) {
                        copiar(de, para);
                        sessao.fsync(para);
                    }
                    synchronized (this) {
                        instalacao = call;
                    }
                    Intent intent = new Intent(ACAO_RESULTADO).setPackage(getContext().getPackageName());
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) flags |= PendingIntent.FLAG_MUTABLE;
                    sessao.commit(PendingIntent.getBroadcast(getContext(), id, intent, flags).getIntentSender());
                }
            } catch (Exception e) {
                if (id != -1) {
                    try {
                        instalador.abandonSession(id);
                    } catch (Exception ignorada) {
                        // a sessão já terminou
                    }
                }
                synchronized (this) {
                    instalacao = null;
                }
                call.reject("Falha ao instalar: " + e.getMessage());
            }
        });
    }

    private synchronized void terminar(String erro, String codigo) {
        if (instalacao == null) return;
        if (erro == null) instalacao.resolve();
        else instalacao.reject(erro, codigo);
        instalacao = null;
    }

    private File arquivo() {
        return new File(getContext().getCacheDir(), "atualizacao.apk");
    }

    private static void baixarPara(String url, File destino) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15_000);
        c.setReadTimeout(30_000);
        try {
            if (c.getResponseCode() != 200) throw new IOException("resposta " + c.getResponseCode());
            try (InputStream de = c.getInputStream(); OutputStream para = new FileOutputStream(destino)) {
                copiar(de, para);
            }
        } finally {
            c.disconnect();
        }
    }

    private static void copiar(InputStream de, OutputStream para) throws IOException {
        byte[] bloco = new byte[64 * 1024];
        int n;
        while ((n = de.read(bloco)) > 0) para.write(bloco, 0, n);
    }

    private static String hash(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] bloco = new byte[64 * 1024];
        try (InputStream de = new FileInputStream(f)) {
            int n;
            while ((n = de.read(bloco)) > 0) md.update(bloco, 0, n);
        }
        StringBuilder s = new StringBuilder();
        for (byte b : md.digest()) s.append(String.format(Locale.ROOT, "%02x", b));
        return s.toString();
    }
}
