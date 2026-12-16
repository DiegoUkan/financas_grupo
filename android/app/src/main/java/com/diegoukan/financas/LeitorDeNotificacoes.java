package com.diegoukan.financas;

import android.app.Notification;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * O Android chama este serviço a cada notificação, mesmo com o app fechado.
 * Só guarda avisos dos apps escolhidos e que falem de dinheiro. O resto é ignorado na hora.
 * Com "lançar sozinho" ligado, cada aviso guardado vai ao servidor na mesma hora.
 */
public class LeitorDeNotificacoes extends NotificationListenerService {

    private ConnectivityManager.NetworkCallback voltouInternet;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (ler(sbn)) {
            NotificacoesPlugin.avisar();
            Envio.enviar(this);
        }
    }

    /** O Android ligou o leitor (ao ligar o celular, ou depois de ter parado). */
    @Override
    public void onListenerConnected() {
        // Avisos que chegaram enquanto o leitor estava parado e ainda estão na barra. Os já vistos são ignorados.
        boolean novo = false;
        try {
            StatusBarNotification[] ativas = getActiveNotifications();
            if (ativas != null) for (StatusBarNotification sbn : ativas) novo |= ler(sbn);
        } catch (RuntimeException ignorada) {}
        if (novo) NotificacoesPlugin.avisar();
        Envio.enviar(this);

        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        if (cm != null && voltouInternet == null) {
            voltouInternet = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network rede) {
                    Envio.enviar(LeitorDeNotificacoes.this);
                }
            };
            try {
                cm.registerDefaultNetworkCallback(voltouInternet);
            } catch (RuntimeException e) {
                voltouInternet = null;
            }
        }
    }

    /** Alguns celulares param o leitor para poupar bateria. Ele pede para voltar na hora. */
    @Override
    public void onListenerDisconnected() {
        ConnectivityManager cm = getSystemService(ConnectivityManager.class);
        if (cm != null && voltouInternet != null) {
            try {
                cm.unregisterNetworkCallback(voltouInternet);
            } catch (RuntimeException ignorada) {}
        }
        voltouInternet = null;
        requestRebind(new ComponentName(this, LeitorDeNotificacoes.class));
    }

    /** Devolve true quando guardou um aviso novo. */
    private boolean ler(StatusBarNotification sbn) {
        if (sbn == null || sbn.getPackageName().equals(getPackageName())) return false;
        if (!Fila.apps(this).contains(sbn.getPackageName())) return false;
        Notification n = sbn.getNotification();
        if (n == null || n.extras == null) return false;
        if ((n.flags & (Notification.FLAG_GROUP_SUMMARY | Notification.FLAG_ONGOING_EVENT)) != 0) return false;

        Bundle e = n.extras;
        String titulo = texto(e, Notification.EXTRA_TITLE), curto = texto(e, Notification.EXTRA_TEXT), longo = texto(e, Notification.EXTRA_BIG_TEXT);
        String corpo = longo.length() > curto.length() ? longo : curto;
        if (!(titulo + " " + corpo).contains("R$")) return false;

        return Fila.guardar(this, sbn.getPackageName(), nome(sbn.getPackageName()), limitar(titulo, 200), limitar(corpo, 1000), sbn.getPostTime());
    }

    private static String texto(Bundle e, String chave) {
        CharSequence t = e.getCharSequence(chave);
        return t == null ? "" : t.toString();
    }

    private static String limitar(String s, int maximo) {
        return s.length() > maximo ? s.substring(0, maximo) : s;
    }

    private String nome(String app) {
        PackageManager pm = getPackageManager();
        try {
            return pm.getApplicationLabel(pm.getApplicationInfo(app, 0)).toString();
        } catch (PackageManager.NameNotFoundException e) {
            return app;
        }
    }
}
