package com.diegoukan.financas;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/**
 * Fala para o assistente. O WebView do Android não reconhece voz, então quem ouve é o próprio Android, na janela dele.
 * Por isso o app não precisa da permissão do microfone: quem grava é o app de voz do celular.
 */
@CapacitorPlugin(name = "Voz")
public class VozPlugin extends Plugin {

    private Intent pedido() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
            .putExtra(RecognizerIntent.EXTRA_PROMPT, "Fale o que precisa")
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    }

    @PluginMethod
    public void disponivel(PluginCall call) {
        boolean tem = pedido().resolveActivity(getContext().getPackageManager()) != null;
        call.resolve(new JSObject().put("disponivel", tem));
    }

    @PluginMethod
    public void ouvir(PluginCall call) {
        try {
            startActivityForResult(call, pedido(), "ouviu");
        } catch (ActivityNotFoundException e) {
            call.reject("Este celular não tem o reconhecimento de voz do Google.", e);
        }
    }

    @ActivityCallback
    private void ouviu(PluginCall call, ActivityResult r) {
        if (call == null) return;
        ArrayList<String> textos = r.getResultCode() == Activity.RESULT_OK && r.getData() != null ? r.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        call.resolve(new JSObject().put("texto", textos == null || textos.isEmpty() ? "" : textos.get(0)));
    }
}
