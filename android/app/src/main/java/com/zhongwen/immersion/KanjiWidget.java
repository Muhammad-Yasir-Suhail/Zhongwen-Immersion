package com.zhongwen.immersion;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.LocaleSpan;
import android.view.View;
import android.widget.RemoteViews;

import java.util.Locale;

/** The kanji card widget (home screen, and lock screen on devices that allow lock-screen widgets). */
public class KanjiWidget extends AppWidgetProvider {

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) m.updateAppWidget(id, views(c, id));
        KanjiState.ensureService(c);
    }

    @Override public void onDeleted(Context c, int[] ids) {
        for (int id : ids) KanjiState.forgetWidget(c, id);
    }

    @Override public void onDisabled(Context c) { KanjiState.ensureService(c); }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : KanjiState.widgetIds(c)) m.updateAppWidget(id, views(c, id));
    }

    /** Chinese locale on the characters so phones set to other languages show the simplified Chinese glyph shape. */
    static CharSequence ja(String s) {
        SpannableString sp = new SpannableString(s);
        sp.setSpan(new LocaleSpan(Locale.SIMPLIFIED_CHINESE), 0, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return sp;
    }

    static RemoteViews views(Context c, int widgetId) { return views(c, KanjiState.widgetLevel(c, widgetId), widgetId); }

    static RemoteViews views(Context c, int level, int widgetId) {
        KanjiData.Kanji k = KanjiState.current(c, level);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_kanji);
        v.setTextViewText(R.id.level, KanjiData.levelName(level) + " · " + (KanjiState.index(c, level) + 1) + "/" + KanjiState.size(c, level));
        if (k != null) {
            v.setTextViewText(R.id.kanji, ja(k.c));
            v.setTextViewText(R.id.romaji, k.romaji());
            v.setTextViewText(R.id.kana, ja(k.kana()));
            v.setTextViewText(R.id.meaning, k.meaning);
            String w = k.wordLine();
            v.setTextViewText(R.id.word, ja(w));
            v.setViewVisibility(R.id.word, w.isEmpty() ? View.GONE : View.VISIBLE);
            v.setContentDescription(R.id.kanji, k.c + ", " + k.romaji() + ", " + k.meaning);
            v.setOnClickPendingIntent(R.id.body, openApp(c, "kanji/" + k.c, widgetId));
        }
        v.setOnClickPendingIntent(R.id.speak, ActionReceiver.intent(c, ActionReceiver.SPEAK, level, widgetId));
        v.setOnClickPendingIntent(R.id.next, ActionReceiver.intent(c, ActionReceiver.NEXT, level, widgetId));
        return v;
    }

    /** Opens the app on a page, e.g. "kanji/日" → the kanji's detail page. */
    static PendingIntent openApp(Context c, String route, int requestCode) {
        Intent i = new Intent(c, MainActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse("zhongwen://open/" + requestCode))
                .putExtra(MainActivity.EXTRA_ROUTE, route)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 7000 + requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
