package com.zhongwen.immersion;

import android.app.WallpaperManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Point;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Optional: paints the current kanji onto the lock-screen wallpaper (works on every phone). */
final class LockWallpaper {
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();

    static void applyAsync(Context c, KanjiData.Kanji k) {
        if (k == null) return;
        Context app = c.getApplicationContext();
        worker.execute(() -> {
            try {
                int w, h;
                WindowManager wm = (WindowManager) app.getSystemService(Context.WINDOW_SERVICE);
                if (android.os.Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Rect b = wm.getMaximumWindowMetrics().getBounds();
                    w = b.width(); h = b.height();
                } else {
                    Point p = new Point(); wm.getDefaultDisplay().getRealSize(p); w = p.x; h = p.y;
                }
                if (w > h) { int t = w; w = h; h = t; }
                Bitmap bmp = Render.wallpaper(k, w, h);
                WallpaperManager.getInstance(app).setBitmap(bmp, null, true, WallpaperManager.FLAG_LOCK);
                bmp.recycle();
            } catch (Exception e) {
                android.util.Log.w("LockWallpaper", "Could not set lock-screen wallpaper", e);
            }
        });
    }

    private LockWallpaper() {}
}
