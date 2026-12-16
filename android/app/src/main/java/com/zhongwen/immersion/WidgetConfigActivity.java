package com.zhongwen.immersion;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;

/**
 * Kanji widget settings: opened when the widget is added (or reconfigured) and from the app's Settings page.
 * Chooses the HSK level and the lock-screen behaviour.
 */
public class WidgetConfigActivity extends Activity {
    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private int level;
    private LinearLayout root;
    private FrameLayout preview;
    private final Button[] levelBtns = new Button[7];
    private Switch swUnlock, swCard, swWallpaper;
    private TextView position;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        setResult(RESULT_CANCELED);
        Bundle ex = getIntent().getExtras();
        if (ex != null) widgetId = ex.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        boolean forWidget = widgetId != AppWidgetManager.INVALID_APPWIDGET_ID;
        level = forWidget && KanjiState.prefs(this).contains("lvl_" + widgetId) ? KanjiState.widgetLevel(this, widgetId) : KanjiState.lockLevel(this);

        ScrollView scroll = new ScrollView(this);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        root.setPadding(pad, dp(16), pad, dp(32));
        scroll.addView(root);
        setContentView(scroll);
        setTitle(forWidget ? "Set up your hanzi card" : getString(R.string.widget_settings));

        text("A Chinese character with its pinyin, meaning, an example word and voice. Tap 🔊 to hear it, ▶| for the next one, or the character to open its page in the app.", 14, false, 0);

