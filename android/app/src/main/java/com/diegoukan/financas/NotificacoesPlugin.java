package com.diegoukan.financas;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import android.app.Activity;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Ponte entre a tela do app e o serviço que lê as notificações. */
@CapacitorPlugin(name = "Notificacoes", permissions = { @Permission(alias = "avisar", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class NotificacoesPlugin extends Plugin {

    private static WeakReference<NotificacoesPlugin> atual = new WeakReference<>(null);
    /** A tela está na frente: a resposta do assistente aparece nela, não na barra de notificações. */
    private static volatile boolean naFrente;
    private boolean jaPediuAvisar;

    @Override
    public void load() {
        atual = new WeakReference<>(this);
    }

    /** Chegou aviso, ou o servidor respondeu, com o app aberto: a tela atualiza na hora. */
    static void avisar() {
        NotificacoesPlugin p = atual.get();
        if (p != null) p.notifyListeners("novo", new JSObject());
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        naFrente = true;
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        naFrente = false;
    }

    /**
     * Respondeu ao assistente pela notificação. Com a tela viva, mesmo por trás, a conversa segue na hora (o Capacitor não
     * para o JavaScript em segundo plano). Falso: o app está fechado e a resposta precisa esperar.
     */
    static boolean responder(JSObject r) {
        NotificacoesPlugin p = atual.get();
        Activity a = p == null ? null : p.getActivity();
        if (a == null || a.isDestroyed() || p.getBridge() == null || p.getBridge().getWebView() == null) return false;
        p.notifyListeners("responder", r, true);
        return true;
    }

    /** Tocou no aviso de "lançado": a tela vai para a rota, mesmo que ainda esteja abrindo. */
    static void abrir(String rota) {
        NotificacoesPlugin p = atual.get();
        if (p != null) p.notifyListeners("abrir", new JSObject().put("rota", rota), true);
    }

    @PluginMethod
    public void estado(PluginCall call) {
        Context c = getContext();
        String token = Fila.token(c);
        long ultimo = Fila.ultimo(c);
        PowerManager pm = c.getSystemService(PowerManager.class);
        JSObject r = new JSObject();
        r.put("permitido", NotificationManagerCompat.getEnabledListenerPackages(c).contains(c.getPackageName()));
        r.put("apps", new JSArray(Fila.apps(c)));
        r.put("ligado", token != null);
        r.put("final", token == null ? null : token.substring(token.length() - 4));
        r.put("ultimo", ultimo == 0 ? null : ultimo);
        r.put("sozinho", Fila.sozinho(c));
        r.put("bateria", pm == null || pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        r.put("avisar", NotificationManagerCompat.from(c).areNotificationsEnabled());
        call.resolve(r);
    }

    /** A permissão só pode ser dada pela própria pessoa, na tela do Android. */
    @PluginMethod
    public void pedirPermissao(PluginCall call) {
        Context c = getContext();
        Intent direto = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(
            Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
            new ComponentName(c, LeitorDeNotificacoes.class).flattenToString()
        );
        try {
            getActivity().startActivity(direto);
        } catch (ActivityNotFoundException | SecurityException e) {
            getActivity().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
        }
        call.resolve();
    }

    /** Abre os dados do app, onde fica "Permitir configurações restritas" do Android 13 em diante. */
    @PluginMethod
    public void abrirDadosDoApp(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)));
        call.resolve();
    }

    /** O Android pergunta se o app pode rodar sem restrição de bateria. Sem isso, a Samsung põe o app para dormir. */
    @PluginMethod
    public void pedirBateria(PluginCall call) {
        Context c = getContext();
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.fromParts("package", c.getPackageName(), null)));
        } catch (ActivityNotFoundException | SecurityException e) {
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", c.getPackageName(), null)));
        }
        call.resolve();
    }

    /**
     * Pede para mostrar o aviso de "lançado" e as respostas do assistente. Se o Android já não pergunta mais, abre a tela
     * das notificações do app, a não ser com `semAjustes` (o pedido veio de outro gesto, não de "permitir notificações").
     */
    @PluginMethod
    public void pedirAvisar(PluginCall call) {
        if (NotificationManagerCompat.from(getContext()).areNotificationsEnabled()) {
            call.resolve(new JSObject().put("avisar", true));
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("avisar") != PermissionState.GRANTED && !jaPediuAvisar) {
            jaPediuAvisar = true;
            requestPermissionForAlias("avisar", call, "respondeuAvisar");
            return;
        }
        if (!Boolean.TRUE.equals(call.getBoolean("semAjustes", false))) {
            getActivity().startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        }
        call.resolve(new JSObject().put("avisar", false));
    }

    @PermissionCallback
    private void respondeuAvisar(PluginCall call) {
        call.resolve(new JSObject().put("avisar", NotificationManagerCompat.from(getContext()).areNotificationsEnabled()));
    }

    /** Resposta do assistente na barra, só com a tela por trás. `mostrado` falso: a tela está na frente e mostra ela mesma. */
    @PluginMethod
    public void mostrarIa(PluginCall call) {
        String sessao = call.getString("sessao"), rota = call.getString("rota", "/assistente");
        if (sessao == null || rota == null || !rota.startsWith("/")) {
            call.reject("Aviso do assistente inválido.");
            return;
        }
        if (naFrente) {
            call.resolve(new JSObject().put("mostrado", false));
            return;
        }
        JSArray opcoes = call.getArray("opcoes", new JSArray());
        JSONObject confirmar = call.getObject("confirmar", null);
        boolean mostrado = Assistente.mostrar(getContext(), sessao, call.getString("titulo", "Assistente"), call.getString("texto", ""), rota, opcoes == null ? new JSONArray() : opcoes, confirmar);
        call.resolve(new JSObject().put("mostrado", mostrado));
    }

    /** A conversa foi aberta na tela: a notificação dela sai da barra. */
    @PluginMethod
    public void limparIa(PluginCall call) {
        String sessao = call.getString("sessao");
        if (sessao != null) Assistente.limpar(getContext(), sessao);
        call.resolve();
    }

    /** Respostas dadas pela notificação com o app fechado. Saem da lista ao ler. */
    @PluginMethod
    public void respostasGuardadas(PluginCall call) {
        call.resolve(new JSObject().put("respostas", Assistente.guardadas(getContext())));
    }

    @PluginMethod
    public void apps(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        Intent abre = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        TreeMap<String, String> nomes = new TreeMap<>();
        for (ResolveInfo i : pm.queryIntentActivities(abre, 0)) nomes.put(i.activityInfo.packageName, i.loadLabel(pm).toString());
        nomes.remove(getContext().getPackageName());
        JSArray lista = new JSArray();
        nomes.forEach((id, nome) -> lista.put(new JSObject().put("id", id).put("nome", nome)));
        call.resolve(new JSObject().put("apps", lista));
    }

    @PluginMethod
    public void escolher(PluginCall call) {
        try {
            Fila.escolher(getContext(), new HashSet<>(textos(call, "apps")));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Lista de apps inválida.", e);
        }
    }

    @PluginMethod
    public void pendentes(PluginCall call) {
        call.resolve(new JSObject().put("avisos", Fila.lista(getContext())));
    }

    @PluginMethod
    public void remover(PluginCall call) {
        try {
            Fila.remover(getContext(), textos(call, "ids"));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Lista de avisos inválida.", e);
        }
    }

    /** Guarda o token que só pode lançar. O endereço precisa ser https: o token não viaja aberto. */
    @PluginMethod
    public void ligar(PluginCall call) {
        String endpoint = call.getString("endpoint", ""), projeto = call.getString("projeto", ""), token = call.getString("token", "");
        if (!endpoint.startsWith("https://") || projeto.isEmpty() || !token.matches("fin_[\\w-]{43}")) {
            call.reject("Dados de ligação inválidos.");
            return;
        }
        Fila.ligar(getContext(), endpoint, projeto, token);
        Envio.enviar(getContext());
        call.resolve();
    }

    /** O que a tela decide e o celular precisa saber com o app fechado. */
    @PluginMethod
    public void ajustar(PluginCall call) {
        JSObject lembradas = call.getObject("lembradas", new JSObject());
        boolean sozinho = Boolean.TRUE.equals(call.getBoolean("sozinho", false));
        Fila.ajustar(getContext(), sozinho, lembradas == null ? "{}" : lembradas.toString());
        if (sozinho) Envio.enviar(getContext());
        call.resolve();
    }

    /** Manda agora o que estiver esperando. `ok` falso: algo ficou sem resposta (sem internet, servidor fora). */
    @PluginMethod
    public void enviar(PluginCall call) {
        Envio.agora(getContext(), ok -> call.resolve(new JSObject().put("ok", ok)));
    }

    @PluginMethod
    public void limpar(PluginCall call) {
        Fila.limpar(getContext());
        call.resolve();
    }

    private static List<String> textos(PluginCall call, String chave) throws JSONException {
        JSArray a = call.getArray(chave, new JSArray());
        List<String> r = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) r.add(a.getString(i));
        return r;
    }
}
