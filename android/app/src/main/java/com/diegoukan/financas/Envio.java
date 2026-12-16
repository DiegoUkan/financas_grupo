package com.diegoukan.financas;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Manda ao servidor, um por um, os avisos que chegaram. Roda com o app fechado, chamado pelo leitor de notificações.
 * Sem internet, para e tenta de novo quando a conexão voltar, quando chegar outro aviso ou quando o app abrir.
 */
final class Envio {

    interface Fim { void pronto(boolean ok); }

    private static final ExecutorService UM_POR_VEZ = Executors.newSingleThreadExecutor();
    private static final AtomicBoolean AGENDADO = new AtomicBoolean();
    private static final String CANAL = "lancamentos";

    private Envio() {}

    /** Pede uma passada. Vários pedidos seguidos viram uma só. */
    static void enviar(Context c) {
        Context app = c.getApplicationContext();
        if (!AGENDADO.compareAndSet(false, true)) return;
        UM_POR_VEZ.execute(() -> {
            AGENDADO.set(false);
            passar(app);
        });
    }

    /** Uma passada agora, dizendo no fim se tudo foi respondido pelo servidor. */
    static void agora(Context c, Fim fim) {
        Context app = c.getApplicationContext();
        UM_POR_VEZ.execute(() -> fim.pronto(passar(app)));
    }

    private static boolean passar(Context c) {
        String endpoint = Fila.endpoint(c), projeto = Fila.projeto(c), token = Fila.token(c);
        if (!Fila.sozinho(c) || endpoint == null || projeto == null || token == null) return false;
        boolean ok = true, mudou = false;
        for (JSONObject a : Fila.paraEnviar(c)) {
            String id = a.optString("id");
            JSONObject r;
            int codigo;
            try {
                JSONObject resposta = mandar(endpoint, projeto, token, a, Fila.lembradas(c));
                codigo = resposta.optInt("responseStatusCode");
                r = new JSONObject(resposta.optString("responseBody", "{}"));
            } catch (IOException | JSONException e) {
                ok = false; // sem internet ou servidor fora do ar: tenta de novo depois
                break;
            }
            Fila.respondeu(c);
            if (codigo == 401 || codigo == 403) { // token cancelado: o app cria outro quando abrir
                Fila.desligar(c);
                ok = false;
                mudou = true;
                break;
            }
            if (codigo != 200) {
                ok = false;
                break;
            }
            String situacao = r.optString("situacao");
            if ("lancado".equals(situacao)) {
                Fila.remover(c, Collections.singletonList(id));
                mostrar(c, id, r, true);
            } else {
                Fila.marcarEnviado(c, id);
                if ("conferir".equals(situacao)) mostrar(c, id, r, false);
            }
            mudou = true;
        }
        if (mudou) NotificacoesPlugin.avisar();
        return ok;
    }

    /** Chama a função "financas" do Appwrite como visitante: quem diz de quem é o aviso é o token. */
    private static JSONObject mandar(String endpoint, String projeto, String token, JSONObject aviso, String lembradas) throws IOException, JSONException {
        JSONObject dentro = new JSONObject().put("token", token).put("aviso", aviso).put("lembradas", new JSONObject(lembradas));
        byte[] corpo = new JSONObject().put("path", "/aviso").put("method", "POST").put("async", false).put("body", dentro.toString()).toString().getBytes(StandardCharsets.UTF_8);
        HttpURLConnection h = (HttpURLConnection) URI.create(endpoint.replaceAll("/+$", "") + "/functions/financas/executions").toURL().openConnection();
        try {
            h.setConnectTimeout(15_000);
            h.setReadTimeout(45_000); // a função pode levar até 30 segundos
            h.setRequestMethod("POST");
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty("X-Appwrite-Project", projeto);
            h.setFixedLengthStreamingMode(corpo.length);
            try (OutputStream s = h.getOutputStream()) {
                s.write(corpo);
            }
            int status = h.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("servidor respondeu " + status);
            try (InputStream s = h.getInputStream()) {
                return new JSONObject(lerTudo(s));
            }
        } finally {
            h.disconnect();
        }
    }

    private static String lerTudo(InputStream s) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] parte = new byte[8192];
        for (int n; (n = s.read(parte)) > 0; ) b.write(parte, 0, n);
        return b.toString("UTF-8");
    }

    /**
     * Um aviso discreto, sem som: o que entrou, ou o que espera a pessoa escolher. Tocar no que entrou abre o lançamento
     * para editar; "Ditar detalhes" abre já ouvindo, para contar ao assistente o que mudar.
     */
    private static void mostrar(Context c, String id, JSONObject r, boolean lancado) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        if (!nm.areNotificationsEnabled()) return;
        NotificationChannel canal = new NotificationChannel(CANAL, "Lançamentos dos avisos", NotificationManager.IMPORTANCE_LOW);
        canal.setDescription("Mostra o que o app lançou sozinho a partir dos avisos do banco.");
        nm.createNotificationChannel(canal);

        boolean receita = "receita".equals(r.optString("tipo"));
        String descricao = r.optString("descricao"), valor = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("pt-BR")).format(r.optLong("valor") / 100.0);
        String titulo, texto;
        if (lancado) {
            titulo = (receita ? "Recebido: " : "Lançado: ") + descricao;
            texto = valor + (receita ? " entrou em " : " em ") + r.optString("conta");
        } else {
            titulo = "Para conferir: " + descricao + ", " + valor;
            texto = "parecido".equals(r.optString("motivo")) ? "Já existe um lançamento igual neste dia. Toque para decidir." : "Escolha a conta e ele entra. Das próximas vezes, entra sozinho.";
        }
        String lancamento = r.optString("id");
        boolean editar = lancado && lancamento.matches("[\\w-]{1,64}");
        String rota = editar ? "/lancamentos?abrir=" + lancamento : lancado ? "/lancamentos" : "/avisos";
        PendingIntent toque = abrir(c, rota, id.hashCode());
        NotificationCompat.Builder n = new NotificationCompat.Builder(c, CANAL)
            .setSmallIcon(R.drawable.ic_lancado)
            .setColor(0xFF1E86E0)
            .setContentTitle(titulo)
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setContentIntent(toque)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setPriority(NotificationCompat.PRIORITY_LOW);
        if (editar) n.addAction(new NotificationCompat.Action.Builder(0, "Ditar detalhes", abrir(c, rota + "&ditar=1", (id + ":ditar").hashCode())).build());
        try {
            nm.notify(id.hashCode(), n.build());
        } catch (SecurityException semLicenca) {
            // A pessoa tirou a licença de notificar: o lançamento entrou do mesmo jeito.
        }
    }

    /** Cada destino com o seu código, senão o Android junta os dois num só. */
    private static PendingIntent abrir(Context c, String rota, int codigo) {
        Intent abre = new Intent(c, MainActivity.class).putExtra(MainActivity.ROTA, rota).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, codigo, abre, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
