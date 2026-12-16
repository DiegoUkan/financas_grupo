package com.diegoukan.financas;

import android.content.Context;
import android.content.SharedPreferences;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Avisos esperando o servidor ou a pessoa. Ficam só neste aparelho, na área privada do app,
 * que está fora do backup do Android. Com "lançar sozinho" ligado, cada aviso vai ao servidor da pessoa
 * (e só a ele), que lança e não guarda o texto.
 */
final class Fila {

    private static final String ARQUIVO = "avisos", LISTA = "lista", APPS = "apps", VISTOS = "vistos";
    private static final String ENDPOINT = "endpoint", PROJETO = "projeto", TOKEN = "token", SOZINHO = "sozinho", LEMBRADAS = "lembradas", ULTIMO = "ultimo";
    private static final int MAXIMO = 300;

    private Fila() {}

    private static SharedPreferences guarda(Context c) {
        return c.getApplicationContext().getSharedPreferences(ARQUIVO, Context.MODE_PRIVATE);
    }

    /** Só os apps que a pessoa marcou são lidos. Sem nenhum marcado, nada é guardado. */
    static Set<String> apps(Context c) {
        return new HashSet<>(guarda(c).getStringSet(APPS, Collections.emptySet()));
    }

    static synchronized void escolher(Context c, Set<String> apps) {
        guarda(c).edit().putStringSet(APPS, new HashSet<>(apps)).commit();
    }

    static synchronized JSONArray lista(Context c) {
        return ler(c, LISTA);
    }

    private static JSONArray ler(Context c, String chave) {
        try {
            return new JSONArray(guarda(c).getString(chave, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Devolve false quando o mesmo aviso já foi guardado antes, mesmo que já tenha sido resolvido. */
    static synchronized boolean guardar(Context c, String app, String nomeApp, String titulo, String texto, long quando) {
        // Os bancos costumam atualizar o mesmo aviso; dentro do mesmo minuto é o mesmo.
        String id = resumo(app + "|" + titulo + "|" + texto + "|" + quando / 60000);
        JSONArray vistos = ler(c, VISTOS);
        for (int i = 0; i < vistos.length(); i++) if (id.equals(vistos.optString(i))) return false;
        JSONArray lista = lista(c);
        try {
            lista.put(
                new JSONObject()
                    .put("id", id)
                    .put("app", app)
                    .put("nomeApp", nomeApp)
                    .put("titulo", titulo)
                    .put("texto", texto)
                    .put("quando", quando)
            );
        } catch (JSONException e) {
            return false;
        }
        vistos.put(id);
        gravar(c, cortar(lista), cortar(vistos));
        return true;
    }

    static synchronized void remover(Context c, List<String> ids) {
        JSONArray atual = lista(c), resto = new JSONArray();
        for (int i = 0; i < atual.length(); i++) {
            JSONObject a = atual.optJSONObject(i);
            if (a != null && !ids.contains(a.optString("id"))) resto.put(a);
        }
        gravar(c, resto, ler(c, VISTOS));
    }

    /** O que ainda não foi ao servidor. Os que ele já respondeu ("conferir" ou "outro") esperam a pessoa, sem voltar lá. */
    static synchronized List<JSONObject> paraEnviar(Context c) {
        JSONArray atual = lista(c);
        List<JSONObject> r = new ArrayList<>();
        for (int i = 0; i < atual.length(); i++) {
            JSONObject a = atual.optJSONObject(i);
            if (a != null && !a.optBoolean("enviado")) r.add(a);
        }
        return r;
    }

    static synchronized void marcarEnviado(Context c, String id) {
        JSONArray atual = lista(c);
        for (int i = 0; i < atual.length(); i++) {
            JSONObject a = atual.optJSONObject(i);
            if (a != null && id.equals(a.optString("id"))) try {
                a.put("enviado", true);
            } catch (JSONException ignorada) {}
        }
        gravar(c, atual, ler(c, VISTOS));
    }

    /** O passe para falar com o servidor sozinho: um token que só pode lançar, criado pelo app. */
    static synchronized void ligar(Context c, String endpoint, String projeto, String token) {
        guarda(c).edit().putString(ENDPOINT, endpoint).putString(PROJETO, projeto).putString(TOKEN, token).commit();
    }

    /** O servidor recusou o token (cancelado em Ajustes, por exemplo). O app cria outro quando abrir. */
    static synchronized void desligar(Context c) {
        guarda(c).edit().remove(TOKEN).commit();
    }

    static String endpoint(Context c) { return guarda(c).getString(ENDPOINT, null); }
    static String projeto(Context c) { return guarda(c).getString(PROJETO, null); }
    static String token(Context c) { return guarda(c).getString(TOKEN, null); }
    static boolean sozinho(Context c) { return guarda(c).getBoolean(SOZINHO, false); }
    static String lembradas(Context c) { return guarda(c).getString(LEMBRADAS, "{}"); }
    static long ultimo(Context c) { return guarda(c).getLong(ULTIMO, 0); }

    static synchronized void ajustar(Context c, boolean sozinho, String lembradas) {
        guarda(c).edit().putBoolean(SOZINHO, sozinho).putString(LEMBRADAS, lembradas).commit();
    }

    static void respondeu(Context c) {
        guarda(c).edit().putLong(ULTIMO, System.currentTimeMillis()).apply();
    }

    /** Ao sair da conta, nada da pessoa fica para trás, nem o token. */
    static synchronized void limpar(Context c) {
        guarda(c).edit().clear().commit();
    }

    private static void gravar(Context c, JSONArray lista, JSONArray vistos) {
        guarda(c).edit().putString(LISTA, lista.toString()).putString(VISTOS, vistos.toString()).commit();
    }

    private static JSONArray cortar(JSONArray a) {
        while (a.length() > MAXIMO) a.remove(0);
        return a;
    }

    private static String resumo(String texto) {
        try {
            byte[] b = MessageDigest.getInstance("SHA-256").digest(texto.getBytes(StandardCharsets.UTF_8));
            StringBuilder s = new StringBuilder();
            for (int i = 0; i < 16; i++) s.append(String.format("%02x", b[i]));
            return s.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
