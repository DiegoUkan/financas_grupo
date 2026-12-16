package com.diegoukan.financas;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import androidx.core.app.RemoteInput;
import com.getcapacitor.JSObject;

/**
 * Um botão da notificação do assistente foi tocado, ou a pessoa escreveu na caixa de resposta. Com o app vivo (mesmo
 * por trás), a resposta vai direto para a conversa; com ele fechado, fica guardada até a tela abrir.
 */
public class RespostaDoAssistente extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent i) {
        String sessao = i.getStringExtra(Assistente.SESSAO), titulo = i.getStringExtra(Assistente.TITULO), rota = i.getStringExtra(Assistente.ROTA);
        if (sessao == null || rota == null) return;
        JSObject r = new JSObject().put("sessao", sessao);
        String disse;
        if (i.hasExtra(Assistente.ACAO)) {
            boolean sim = i.getBooleanExtra(Assistente.SIM, false);
            r.put("acao", i.getStringExtra(Assistente.ACAO)).put("sim", sim);
            disse = sim ? i.getStringExtra(Assistente.VERBO) : "Cancelar";
        } else {
            Bundle escrito = RemoteInput.getResultsFromIntent(i);
            CharSequence t = escrito == null ? null : escrito.getCharSequence(Assistente.TEXTO);
            if (t == null) t = i.getStringExtra(Assistente.ESCOLHA);
            if (t == null || t.toString().trim().isEmpty()) {
                Assistente.limpar(c, sessao);
                return;
            }
            disse = t.toString().trim();
            r.put("texto", disse);
        }
        boolean entregue = NotificacoesPlugin.responder(r);
        if (!entregue) Assistente.guardar(c, r);
        Assistente.enviado(c, sessao, titulo == null ? "Assistente" : titulo, rota, disse, entregue);
    }
}
