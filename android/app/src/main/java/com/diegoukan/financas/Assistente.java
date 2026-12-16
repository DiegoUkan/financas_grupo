package com.diegoukan.financas;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Notificação com a resposta do assistente, para quando o app está por trás ou fechado. Os botões respondem na própria
 * conversa (RespostaDoAssistente), sem abrir o app; tocar no texto abre a conversa.
 */
final class Assistente {

    static final String CANAL = "assistente";
    /** Chave do texto escrito na caixa de resposta do Android. */
    static final String TEXTO = "texto";
    static final String SESSAO = "sessao", TITULO = "titulo", ROTA = "rota", ACAO = "acao", SIM = "sim", VERBO = "verbo", ESCOLHA = "escolha";
    private static final String GUARDADAS = "assistente", RESPOSTAS = "respostas";
    private static final int COR = 0xFF1E86E0, MAX_BOTOES = 3;

    private Assistente() {}

    static int id(String sessao) {
        return ("ia:" + sessao).hashCode();
    }

    private static void canal(NotificationManagerCompat nm) {
        NotificationChannel c = new NotificationChannel(CANAL, "Respostas do assistente", NotificationManager.IMPORTANCE_HIGH);
        c.setDescription("Avisa quando o assistente responde ou pede uma confirmação, com os botões para responder ali mesmo.");
        nm.createNotificationChannel(c);
    }

