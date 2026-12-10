package com.diegoukan.financas;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NotificacoesPlugin.class);
        registerPlugin(SistemaPlugin.class);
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
    }
}
