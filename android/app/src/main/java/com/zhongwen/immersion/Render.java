package com.zhongwen.immersion;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.LocaleList;
import android.text.TextUtils;

import java.util.Locale;

/** Draws kanji as bitmaps: the lock-screen card's large icon and the lock-screen wallpaper. */
final class Render {
    private static final int RED = Color.rgb(192, 57, 43);

    private static Paint paint(Typeface tf, float size, int color) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        p.setTypeface(tf);
        p.setTextSize(size);
        p.setColor(color);
        p.setTextAlign(Paint.Align.CENTER);
        p.setTextLocales(new LocaleList(Locale.SIMPLIFIED_CHINESE));
        return p;
    }

    /** The kanji in white on a red disc (notification large icon). */
    static Bitmap icon(String kanji, int size) {
        Bitmap b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(b);
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG); bg.setColor(RED);
        cv.drawCircle(size / 2f, size / 2f, size / 2f, bg);
        Paint t = paint(Typeface.create(Typeface.SERIF, Typeface.BOLD), size * 0.62f, Color.WHITE);
        Rect r = new Rect(); t.getTextBounds(kanji, 0, kanji.length(), r);
        cv.drawText(kanji, size / 2f, size / 2f - r.exactCenterY(), t);
        return b;
    }

    /** Full-screen lock-screen wallpaper with the character, pinyin, traditional form, meaning and example word. */
    static Bitmap wallpaper(KanjiData.Kanji k, int w, int h) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(b);
        Paint bg = new Paint();
        bg.setShader(new LinearGradient(0, 0, 0, h, Color.rgb(28, 22, 34), Color.rgb(10, 8, 12), Shader.TileMode.CLAMP));
        cv.drawRect(0, 0, w, h, bg);
        Paint sun = new Paint(Paint.ANTI_ALIAS_FLAG); sun.setColor(Color.argb(60, 192, 57, 43));
        float cx = w / 2f, cy = h * 0.47f;
        cv.drawCircle(cx, cy, w * 0.36f, sun);

        Typeface serif = Typeface.create(Typeface.SERIF, Typeface.BOLD);
        Typeface sans = Typeface.create("sans-serif", Typeface.NORMAL);
        Typeface sansBold = Typeface.create("sans-serif", Typeface.BOLD);
        Paint big = paint(serif, w * 0.42f, Color.WHITE);
        Rect r = new Rect(); big.getTextBounds(k.c, 0, k.c.length(), r);
        cv.drawText(k.c, cx, cy - r.exactCenterY(), big);

        float y = cy + r.height() / 2f + w * 0.14f;
        y = line(cv, k.romaji(), sansBold, w * 0.065f, Color.rgb(255, 150, 135), cx, y, w);
        y = line(cv, k.kana(), sans, w * 0.05f, Color.rgb(220, 210, 205), cx, y, w);
        y = line(cv, k.meaning, sans, w * 0.05f, Color.WHITE, cx, y + w * 0.01f, w);
        String word = k.wordLine();
        if (!word.isEmpty()) line(cv, word, sans, w * 0.04f, Color.rgb(170, 160, 158), cx, y + w * 0.02f, w);
        return b;
    }

    private static float line(Canvas cv, String text, Typeface tf, float size, int color, float cx, float y, int w) {
        if (text == null || text.isEmpty()) return y;
        Paint p = paint(tf, size, color);
        float max = w * 0.88f;
        // shrink long lines to fit (down to 60%), then cut with … if still too long
        while (p.measureText(text) > max && p.getTextSize() > size * 0.6f) p.setTextSize(p.getTextSize() * 0.94f);
        String s = text;
        if (p.measureText(s) > max) {
            while (s.length() > 1 && p.measureText(s + "…") > max) s = s.substring(0, s.length() - 1);
            s = s + "…";
        }
        cv.drawText(s, cx, y, p);
        return y + size * 1.45f;
    }

    private Render() {}
}
