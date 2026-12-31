package br.com.planodevida.app;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Tela recriada pelo Android: o arquivo compartilhado já foi entregue.
        if (savedInstanceState != null && Intent.ACTION_SEND.equals(getIntent().getAction())) {
            setIntent(new Intent(Intent.ACTION_MAIN));
        }
        registerPlugin(AtualizadorPlugin.class);
        registerPlugin(RecebidosPlugin.class);
        registerPlugin(NotificacoesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
