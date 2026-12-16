package com.zhongwen.immersion;

import android.content.Context;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Mandarin Chinese text-to-speech shared by the app (Web Speech polyfill) and the widget's voice button. */
final class Tts implements TextToSpeech.OnInitListener {
    interface Listener {
        default void onStart() {}
        default void onRange(int start, int end) {}
        void onDone(boolean ok);
    }

    private static Tts instance;
    static synchronized Tts get(Context c) {
        if (instance == null) instance = new Tts(c.getApplicationContext());
        return instance;
    }

    private final TextToSpeech tts;
    private volatile boolean ready, chinese;
    private final List<Runnable> pending = new ArrayList<>();
    private final Map<String, Listener> listeners = new ConcurrentHashMap<>();
    private volatile Runnable onReady;

    private Tts(Context c) {
        tts = new TextToSpeech(c, this);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { Listener l = listeners.get(id); if (l != null) l.onStart(); }
            @Override public void onDone(String id) { Listener l = listeners.remove(id); if (l != null) l.onDone(true); }
            @Override public void onError(String id) { Listener l = listeners.remove(id); if (l != null) l.onDone(false); }
            @Override public void onStop(String id, boolean interrupted) { listeners.remove(id); }
            @Override public void onRangeStart(String id, int start, int end, int frame) {
                Listener l = listeners.get(id); if (l != null) l.onRange(start, end);
            }
        });
    }

    @Override public void onInit(int status) {
        List<Runnable> run;
        synchronized (this) {
            if (status == TextToSpeech.SUCCESS) {
                int r = tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
                chinese = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
            }
            ready = true;
            run = new ArrayList<>(pending);
            pending.clear();
        }
        for (Runnable r : run) r.run();
        Runnable r = onReady;
        if (r != null) r.run();
    }

    /** Runs when the engine has started (immediately if it already has). */
    synchronized void whenReady(Runnable r) { if (ready) r.run(); else pending.add(r); }
    /** Also runs at once if the engine is already up (a new screen then refreshes its voice list). */
    void setOnReady(Runnable r) { onReady = r; if (r != null && ready) r.run(); }
    boolean hasChinese() { return ready && chinese; }
    boolean isReady() { return ready; }

    List<Voice> chineseVoices() {
        List<Voice> out = new ArrayList<>();
        if (!ready) return out;
        try {
            for (Voice v : tts.getVoices()) {
                if (v.getLocale() != null && "zh".equals(v.getLocale().getLanguage()) && !"TW".equals(v.getLocale().getCountry()) && !"HK".equals(v.getLocale().getCountry()) && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) out.add(v);
            }
        } catch (Exception ignored) { }
        return out;
    }

    void speak(String id, String text, float rate, String voiceName, Listener l) {
        whenReady(() -> {
            if (!chinese) { if (l != null) l.onDone(false); return; }
            boolean set = false;
            if (voiceName != null && !voiceName.isEmpty()) for (Voice v : chineseVoices()) if (v.getName().equals(voiceName)) { tts.setVoice(v); set = true; break; }
            if (!set) tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
            tts.setSpeechRate(rate > 0 ? rate : 1f);
            if (l != null) listeners.put(id, l);
            Bundle params = new Bundle();
            if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id) != TextToSpeech.SUCCESS) {
                listeners.remove(id);
                if (l != null) l.onDone(false);
            }
        });
    }

    void stop() { if (ready) tts.stop(); listeners.clear(); }
}