    /** `opcoes`: [{texto, escrever}]. `confirmar`: {acao, verbo}, ou null. */
    static boolean mostrar(Context c, String sessao, String titulo, String texto, String rota, JSONArray opcoes, JSONObject confirmar) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        if (!nm.areNotificationsEnabled()) return false;
        canal(nm);
        NotificationCompat.Builder n = base(c, sessao, titulo, rota)
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setPriority(NotificationCompat.PRIORITY_HIGH);
        if (confirmar != null) {
            String acao = confirmar.optString(ACAO), verbo = confirmar.optString(VERBO, "Confirmar");
            n.addAction(new NotificationCompat.Action.Builder(0, "Cancelar", resposta(c, sessao, titulo, rota, 1).putExtra(ACAO, acao).putExtra(SIM, false).putExtra(VERBO, verbo).pendente(c)).build());
            n.addAction(new NotificationCompat.Action.Builder(0, verbo, resposta(c, sessao, titulo, rota, 2).putExtra(ACAO, acao).putExtra(SIM, true).putExtra(VERBO, verbo).pendente(c)).build());
        } else {
            botoes(c, n, sessao, titulo, rota, opcoes == null ? new JSONArray() : opcoes);
        }
        try {
            nm.notify(id(sessao), n.build());
            return true;
        } catch (SecurityException semLicenca) {
            return false;
        }
    }

    /**
     * Até três botões, o máximo que o Android mostra. Uma opção de "outro" vira a caixa de resposta do próprio Android;
     * sem ela, o último lugar é de "Responder", que também abre a caixa. Só três opções certinhas ocupam os três lugares.
     */
    private static void botoes(Context c, NotificationCompat.Builder n, String sessao, String titulo, String rota, JSONArray opcoes) {
        List<String> fixas = new ArrayList<>();
        String escrever = null;
        for (int i = 0; i < opcoes.length(); i++) {
            JSONObject o = opcoes.optJSONObject(i);
            if (o == null) continue;
            if (!o.optBoolean("escrever")) fixas.add(o.optString("texto"));
            else if (escrever == null) escrever = o.optString("texto");
        }
        boolean caixa = escrever != null || fixas.size() != MAX_BOTOES;
        int codigo = 10;
        for (String t : fixas.subList(0, caixa ? Math.min(fixas.size(), MAX_BOTOES - 1) : MAX_BOTOES)) {
            n.addAction(new NotificationCompat.Action.Builder(0, t, resposta(c, sessao, titulo, rota, codigo++).putExtra(ESCOLHA, t).pendente(c)).build());
        }
        if (!caixa) return;
        RemoteInput entrada = new RemoteInput.Builder(TEXTO).setLabel("Sua resposta").build();
        n.addAction(new NotificationCompat.Action.Builder(0, escrever != null ? escrever : "Responder", resposta(c, sessao, titulo, rota, 9).escrita(c))
            .addRemoteInput(entrada)
            .setAllowGeneratedReplies(false)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
            .setShowsUserInterface(false)
            .build());
    }

    /** Depois de responder pelo botão: a notificação mostra o que foi mandado, sem som, até a resposta nova chegar. */
    static void enviado(Context c, String sessao, String titulo, String rota, String disse, boolean entregue) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        if (!nm.areNotificationsEnabled()) return;
        canal(nm);
        String texto = "Você: " + disse + (entregue ? "\nO assistente está respondendo…" : "\nToque para abrir o app e o assistente responder.");
        NotificationCompat.Builder n = base(c, sessao, titulo, rota)
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW);
        // Se a resposta não chegar (sem internet, app fechado pelo Android), a linha "respondendo" não fica para sempre.
        if (entregue) n.setTimeoutAfter(120_000);
        try {
            nm.notify(id(sessao), n.build());
        } catch (SecurityException semLicenca) {
            // sem licença de notificar: a resposta segue do mesmo jeito
        }
    }

    static void limpar(Context c, String sessao) {
        NotificationManagerCompat.from(c).cancel(id(sessao));
    }

    private static NotificationCompat.Builder base(Context c, String sessao, String titulo, String rota) {
        Intent abre = new Intent(c, MainActivity.class).putExtra(MainActivity.ROTA, rota).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent toque = PendingIntent.getActivity(c, id(sessao), abre, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(c, CANAL)
            .setSmallIcon(R.drawable.ic_assistente)
            .setColor(COR)
            .setContentTitle(titulo)
            .setContentIntent(toque)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE);
    }

    private static Pedido resposta(Context c, String sessao, String titulo, String rota, int botao) {
        return new Pedido(new Intent(c, RespostaDoAssistente.class).putExtra(SESSAO, sessao).putExtra(TITULO, titulo).putExtra(ROTA, rota), id(sessao) * 31 + botao);
    }

    /** O pedido de um botão. Cada botão tem o seu código, senão o Android junta os extras de todos num só. */
    private static final class Pedido {
        final Intent i;
        final int codigo;
        Pedido(Intent i, int codigo) { this.i = i; this.codigo = codigo; }
        Pedido putExtra(String k, String v) { i.putExtra(k, v); return this; }
        Pedido putExtra(String k, boolean v) { i.putExtra(k, v); return this; }
        PendingIntent pendente(Context c) {
            return PendingIntent.getBroadcast(c, codigo, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        }
        /** A caixa de resposta precisa de um pedido que o Android possa completar com o texto escrito. */
        PendingIntent escrita(Context c) {
            int mutavel = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
            return PendingIntent.getBroadcast(c, codigo, i, mutavel | PendingIntent.FLAG_UPDATE_CURRENT);
        }
    }

    /** Resposta dada com o app fechado: espera aqui até a tela abrir e pedir. */
    static synchronized void guardar(Context c, JSONObject r) {
        SharedPreferences p = c.getSharedPreferences(GUARDADAS, Context.MODE_PRIVATE);
        JSONArray lista;
        try {
            lista = new JSONArray(p.getString(RESPOSTAS, "[]"));
        } catch (JSONException e) {
            lista = new JSONArray();
        }
        lista.put(r);
        while (lista.length() > 20) lista.remove(0);
        p.edit().putString(RESPOSTAS, lista.toString()).apply();
    }

    static synchronized JSONArray guardadas(Context c) {
        SharedPreferences p = c.getSharedPreferences(GUARDADAS, Context.MODE_PRIVATE);
        String s = p.getString(RESPOSTAS, "[]");
        p.edit().remove(RESPOSTAS).apply();
        try {
            return new JSONArray(s);
        } catch (JSONException e) {
            return new JSONArray();
        }
    }
}
