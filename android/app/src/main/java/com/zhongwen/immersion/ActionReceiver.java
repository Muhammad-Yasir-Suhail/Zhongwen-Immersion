package com.zhongwen.immersion;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

import java.util.concurrent.atomic.AtomicBoolean;

/** Voice and "next" buttons on the widget and on the lock-screen card. */
public class ActionReceiver extends BroadcastReceiver {
    static final String SPEAK = "com.zhongwen.immersion.SPEAK";
    static final String NEXT = "com.zhongwen.immersion.NEXT";

    static PendingIntent intent(Context c, String action, int level, int requestCode) {
        Intent i = new Intent(c, ActionReceiver.class).setAction(action).putExtra("level", level);
        int code = (action.equals(SPEAK) ? 1 : 2) * 100000 + requestCode * 10 + level;
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override public void onReceive(Context c, Intent intent) {
        int level = intent.getIntExtra("level", 5);
        if (NEXT.equals(intent.getAction())) {
            KanjiState.advance(c, level, 1);
            KanjiState.refreshAll(c);
            KanjiState.ensureService(c); // button tap counts as user interaction, so the service may (re)start here
        } else if (SPEAK.equals(intent.getAction())) {
            KanjiData.Kanji k = KanjiState.current(c, level);
            if (k == null) return;
            // Keep the process alive until the voice has finished (the engine may need a moment to start).
            final PendingResult pr = goAsync();
            final AtomicBoolean done = new AtomicBoolean(false);
            Runnable finish = () -> { if (done.compareAndSet(false, true)) pr.finish(); };
            new Handler(Looper.getMainLooper()).postDelayed(finish, 9000);
            Tts t = Tts.get(c);
            t.speak("widget", k.speech(), 0.9f, null, ok -> {
                if (!ok && !t.hasChinese()) Toasts.show(c, "Install a Chinese voice: Settings → System → Languages → Text-to-speech.");
                finish.run();
            });
        }
    }
}
