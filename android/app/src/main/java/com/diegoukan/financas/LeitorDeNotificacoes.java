package com.diegoukan.financas;

import android.app.Notification;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * O Android chama este serviço a cada notificação, mesmo com o app fechado.
 * Só guarda avisos dos apps escolhidos e que falem de dinheiro. O resto é ignorado na hora.
 */
public class LeitorDeNotificacoes extends NotificationListenerService {

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getPackageName().equals(getPackageName())) return;
        if (!Fila.apps(this).contains(sbn.getPackageName())) return;
        Notification n = sbn.getNotification();
        if (n == null || n.extras == null) return;
        if ((n.flags & (Notification.FLAG_GROUP_SUMMARY | Notification.FLAG_ONGOING_EVENT)) != 0) return;

        Bundle e = n.extras;
        String titulo = texto(e, Notification.EXTRA_TITLE), curto = texto(e, Notification.EXTRA_TEXT), longo = texto(e, Notification.EXTRA_BIG_TEXT);
        String corpo = longo.length() > curto.length() ? longo : curto;
        if (!(titulo + " " + corpo).contains("R$")) return;

        if (Fila.guardar(this, sbn.getPackageName(), nome(sbn.getPackageName()), limitar(titulo, 200), limitar(corpo, 1000), sbn.getPostTime())) {
            NotificacoesPlugin.avisar();
        }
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
