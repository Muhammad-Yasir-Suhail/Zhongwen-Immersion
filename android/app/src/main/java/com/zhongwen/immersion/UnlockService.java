package com.zhongwen.immersion;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.IBinder;

/**
 * Keeps running in the background so that:
 *  - the current kanji is shown as a card on the lock screen (a lock-screen notification), and
 *  - every time the phone is unlocked (USER_PRESENT), widgets, the card and the wallpaper move to the next kanji.
 * Android only delivers the unlock event to apps that are running, which is why this is a foreground service.
 */
public class UnlockService extends Service {
    private static final int NOTIF_ID = 42;
    private static final String CH_CARD = "lock_card";
    private static final String CH_BG = "background";
    private static volatile boolean running;

    private final BroadcastReceiver unlock = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            if (Intent.ACTION_USER_PRESENT.equals(i.getAction())) KanjiState.onUnlock(c);
        }
    };

    static void start(Context c) {
        Intent i = new Intent(c, UnlockService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) {
            // Android 12+ refuses to start it from the background; it starts next time the app or widget settings open.
            android.util.Log.w("UnlockService", "Could not start now: " + e);
        }
    }

    static void stop(Context c) { c.stopService(new Intent(c, UnlockService.class)); }

    static void refresh(Context c) {
        if (!running) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.notify(NOTIF_ID, build(c));
    }

    @Override public void onCreate() {
        super.onCreate();
        channels(this);
        IntentFilter f = new IntentFilter(Intent.ACTION_USER_PRESENT);
        // USER_PRESENT is sent by System UI (not the system process), so the receiver must accept other senders.
        // It is a protected broadcast: only the system can send it, so this is safe.
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(unlock, f, Context.RECEIVER_EXPORTED);
        else registerReceiver(unlock, f);
        running = true;
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification n = build(this);
        if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(NOTIF_ID, n);
        if (!KanjiState.serviceNeeded(this)) stopSelf();
        return START_STICKY;
    }

    @Override public void onDestroy() {
        running = false;
        try { unregisterReceiver(unlock); } catch (Exception ignored) { }
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private static void channels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        // Default importance (so it is allowed on the lock screen) but completely silent.
        NotificationChannel card = new NotificationChannel(CH_CARD, c.getString(R.string.channel_card), NotificationManager.IMPORTANCE_DEFAULT);
        card.setDescription(c.getString(R.string.channel_card_desc));
        card.setSound(null, null);
        card.enableVibration(false);
        card.setShowBadge(false);
        card.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel bg = new NotificationChannel(CH_BG, c.getString(R.string.channel_bg), NotificationManager.IMPORTANCE_MIN);
        bg.setDescription(c.getString(R.string.channel_bg_desc));
        bg.setShowBadge(false);
        bg.setLockscreenVisibility(Notification.VISIBILITY_SECRET);
        nm.createNotificationChannel(card);
        nm.createNotificationChannel(bg);
    }

    static Notification build(Context c) {
        channels(c);
        boolean card = KanjiState.lockCard(c);
        int level = KanjiState.lockLevel(c);
        KanjiData.Kanji k = KanjiState.current(c, level);
        Notification.Builder b = new Notification.Builder(c, card ? CH_CARD : CH_BG)
                .setSmallIcon(R.drawable.ic_stat_kanji)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_RECOMMENDATION);
        if (!card || k == null) {
            return b.setContentTitle("Character widget is active")
                    .setContentText("Changes your character each time you unlock.")
                    .setVisibility(Notification.VISIBILITY_SECRET)
                    .setContentIntent(PendingIntent.getActivity(c, 1, new Intent(c, WidgetConfigActivity.class), PendingIntent.FLAG_IMMUTABLE))
                    .build();
        }
        String sub = KanjiData.levelName(level) + " · " + (KanjiState.index(c, level) + 1) + "/" + KanjiState.size(c, level);
        String detail = k.kana() + "\n" + k.meaning + (k.wordLine().isEmpty() ? "" : "\n" + k.wordLine());
        return b.setContentTitle(KanjiWidget.ja(k.c + "   " + k.romaji()))
                .setContentText(k.meaning)
                .setSubText(sub)
                .setStyle(new Notification.BigTextStyle().bigText(KanjiWidget.ja(detail)))
                .setLargeIcon(Icon.createWithBitmap(Render.icon(k.c, 192)))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setColor(0xFFC0392B)
                .setContentIntent(KanjiWidget.openApp(c, "kanji/" + k.c, 0))
                .addAction(new Notification.Action.Builder(Icon.createWithResource(c, R.drawable.ic_volume), "🔊 Listen", ActionReceiver.intent(c, ActionReceiver.SPEAK, level, 0)).build())
                .addAction(new Notification.Action.Builder(Icon.createWithResource(c, R.drawable.ic_next), "Next ›", ActionReceiver.intent(c, ActionReceiver.NEXT, level, 0)).build())
                .build();
    }
}
