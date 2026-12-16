package com.zhongwen.immersion;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Restarts the lock-screen card / unlock updates after a reboot or an app update. */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent intent) {
        KanjiState.ensureService(c);
        KanjiWidget.updateAll(c);
    }
}
