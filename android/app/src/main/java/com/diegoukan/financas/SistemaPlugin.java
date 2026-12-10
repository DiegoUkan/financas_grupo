package com.diegoukan.financas;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** O que o navegador faz sozinho e um app precisa pedir ao Android: salvar arquivo, compartilhar e imprimir. */
@CapacitorPlugin(name = "Sistema")
public class SistemaPlugin extends Plugin {

    /** A pessoa escolhe onde salvar. Por isso o app não precisa de permissão para mexer nos arquivos. */
    @PluginMethod
    public void salvar(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("tipo", "text/plain"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("nome", "financas.txt"));
        try {
            startActivityForResult(call, i, "escolheuOnde");
        } catch (ActivityNotFoundException e) {
            call.reject("Este celular não tem um app de arquivos para salvar.", e);
        }
    }

    @ActivityCallback
    private void escolheuOnde(PluginCall call, ActivityResult r) {
        if (call == null) return;
        Uri onde = r.getResultCode() == Activity.RESULT_OK && r.getData() != null ? r.getData().getData() : null;
        if (onde == null) {
            call.resolve(new JSObject().put("salvo", false));
            return;
        }
        // "wt" apaga o que havia antes: sem isso, um arquivo maior com o mesmo nome deixaria sobras no fim.
        try (OutputStream s = getContext().getContentResolver().openOutputStream(onde, "wt")) {
            if (s == null) throw new IOException("sem acesso ao arquivo");
            s.write(call.getString("texto", "").getBytes(StandardCharsets.UTF_8));
            call.resolve(new JSObject().put("salvo", true));
        } catch (IOException | SecurityException e) {
            call.reject("Não foi possível salvar o arquivo.", e);
        }
    }

    @PluginMethod
    public void compartilhar(PluginCall call) {
        String titulo = call.getString("titulo", "");
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, titulo).putExtra(Intent.EXTRA_TEXT, call.getString("texto", ""));
        getActivity().startActivity(Intent.createChooser(i, titulo));
        call.resolve();
    }

    @PluginMethod
    public void imprimir(PluginCall call) {
        String nome = call.getString("nome", "Finanças");
        getActivity().runOnUiThread(() -> {
            PrintManager p = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            p.print(nome, getBridge().getWebView().createPrintDocumentAdapter(nome), new PrintAttributes.Builder().build());
            call.resolve();
        });
    }
}
