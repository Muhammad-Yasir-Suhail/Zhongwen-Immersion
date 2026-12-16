package com.zhongwen.immersion;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Saved widget state: the HSK level of each widget, the position in each level's kanji list
 * (shared by every widget and the lock-screen card showing that level), and the lock-screen options.
 */
final class KanjiState {
    private static final String PREFS = "kanji_widget";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    // ---- per widget ----
    /** A widget added without its setup screen (e.g. pinned from the app) uses the level chosen most recently. */
    static int widgetLevel(Context c, int widgetId) {
        SharedPreferences p = prefs(c);
        if (!p.contains("lvl_" + widgetId)) p.edit().putInt("lvl_" + widgetId, lockLevel(c)).apply();
        return p.getInt("lvl_" + widgetId, 1);
    }
    static void setWidgetLevel(Context c, int widgetId, int level) { prefs(c).edit().putInt("lvl_" + widgetId, level).apply(); }
    static void forgetWidget(Context c, int widgetId) { prefs(c).edit().remove("lvl_" + widgetId).apply(); }

    // ---- position per level ----
    static int index(Context c, int level) { return prefs(c).getInt("idx_" + level, 0); }
    static int size(Context c, int level) { return KanjiData.list(c, level).size(); }
    static KanjiData.Kanji current(Context c, int level) { return KanjiData.at(c, level, index(c, level)); }
    static void advance(Context c, int level, int delta) {
        int n = Math.max(1, size(c, level));
        prefs(c).edit().putInt("idx_" + level, Math.floorMod(index(c, level) + delta, n)).apply();
    }

    // ---- lock screen options ----
    static boolean changeOnUnlock(Context c) { return prefs(c).getBoolean("unlock", true); }
    static boolean lockCard(Context c) { return prefs(c).getBoolean("lock_card", true); }
    static boolean lockWallpaper(Context c) { return prefs(c).getBoolean("wallpaper", false); }
    static int lockLevel(Context c) { return prefs(c).getInt("lock_level", 1); }
    static boolean lockLevelSet(Context c) { return prefs(c).contains("lock_level"); }

    static int[] widgetIds(Context c) {
        return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, KanjiWidget.class));
    }

    /** Every level currently on screen somewhere (widgets, lock-screen card, wallpaper). */
    static Set<Integer> activeLevels(Context c) {
        Set<Integer> s = new LinkedHashSet<>();
        for (int id : widgetIds(c)) s.add(widgetLevel(c, id));
        if (lockCard(c) || lockWallpaper(c)) s.add(lockLevel(c));
        return s;
    }

    /** Called when the phone is unlocked: every visible level moves to its next kanji. */
    static void onUnlock(Context c) {
        if (!changeOnUnlock(c)) return;
        for (int level : activeLevels(c)) advance(c, level, 1);
        refreshAll(c);
    }

    /** Redraw widgets, the lock-screen card and (if chosen) the lock-screen wallpaper. */
    static void refreshAll(Context c) {
        KanjiWidget.updateAll(c);
        UnlockService.refresh(c);
        if (lockWallpaper(c)) LockWallpaper.applyAsync(c, current(c, lockLevel(c)));
    }

    /** The background service is needed for the lock-screen card and to notice unlocks. */
    static boolean serviceNeeded(Context c) {
        boolean somethingToChange = widgetIds(c).length > 0 || lockWallpaper(c) || lockCard(c);
        return lockCard(c) || (changeOnUnlock(c) && somethingToChange);
    }

    static void ensureService(Context c) {
        if (serviceNeeded(c)) UnlockService.start(c);
        else UnlockService.stop(c);
    }

    private KanjiState() {}
}