        preview = new FrameLayout(this);
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(150));
        pl.setMargins(0, dp(16), 0, dp(4));
        root.addView(preview, pl);
        position = text("", 13, false, 0);

        heading("HSK level");
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        for (int i = 0; i < 7; i++) {
            final int lv = i + 1;
            Button b = new Button(this);
            b.setText((lv == 7 ? "7–9" : String.valueOf(lv)) + "\n" + KanjiState.size(this, lv));
            b.setAllCaps(false);
            b.setTextSize(13);
            b.setContentDescription(KanjiData.levelName(lv) + ", " + KanjiState.size(this, lv) + " characters");
            b.setOnClickListener(v -> { level = lv; refresh(); });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(64), 1);
            lp.setMargins(i == 0 ? 0 : dp(4), 0, 0, 0);
            row.addView(b, lp);
            levelBtns[i] = b;
        }
        root.addView(row);
        text("HSK 1 is the easiest (most common characters), HSK 7–9 the hardest. Characters come in order of how often they are used.", 13, false, dp(6));
        Button restart = new Button(this);
        restart.setText("Start this level again from the first character");
        restart.setAllCaps(false);
        restart.setOnClickListener(v -> { KanjiState.prefs(this).edit().putInt("idx_" + level, 0).apply(); refresh(); });
        root.addView(restart);

        heading("Lock screen");
        SharedPreferences p = KanjiState.prefs(this);
        swUnlock = toggle("Next character every time I unlock my phone", "The widget and lock-screen card move to the next character each time you unlock.", KanjiState.changeOnUnlock(this));
        swCard = toggle("Show the character on my lock screen", "Shows a hanzi card on the lock screen, with 🔊 Listen and Next buttons. Works on every phone.", KanjiState.lockCard(this));
        swWallpaper = toggle("Also make it my lock-screen wallpaper", "Draws the character, its reading and meaning as your lock-screen wallpaper. This replaces your current lock-screen wallpaper.", KanjiState.lockWallpaper(this));
        text("If your phone lets you place widgets on the lock screen, you can add the “Hanzi card” widget there too.", 13, false, dp(8));

        Tts tts = Tts.get(this);
        tts.whenReady(() -> runOnUiThread(() -> {
            if (tts.hasChinese()) return;
            heading("Voice");
            text("No Chinese voice is installed, so 🔊 will be silent. Install one in your phone's text-to-speech settings (Speech Services by Google → Chinese (Mandarin)).", 14, false, 0);
            Button b = new Button(this);
            b.setText("Open text-to-speech settings");
            b.setAllCaps(false);
            b.setOnClickListener(v -> { try { startActivity(new Intent("com.android.settings.TTS_SETTINGS")); } catch (Exception e) { startActivity(new Intent(android.provider.Settings.ACTION_SETTINGS)); } });
            root.addView(b, root.getChildCount() - 1);
        }));

        Button save = new Button(this);
        save.setText(forWidget ? "Add hanzi card" : "Save");
        save.setAllCaps(false);
        save.setTextSize(17);
        save.setTextColor(0xFFFFFFFF);
        save.setBackgroundTintList(ColorStateList.valueOf(getColor(R.color.accent)));
        LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56));
        sl.setMargins(0, dp(24), 0, 0);
        root.addView(save, sl);
        save.setOnClickListener(v -> save(p, forWidget));

        if (!forWidget) {
            AppWidgetManager m = getSystemService(AppWidgetManager.class);
            if (m != null && m.isRequestPinAppWidgetSupported()) {
                Button pin = new Button(this);
                pin.setText("Add the hanzi card to my home screen");
                pin.setAllCaps(false);
                pin.setOnClickListener(v -> {
                    save(p, false);
                    m.requestPinAppWidget(new ComponentName(this, KanjiWidget.class), null, null);
                });
                root.addView(pin);
            } else {
                text("To add the widget: long-press your home screen → Widgets → Zhongwen Immersion → Hanzi card.", 13, false, dp(12));
            }
        }
        refresh();
    }

    private void save(SharedPreferences p, boolean forWidget) {
        p.edit().putBoolean("unlock", swUnlock.isChecked())
                .putBoolean("lock_card", swCard.isChecked())
                .putBoolean("wallpaper", swWallpaper.isChecked())
                .putInt("lock_level", level).apply();
        if (forWidget) KanjiState.setWidgetLevel(this, widgetId, level);
        if (swCard.isChecked() && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
        KanjiState.ensureService(this); // this screen is in the foreground, so Android allows the service to start
        KanjiState.refreshAll(this);
        if (forWidget) {
            AppWidgetManager.getInstance(this).updateAppWidget(widgetId, KanjiWidget.views(this, widgetId));
            setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
            finish();
        } else {
            Toasts.show(this, "Saved");
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        KanjiState.ensureService(this);
        KanjiState.refreshAll(this);
    }

    private void refresh() {
        for (int i = 0; i < levelBtns.length; i++) {
            boolean on = i + 1 == level;
            Button b = levelBtns[i];
            GradientDrawable bg = new GradientDrawable();
            bg.setCornerRadius(dp(14));
            bg.setColor(getColor(on ? R.color.accent : R.color.accent_soft));
            b.setBackground(bg);
            b.setTextColor(on ? 0xFFFFFFFF : getColor(R.color.on_accent_soft));
            b.setTypeface(null, on ? Typeface.BOLD : Typeface.NORMAL);
            b.setSelected(on);
        }
        preview.removeAllViews();
        View v = KanjiWidget.views(this, level, 999).apply(this, preview);
        preview.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        position.setText("Showing character " + (KanjiState.index(this, level) + 1) + " of " + KanjiState.size(this, level) + " in " + KanjiData.levelName(level) + ".");
    }

    private TextView heading(String s) { return text(s, 18, true, dp(24)); }

    private TextView text(String s, int sp, boolean bold, int top) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        if (bold) t.setTypeface(null, Typeface.BOLD);
        t.setPadding(0, top, 0, dp(4));
        root.addView(t);
        return t;
    }

    private Switch toggle(String title, String desc, boolean checked) {
        Switch s = new Switch(this);
        s.setText(title);
        s.setTextSize(16);
        s.setChecked(checked);
        s.setMinHeight(dp(48));
        s.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, dp(10), 0, 0);
        root.addView(s, lp);
        TextView d = text(desc, 13, false, 0);
        d.setAlpha(0.75f);
        return s;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
