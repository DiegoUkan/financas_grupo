package com.diegoukan.financas;

import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.TreeMap;
import org.json.JSONException;

/** Ponte entre a tela do app e o serviço que lê as notificações. */
@CapacitorPlugin(name = "Notificacoes")
public class NotificacoesPlugin extends Plugin {

    private static WeakReference<NotificacoesPlugin> atual = new WeakReference<>(null);

    @Override
    public void load() {
        atual = new WeakReference<>(this);
    }

    /** Chegou aviso com o app aberto: a tela atualiza na hora. */
    static void avisar() {
        NotificacoesPlugin p = atual.get();
        if (p != null) p.notifyListeners("novo", new JSObject());
    }

    @PluginMethod
    public void estado(PluginCall call) {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("permitido", NotificationManagerCompat.getEnabledListenerPackages(c).contains(c.getPackageName()));
        r.put("apps", new JSArray(Fila.apps(c)));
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
