package com.diegoukan.financas;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Rota que a tela abre quando a pessoa toca no aviso de "lançado" ou "para conferir". */
    static final String ROTA = "rota";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NotificacoesPlugin.class);
        registerPlugin(SistemaPlugin.class);
        registerPlugin(VozPlugin.class);
        registerPlugin(AtualizacaoPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // O voltar do Android fecha a janela aberta ou volta de tela. Só na primeira tela ele sai,
        // e mesmo assim o app continua aberto por trás, com tudo no lugar.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView w = getBridge() == null ? null : getBridge().getWebView();
                if (w != null && w.canGoBack()) w.goBack();
                else moveTaskToBack(true);
            }
        });

        irPara(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        irPara(intent);
    }

    private void irPara(Intent intent) {
        String rota = intent == null ? null : intent.getStringExtra(ROTA);
        if (rota == null) return;
        intent.removeExtra(ROTA);
        NotificacoesPlugin.abrir(rota);
    }
}
