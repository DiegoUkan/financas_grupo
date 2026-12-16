package com.diegoukan.financas;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.plugin.WebView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;

/**
 * Atualiza o app sem passar pela loja. A tela nova vem do site, arquivo por arquivo, conferida pelo SHA-256,
 * e o Capacitor passa a abrir a pasta baixada no lugar da que veio no APK. Se ela não abrir, a anterior volta
 * sozinha na próxima vez. Quando muda a parte Android, baixa o APK do site e abre o instalador do Android.
 */
@CapacitorPlugin(name = "Atualizacao")
public class AtualizacaoPlugin extends Plugin {

    private static final String PREFS = "atualizacao";
    private static final long LIMITE_TELA = 20L * 1024 * 1024, LIMITE_APK = 80L * 1024 * 1024;
    private final ExecutorService leitura = Executors.newSingleThreadExecutor(), baixa = Executors.newSingleThreadExecutor();

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    private SharedPreferences doCapacitor() { return getContext().getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Activity.MODE_PRIVATE); }
    private File pastaWeb() { return new File(getContext().getFilesDir(), "web"); }
    private File arquivoApk() { return new File(new File(getContext().getCacheDir(), "app"), "Financas.apk"); }

    /** Roda antes de a tela abrir. A versão baixada da última vez não confirmou que abriu: volta para a anterior. */
    @Override
    public void load() {
        SharedPreferences p = prefs();
        String testando = p.getString("testando", null);
        if (testando == null) return;
        SharedPreferences cap = doCapacitor();
        if (testando.equals(cap.getString(WebView.CAP_SERVER_PATH, ""))) cap.edit().putString(WebView.CAP_SERVER_PATH, p.getString("anterior", "")).commit();
        p.edit().remove("testando").remove("anterior").putString("voltou", testando).commit();
    }

    @PluginMethod
    public void estado(PluginCall call) {
        JSObject r = new JSObject();
        try {
            PackageInfo i = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            r.put("codigo", PackageInfoCompat.getLongVersionCode(i));
            r.put("nome", i.versionName);
        } catch (Exception e) { r.put("codigo", 0); r.put("nome", ""); }
        String atual = doCapacitor().getString(WebView.CAP_SERVER_PATH, "");
        r.put("baixada", atual != null && !atual.isEmpty());
        r.put("voltou", prefs().getString("voltou", null) != null);
        call.resolve(r);
    }

    /** Lê um texto do site (o versao.json). Pelo Android, sem depender das regras de CORS do navegador. */
    @PluginMethod
    public void ler(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) { call.reject("O endereço do site precisa começar com https://."); return; }
        leitura.execute(() -> {
            File tmp = null;
            try {
                tmp = File.createTempFile("versao", ".json", getContext().getCacheDir());
                baixar(url, tmp, 4L * 1024 * 1024, null);
                JSObject r = new JSObject();
                r.put("texto", new String(java.nio.file.Files.readAllBytes(tmp.toPath()), StandardCharsets.UTF_8));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(motivo(e));
            } finally {
                if (tmp != null) tmp.delete();
            }
        });
    }

    /** Baixa a tela nova para files/web/<versao>, conferindo cada arquivo. Só troca a pasta inteira no fim. */
    @PluginMethod
    public void baixar(PluginCall call) {
        String base = call.getString("base", ""), versao = call.getString("versao", "");
        JSArray arquivos = call.getArray("arquivos");
        if (!base.startsWith("https://") || !versao.matches("[a-f0-9]{6,64}") || arquivos == null) { call.reject("Pedido de atualização inválido."); return; }
        baixa.execute(() -> {
            File raiz = pastaWeb(), destino = new File(raiz, versao), parcial = new File(raiz, versao + ".parcial");
            try {
                apagar(parcial);
                if (!parcial.mkdirs()) throw new IOException("Sem espaço para baixar a versão nova.");
                String raizCanonica = parcial.getCanonicalPath() + File.separator;
                long total = 0;
                for (int i = 0; i < arquivos.length(); i++) total += arquivos.getJSONArray(i).getLong(1);
                if (total > LIMITE_TELA) throw new IOException("A versão nova é grande demais.");
                long feitos = 0;
                for (int i = 0; i < arquivos.length(); i++) {
                    JSONArray a = arquivos.getJSONArray(i);
                    String caminho = a.getString(0), sha = a.getString(2);
                    if (caminho.isEmpty() || caminho.startsWith("/") || caminho.contains("..") || caminho.contains("\\")) throw new IOException("Arquivo com caminho inválido: " + caminho);
                    File f = new File(parcial, caminho);
                    if (!f.getCanonicalPath().startsWith(raizCanonica)) throw new IOException("Arquivo com caminho inválido: " + caminho);
                    File pai = f.getParentFile();
                    if (pai != null && !pai.exists() && !pai.mkdirs()) throw new IOException("Não deu para criar a pasta de " + caminho);
                    String obtido = baixar(base + "/" + codificar(caminho) + "?v=" + versao, f, LIMITE_TELA, null);
                    if (!obtido.equalsIgnoreCase(sha)) throw new IOException("O arquivo " + caminho + " chegou diferente do esperado. Tente de novo.");
                    feitos += a.getLong(1);
                    JSObject p = new JSObject();
                    p.put("parte", total > 0 ? (double) feitos / total : 1);
                    notifyListeners("progresso", p);
                }
                if (!new File(parcial, "index.html").exists()) throw new IOException("A versão nova veio sem a página inicial.");
                apagar(destino);
                if (!parcial.renameTo(destino)) throw new IOException("Não deu para guardar a versão nova.");
                JSObject r = new JSObject();
                r.put("pasta", destino.getAbsolutePath());
                call.resolve(r);
            } catch (Exception e) {
                apagar(parcial);
                call.reject(motivo(e));
            }
        });
    }

    /** Passa a abrir a pasta baixada. A tela recarrega na hora; se não confirmar que abriu, volta na próxima abertura. */
    @PluginMethod
    public void usar(PluginCall call) {
        String pasta = call.getString("pasta", "");
        try {
            File f = new File(pasta);
            if (!f.getCanonicalPath().startsWith(pastaWeb().getCanonicalPath() + File.separator) || !new File(f, "index.html").exists()) { call.reject("Versão baixada não encontrada."); return; }
        } catch (IOException e) { call.reject(motivo(e)); return; }
        SharedPreferences cap = doCapacitor();
        prefs().edit().putString("testando", pasta).putString("anterior", cap.getString(WebView.CAP_SERVER_PATH, "")).remove("voltou").commit();
        cap.edit().putString(WebView.CAP_SERVER_PATH, pasta).commit();
        call.resolve();
        getActivity().runOnUiThread(() -> getBridge().setServerBasePath(pasta));
    }

    /** A tela abriu: a versão em uso fica, e as outras baixadas são apagadas. */
    @PluginMethod
    public void confirmar(PluginCall call) {
        prefs().edit().remove("testando").remove("anterior").remove("voltou").commit();
        String atual = doCapacitor().getString(WebView.CAP_SERVER_PATH, "");
        File[] pastas = pastaWeb().listFiles();
        if (pastas != null) for (File f : pastas) if (atual == null || !f.getAbsolutePath().equals(atual)) apagar(f);
        call.resolve();
    }

    /** Baixa o APK do site. Se o Android ainda não deixa este app instalar, abre a tela para permitir. */
    @PluginMethod
    public void baixarApp(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) { call.reject("O endereço do site precisa começar com https://."); return; }
        baixa.execute(() -> {
            File apk = arquivoApk();
            try {
                File pai = apk.getParentFile();
                if (pai != null && !pai.exists() && !pai.mkdirs()) throw new IOException("Sem espaço para baixar o app.");
                baixar(url, apk, LIMITE_APK, (lidos, total) -> {
                    JSObject p = new JSObject();
                    p.put("parte", total > 0 ? (double) lidos / total : 0);
                    notifyListeners("progresso", p);
                });
                PackageInfo novo = getContext().getPackageManager().getPackageArchiveInfo(apk.getAbsolutePath(), 0);
                if (novo == null || !getContext().getPackageName().equals(novo.packageName)) throw new IOException("O arquivo do site não é o app do Finanças.");
                PackageInfo atual = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
                if (PackageInfoCompat.getLongVersionCode(novo) < PackageInfoCompat.getLongVersionCode(atual)) throw new IOException("O app do site é mais antigo que o instalado.");
                JSObject r = new JSObject();
                r.put("permitir", !getContext().getPackageManager().canRequestPackageInstalls());
                if (r.getBool("permitir")) abrirPermissao(); else abrirInstalador(apk);
                call.resolve(r);
            } catch (Exception e) {
                apk.delete();
                call.reject(motivo(e));
            }
        });
    }

    /** Depois de permitir, abre o instalador com o APK já baixado. */
    @PluginMethod
    public void instalarApp(PluginCall call) {
        File apk = arquivoApk();
        if (!apk.exists()) { call.reject("Baixe o app de novo."); return; }
        if (!getContext().getPackageManager().canRequestPackageInstalls()) { abrirPermissao(); call.reject("Permita instalar apps do Finanças e volte aqui."); return; }
        abrirInstalador(apk);
        call.resolve();
    }

    private void abrirPermissao() {
        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
    }

    private void abrirInstalador(File apk) {
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
    }

    private interface Progresso { void andou(long lidos, long total); }

    /** Baixa para `destino` e devolve o SHA-256 do que chegou. */
    private static String baixar(String url, File destino, long limite, Progresso progresso) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Cache-Control", "no-cache");
        try {
            int codigo = c.getResponseCode();
            if (codigo == 404) throw new IOException("O site ainda não tem esse arquivo.");
            if (codigo != 200) throw new IOException("O site respondeu " + codigo + ".");
            long total = c.getContentLengthLong(), lidos = 0, ultimo = 0;
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(destino)) {
                byte[] b = new byte[64 * 1024];
                int n;
                while ((n = in.read(b)) > 0) {
                    lidos += n;
                    if (lidos > limite) throw new IOException("Arquivo grande demais.");
                    md.update(b, 0, n);
                    out.write(b, 0, n);
                    if (progresso != null && lidos - ultimo > 256 * 1024) { ultimo = lidos; progresso.andou(lidos, total); }
                }
            }
            if (progresso != null) progresso.andou(lidos, lidos);
            StringBuilder s = new StringBuilder();
            for (byte x : md.digest()) s.append(String.format("%02x", x));
            return s.toString();
        } finally {
            c.disconnect();
        }
    }

    private static String codificar(String caminho) throws Exception {
        StringBuilder s = new StringBuilder();
        for (String parte : caminho.split("/")) {
            if (s.length() > 0) s.append('/');
            s.append(URLEncoder.encode(parte, "UTF-8").replace("+", "%20"));
        }
        return s.toString();
    }

    private static void apagar(File f) {
        if (f == null || !f.exists()) return;
        File[] dentro = f.listFiles();
        if (dentro != null) for (File x : dentro) apagar(x);
        f.delete();
    }

    private static String motivo(Exception e) {
        if (e instanceof java.net.UnknownHostException || e instanceof java.net.ConnectException || e instanceof java.net.SocketTimeoutException) return "Sem conexão com o site. Confira a internet e tente de novo.";
        return e.getMessage() != null ? e.getMessage() : "Não deu para atualizar.";
    }
}
