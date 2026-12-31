package br.com.planodevida.app;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Extrato ou fatura que outro app mandou pelo "Compartilhar" do Android. Lê o
 * arquivo na hora (a permissão é temporária) e entrega à página, que só o abre
 * na tela de importar: nada é lançado sem a pessoa confirmar.
 */
@CapacitorPlugin(name = "Recebidos")
public class RecebidosPlugin extends Plugin {

    private static final int LIMITE = 15 * 1024 * 1024;

    private final ExecutorService fila = Executors.newSingleThreadExecutor();

    /** Chamado ao abrir o app e a cada compartilhamento com ele já aberto. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        // Reaberto pela lista de apps recentes: o Android repete o pedido antigo.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        Uri uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
        fila.execute(() -> entregar(uri));
    }

    @Override
    protected void handleOnDestroy() {
        fila.shutdown();
    }

    private void entregar(Uri uri) {
        JSObject evento = new JSObject();
        try {
            // Só arquivos de outros apps: nunca um caminho interno deste.
            if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || ehDesteApp(uri)) {
                throw new IOException("sem arquivo");
            }
            evento.put("dados", Base64.encodeToString(ler(uri), Base64.NO_WRAP));
            evento.put("nome", nome(uri));
            String tipo = getContext().getContentResolver().getType(uri);
            evento.put("tipo", tipo == null ? "" : tipo);
        } catch (GrandeDemais e) {
            evento.put("erro", "grande");
        } catch (Exception e) {
            evento.put("erro", "leitura");
        }
        // Guarda até a página começar a ouvir (app abrindo agora).
        notifyListeners("arquivo", evento, true);
    }

    private boolean ehDesteApp(Uri uri) {
        String dono = uri.getAuthority();
        return dono == null || dono.contains(getContext().getPackageName());
    }

    private byte[] ler(Uri uri) throws IOException {
        try (InputStream de = getContext().getContentResolver().openInputStream(uri)) {
            if (de == null) throw new IOException("vazio");
            ByteArrayOutputStream para = new ByteArrayOutputStream();
            byte[] bloco = new byte[64 * 1024];
            int n;
            while ((n = de.read(bloco)) > 0) {
                para.write(bloco, 0, n);
                if (para.size() > LIMITE) throw new GrandeDemais();
            }
            return para.toByteArray();
        }
    }

    private String nome(Uri uri) {
        String[] coluna = { OpenableColumns.DISPLAY_NAME };
        try (Cursor c = getContext().getContentResolver().query(uri, coluna, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception ignorada) {
            // o outro app não informa o nome
        }
        return "";
    }

    private static class GrandeDemais extends IOException {}
}
