package com.diegoukan.financas;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;

/**
 * Fala para o assistente. O WebView do Android não reconhece voz, então quem ouve é o reconhecedor do próprio Android,
 * sem janela: o app mostra a tela dele e recebe o texto parcial ("parcial"), o volume ("nivel") e o resultado ("fim").
 * Precisa da permissão do microfone, pedida na primeira vez. Celular sem reconhecedor usa a janela de voz (`ouvir`).
 */
@CapacitorPlugin(name = "Voz", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microfone") })
public class VozPlugin extends Plugin {

    private final Handler principal = new Handler(Looper.getMainLooper());
    private SpeechRecognizer reconhecedor;
    private boolean cancelado;
    private long ultimoNivel;

    private Intent pedido() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
            .putExtra(RecognizerIntent.EXTRA_PROMPT, "Fale o que precisa")
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    }

    /** `propria`: dá para ouvir sem a janela, com a tela do app. */
    @PluginMethod
    public void disponivel(PluginCall call) {
        boolean propria = SpeechRecognizer.isRecognitionAvailable(getContext());
        boolean janela = pedido().resolveActivity(getContext().getPackageManager()) != null;
        call.resolve(new JSObject().put("disponivel", propria || janela).put("propria", propria));
    }

    /** Começa a ouvir. Na primeira vez, o Android pergunta se o app pode usar o microfone. */
    @PluginMethod
    public void comecar(PluginCall call) {
        if (getPermissionState("microfone") != PermissionState.GRANTED) { requestPermissionForAlias("microfone", call, "permitiu"); return; }
        iniciar(call);
    }

    @PermissionCallback
    private void permitiu(PluginCall call) {
        if (getPermissionState("microfone") == PermissionState.GRANTED) iniciar(call);
        else call.reject("Para falar com o assistente, permita o microfone. Se o Android não perguntar mais, libere nas configurações do app.");
    }

    private void iniciar(PluginCall call) {
        principal.post(() -> {
            try {
                encerrar();
                cancelado = false;
                reconhecedor = SpeechRecognizer.createSpeechRecognizer(getContext());
                reconhecedor.setRecognitionListener(ouvinte);
                reconhecedor.startListening(
                    pedido()
                        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                        .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName())
                );
                call.resolve();
            } catch (Exception e) {
                encerrar();
                call.reject("Não foi possível ligar o microfone.");
            }
        });
    }

    /** Para de ouvir; o que já foi entendido chega no "fim". */
    @PluginMethod
    public void parar(PluginCall call) {
        principal.post(() -> { if (reconhecedor != null) reconhecedor.stopListening(); });
        call.resolve();
    }

    /** Para sem mandar nada. */
    @PluginMethod
    public void cancelar(PluginCall call) {
        principal.post(() -> {
            cancelado = true;
            if (reconhecedor != null) reconhecedor.cancel();
            encerrar();
            fim("", null);
        });
        call.resolve();
    }

    /** A janela de voz do Android, para celular sem reconhecedor próprio. Não precisa da permissão do microfone. */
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

    private final RecognitionListener ouvinte = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle b) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onBufferReceived(byte[] b) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int tipo, Bundle b) {}

        /** Volume da voz, de 0 a 1, para a tela desenhar as ondas. No máximo 15 vezes por segundo. */
        @Override
        public void onRmsChanged(float db) {
            long agora = SystemClock.uptimeMillis();
            if (agora - ultimoNivel < 66) return;
            ultimoNivel = agora;
            notifyListeners("nivel", new JSObject().put("nivel", Math.max(0f, Math.min(1f, (db + 2f) / 12f))));
        }

        @Override
        public void onPartialResults(Bundle b) {
            String t = primeiro(b);
            if (!t.isEmpty()) notifyListeners("parcial", new JSObject().put("texto", t));
        }

        @Override
        public void onResults(Bundle b) {
            String t = primeiro(b);
            encerrar();
            if (!cancelado) fim(t, t.isEmpty() ? "Não ouvi nada. Toque no microfone e fale de novo." : null);
        }

        @Override
        public void onError(int codigo) {
            encerrar();
            if (cancelado) return;
            fim("", motivo(codigo));
        }
    };

    private static String primeiro(Bundle b) {
        ArrayList<String> textos = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return textos == null || textos.isEmpty() || textos.get(0) == null ? "" : textos.get(0).trim();
    }

    private static String motivo(int codigo) {
        switch (codigo) {
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "Não ouvi nada. Toque no microfone e fale de novo.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: return "Para entender a fala, o celular precisa de internet.";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: return "Para falar com o assistente, permita o microfone.";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "O reconhecimento de voz está ocupado. Tente de novo.";
            case SpeechRecognizer.ERROR_AUDIO: return "Não deu para usar o microfone agora.";
            default: return "Não foi possível ouvir agora. Tente de novo.";
        }
    }

    private void fim(String texto, String erro) {
        JSObject r = new JSObject().put("texto", texto);
        if (erro != null) r.put("erro", erro);
        notifyListeners("fim", r);
    }

    private void encerrar() {
        if (reconhecedor == null) return;
        try { reconhecedor.destroy(); } catch (Exception ignorado) { /* já estava encerrado */ }
        reconhecedor = null;
    }

    @Override
    protected void handleOnDestroy() {
        principal.post(this::encerrar);
    }

    @Override
    protected void handleOnPause() {
        // Saiu do app no meio da fala: para sem mandar.
        principal.post(() -> { if (reconhecedor != null) { cancelado = true; reconhecedor.cancel(); encerrar(); fim("", null); } });
    }
}
