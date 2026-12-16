package com.zhongwen.immersion;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.Voice;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Runs the Zhongwen Immersion web app (bundled in assets/www) in a WebView, served from
 * https://appassets.androidplatform.net so ES modules, fetch and IndexedDB work normally.
 * The "ZhongwenNative" bridge supplies what Android's WebView lacks: Chinese text-to-speech,
 * speech recognition, saving backups, and AI requests to any server (no CORS limits).
 */
public class MainActivity extends Activity {
    static final String EXTRA_ROUTE = "route";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String BASE = "https://" + HOST + "/";
    private static final int REQ_FILE = 11, REQ_MIC = 13, REQ_MIC_WEB = 14, REQ_SAVE_BASE = 1000;

    private WebView web;
    private FrameLayout frame;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newCachedThreadPool();
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingWebPermission;
    private Runnable afterMicPermission;
    private final Map<Integer, byte[]> pendingSaves = new HashMap<>();
    private int saveSeq;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private boolean pageLoaded;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        // No sign-in: YouTube plays in privacy mode, and any YouTube / Google sign-in left in the app is cleared
        android.webkit.CookieManager.getInstance().removeAllCookies(null);
        frame = new FrameLayout(this);
        web = new WebView(this);
        frame.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(frame);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setUserAgentString(s.getUserAgentString() + " ZhongwenAndroid/1.0");
        WebView.setWebContentsDebuggingEnabled(true);

        web.addJavascriptInterface(new Bridge(), "ZhongwenNative");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());

        Tts.get(this).setOnReady(() -> js("window.__nn&&__nn.voicesChanged()"));
        KanjiState.ensureService(this); // restart the lock-screen card if it was stopped

        String route = getIntent().getStringExtra(EXTRA_ROUTE);
        if (saved == null || web.restoreState(saved) == null || web.getUrl() == null) web.loadUrl(BASE + "index.html" + (route != null ? "#/" + route : ""));
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String route = intent.getStringExtra(EXTRA_ROUTE);
        if (route != null) {
            if (pageLoaded) js("location.hash=" + JSONObject.quote("#/" + route));
            else web.loadUrl(BASE + "index.html#/" + route);
        }
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (customView != null) { hideCustomView(); return; }
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onPause() { super.onPause(); js("window.__nn&&__nn.flush&&__nn.flush()"); }

    @Override protected void onDestroy() {
        destroyed = true;
        Tts.get(this).setOnReady(null);
        Tts.get(this).stop();
        for (Recognition r : recognitions.values()) r.destroy();
        for (HttpURLConnection c : requests.values()) c.disconnect();
        web.destroy();
        super.onDestroy();
    }

    private volatile boolean destroyed;
    void js(String code) { main.post(() -> { if (!destroyed) web.evaluateJavascript(code, null); }); }

    // ------------------------------------------------------------------ YouTube captions
    // When YouTube's embedded player loads its Chinese captions, read the same caption file (and YouTube's
    // English translation of it) and hand both to the page, which shows them as tappable subtitles.
    /** Loads the caption file for YouTube's player (same request, same answer) and passes a copy to the page. */
    private WebResourceResponse shareCaptions(Uri u, Map<String, String> reqHeaders) {
        String vid = u.getQueryParameter("v"), lang = u.getQueryParameter("lang"), tlang = u.getQueryParameter("tlang");
        String type = lang == null ? null : tlang != null ? (tlang.startsWith("en") ? "en" : tlang.startsWith("zh") ? "ja" : null) : (lang.startsWith("zh") || lang.startsWith("cmn")) ? "ja" : lang.startsWith("en") ? "en" : null;
        if (vid == null || type == null) return null;
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(u.toString()).openConnection();
            con.setConnectTimeout(15000); con.setReadTimeout(20000);
            if (reqHeaders != null) for (Map.Entry<String, String> h : reqHeaders.entrySet()) con.setRequestProperty(h.getKey(), h.getValue());
            // no cookies: the app never uses anyone's YouTube / Google account
            int status = con.getResponseCode();
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            InputStream in = status >= 400 ? con.getErrorStream() : con.getInputStream();
            if (in != null) try (InputStream s2 = in) { byte[] buf = new byte[8192]; for (int n; (n = s2.read(buf)) > 0; ) out.write(buf, 0, n); }
            byte[] body = out.toByteArray();
            String text = new String(body, StandardCharsets.UTF_8);
            if (status == 200 && (text.contains("\"events\"") || text.contains("<p "))) {
                String kind = tlang != null && "ja".equals(type) ? "translated" : u.getQueryParameter("kind") == null ? "" : u.getQueryParameter("kind");
                js("window.__nn&&__nn.captions&&__nn.captions(" + JSONObject.quote(vid) + "," + JSONObject.quote(kind) + "," + JSONObject.quote(type)
                    + ",'" + Base64.encodeToString(body, Base64.NO_WRAP) + "')");
            }
            Map<String, String> headers = new HashMap<>();
            String origin = reqHeaders == null ? null : reqHeaders.get("Origin");
            if (origin != null) { headers.put("Access-Control-Allow-Origin", origin); headers.put("Access-Control-Allow-Credentials", "true"); }
            String ct = con.getContentType() == null ? "application/json" : con.getContentType().split(";")[0];
            return new WebResourceResponse(ct, "utf-8", status, status == 200 ? "OK" : "Error", headers, new ByteArrayInputStream(body));
        } catch (Exception e) {
            return null; // let the player load it itself
        } finally { if (con != null) con.disconnect(); }
    }
    // ------------------------------------------------------------------ assets
    private class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if ("/api/timedtext".equals(u.getPath()) && u.getHost() != null && (u.getHost().endsWith("youtube.com") || u.getHost().endsWith("youtube-nocookie.com")) && "GET".equals(req.getMethod())) return shareCaptions(u, req.getRequestHeaders());
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            headers.put("Access-Control-Allow-Origin", "*");
            try {
                String asset = "www" + Uri.decode(path);
                if (asset.endsWith(".gz")) asset += "x"; // stored as .gzx (see app/build.gradle)
                InputStream in = getAssets().open(asset);
                String mime = mime(path);
                return new WebResourceResponse(mime, mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript") ? "utf-8" : null, 200, "OK", headers, in);
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri u = req.getUrl();
            if (HOST.equals(u.getHost())) return false;
            // Links to other websites (API key pages, YouTube, …) open in the browser.
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException ignored) { }
            return true;
        }

        @Override public void onPageFinished(WebView view, String url) { pageLoaded = true; }
    }

    private static String mime(String p) {
        String l = p.toLowerCase();
        if (l.endsWith(".html")) return "text/html";
        if (l.endsWith(".js") || l.endsWith(".mjs")) return "text/javascript";
        if (l.endsWith(".css")) return "text/css";
        if (l.endsWith(".json") || l.endsWith(".webmanifest")) return "application/json";
        if (l.endsWith(".svg")) return "image/svg+xml";
        if (l.endsWith(".png")) return "image/png";
        if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
        if (l.endsWith(".ico")) return "image/x-icon";
        if (l.endsWith(".wasm")) return "application/wasm";
        if (l.endsWith(".txt")) return "text/plain";
        if (l.endsWith(".bcmap")) return "application/octet-stream";
        return "application/octet-stream";
    }

    // ------------------------------------------------------------------ chrome: mic, files, fullscreen
    private class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest request) {
            main.post(() -> {
                boolean wantsMic = false;
                for (String r : request.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) wantsMic = true;
                if (!wantsMic) { request.deny(); return; }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    pendingWebPermission = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC_WEB);
                }
            });
        }

        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = cb;
            String type = "*/*";
            String[] accept = params.getAcceptTypes();
            if (accept != null && accept.length > 0 && accept[0] != null) {
                String a = String.join(",", accept);
                if (a.matches("(image/[^,]*,?)+")) type = "image/*";
                else if (a.matches("((video|audio)/[^,]*,?)+")) type = a.contains("audio") && !a.contains("video") ? "audio/*" : "video/*";
            }
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type);
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try { startActivityForResult(Intent.createChooser(i, "Choose a file"), REQ_FILE); }
            catch (ActivityNotFoundException e) { fileCallback = null; return false; }
            return true;
        }

        @Override public void onShowCustomView(View view, CustomViewCallback callback) {
            customView = view; customViewCallback = callback;
            frame.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            web.setVisibility(View.GONE);
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        }

        @Override public void onHideCustomView() { hideCustomView(); }

        @Override public boolean onConsoleMessage(ConsoleMessage m) {
            android.util.Log.d("WebApp", m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
            return true;
        }
    }

    private void hideCustomView() {
        if (customView == null) return;
        frame.removeView(customView);
        customView = null;
        web.setVisibility(View.VISIBLE);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (customViewCallback != null) customViewCallback.onCustomViewHidden();
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_FILE && fileCallback != null) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    out = new Uri[data.getClipData().getItemCount()];
                    for (int i = 0; i < out.length; i++) out[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) out = new Uri[]{data.getData()};
            }
            fileCallback.onReceiveValue(out);
            fileCallback = null;
        } else if (req >= REQ_SAVE_BASE && req < REQ_SAVE_BASE + 1000) {
            byte[] bytes = pendingSaves.remove(req);
            if (res != RESULT_OK || data == null || data.getData() == null || bytes == null) return;
            Uri uri = data.getData();
            io.execute(() -> {
                try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                    os.write(bytes);
                    Toasts.show(this, "Saved");
                } catch (Exception e) { Toasts.show(this, "Could not save: " + e.getMessage()); }
            });
        }
    }

    @Override public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        if (req == REQ_MIC_WEB && pendingWebPermission != null) {
            if (ok) pendingWebPermission.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else pendingWebPermission.deny();
            pendingWebPermission = null;
        } else if (req == REQ_MIC && afterMicPermission != null) {
            Runnable r = afterMicPermission; afterMicPermission = null;
            if (ok) r.run();
            else micDenied.run();
        }
    }
    private Runnable micDenied = () -> { };

    // ------------------------------------------------------------------ speech recognition
    private final Map<String, Recognition> recognitions = new ConcurrentHashMap<>();

    /** One SpeechRecognizer session reporting back to the Web Speech polyfill in android-bridge.js. */
    private class Recognition implements RecognitionListener {
        final String id; SpeechRecognizer sr; boolean ended;
        Recognition(String id) { this.id = id; }

        void start(String lang, boolean interim, int maxAlt) {
            sr = SpeechRecognizer.createSpeechRecognizer(MainActivity.this);
            sr.setRecognitionListener(this);
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, interim)
                    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, Math.max(1, maxAlt))
                    .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName())
                    .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
            sr.startListening(i);
        }
        void stop() { if (sr != null) sr.stopListening(); }
        void abort() { if (sr != null) sr.cancel(); end(); }
        void destroy() { if (sr != null) { try { sr.destroy(); } catch (Exception ignored) { } sr = null; } }
        void send(String type, String payload) { js("window.__nn&&__nn.srEvent(" + JSONObject.quote(id) + "," + JSONObject.quote(type) + "," + payload + ")"); }
        void end() { if (ended) return; ended = true; send("end", "null"); recognitions.remove(id); main.post(this::destroy); }

        private String alts(Bundle b) {
            ArrayList<String> texts = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            float[] conf = b.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES);
            JSONArray a = new JSONArray();
            if (texts != null) for (int i = 0; i < texts.size(); i++) {
                JSONArray x = new JSONArray();
                x.put(texts.get(i));
                try { x.put(conf != null && i < conf.length ? (double) conf[i] : 0.8); } catch (Exception ignored) { }
                a.put(x);
            }
            return a.toString();
        }
        @Override public void onReadyForSpeech(Bundle p) { send("start", "null"); }
        @Override public void onBeginningOfSpeech() { send("speechstart", "null"); }
        @Override public void onRmsChanged(float rms) { }
        @Override public void onBufferReceived(byte[] buffer) { }
        @Override public void onEndOfSpeech() { send("speechend", "null"); }
        @Override public void onError(int error) {
            String e;
            switch (error) {
                case SpeechRecognizer.ERROR_NO_MATCH: case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: e = "no-speech"; break;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: e = "not-allowed"; break;
                case SpeechRecognizer.ERROR_AUDIO: e = "audio-capture"; break;
                case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: case SpeechRecognizer.ERROR_SERVER: e = "network"; break;
                case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED: case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE: e = "language-not-supported"; break;
                default: e = "aborted";
            }
            send("error", JSONObject.quote(e));
            end();
        }
        @Override public void onResults(Bundle b) { send("final", alts(b)); end(); }
        @Override public void onPartialResults(Bundle b) { send("partial", alts(b)); }
        @Override public void onEvent(int type, Bundle params) { }
    }

    // ------------------------------------------------------------------ the JavaScript bridge
    private final Map<String, HttpURLConnection> requests = new ConcurrentHashMap<>();

    private class Bridge {
        @JavascriptInterface public boolean isReady() { return true; }

        // ---- text-to-speech ----
        @JavascriptInterface public String ttsVoices() {
            JSONArray a = new JSONArray();
            Tts t = Tts.get(MainActivity.this);
            for (Voice v : t.chineseVoices()) {
                try { a.put(new JSONObject().put("name", v.getName()).put("lang", v.getLocale().toLanguageTag()).put("local", !v.isNetworkConnectionRequired())); }
                catch (Exception ignored) { }
            }
            if (a.length() == 0 && t.hasChinese()) {
                try { a.put(new JSONObject().put("name", "Chinese (Android)").put("lang", "zh-CN").put("local", true)); } catch (Exception ignored) { }
            }
            return a.toString();
        }

        @JavascriptInterface public boolean ttsHasChinese() { return Tts.get(MainActivity.this).hasChinese(); }

        @JavascriptInterface public void ttsSpeak(String id, String text, float rate, String voice) {
            Tts.get(MainActivity.this).speak(id, text, rate, "Chinese (Android)".equals(voice) ? null : voice, new Tts.Listener() {
                @Override public void onStart() { ev("start", 0, 0); }
                @Override public void onRange(int start, int end) { ev("boundary", start, end - start); }
                @Override public void onDone(boolean ok) { ev(ok ? "end" : "error", 0, 0); }
                void ev(String type, int a, int b) { js("window.__nn&&__nn.ttsEvent(" + JSONObject.quote(id) + ",'" + type + "'," + a + "," + b + ")"); }
            });
        }

        @JavascriptInterface public void ttsStop() { Tts.get(MainActivity.this).stop(); }

        @JavascriptInterface public void openTtsSettings() {
            main.post(() -> { try { startActivity(new Intent("com.android.settings.TTS_SETTINGS")); } catch (Exception e) { startActivity(new Intent(android.provider.Settings.ACTION_SETTINGS)); } });
        }

        // ---- speech recognition ----
        @JavascriptInterface public boolean canRecognize() { return SpeechRecognizer.isRecognitionAvailable(MainActivity.this); }

        @JavascriptInterface public void srStart(String id, String lang, boolean interim, int maxAlt) {
            main.post(() -> {
                Recognition r = new Recognition(id);
                recognitions.put(id, r);
                Runnable go = () -> r.start(lang == null || lang.isEmpty() ? "zh-CN" : lang, interim, maxAlt);
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) go.run();
                else {
                    afterMicPermission = go;
                    micDenied = () -> { r.send("error", "'not-allowed'"); r.end(); };
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                }
            });
        }
        @JavascriptInterface public void srStop(String id) { main.post(() -> { Recognition r = recognitions.get(id); if (r != null) r.stop(); }); }
        @JavascriptInterface public void srAbort(String id) { main.post(() -> { Recognition r = recognitions.get(id); if (r != null) r.abort(); }); }

        // ---- HTTP for the AI features (streams the response back in chunks) ----
        @JavascriptInterface public void http(String id, String method, String url, String headersJson, String body) {
            io.execute(() -> {
                String qid = JSONObject.quote(id);
                HttpURLConnection con = null;
                try {
                    con = (HttpURLConnection) new URL(url).openConnection();
                    requests.put(id, con);
                    con.setRequestMethod(method);
                    con.setConnectTimeout(20000);
                    con.setReadTimeout(300000);
                    JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                    for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); con.setRequestProperty(k, h.getString(k)); }
                    if (body != null && !body.isEmpty() && !"GET".equals(method)) {
                        con.setDoOutput(true);
                        byte[] b = body.getBytes(StandardCharsets.UTF_8);
                        con.setFixedLengthStreamingMode(b.length);
                        try (OutputStream os = con.getOutputStream()) { os.write(b); }
                    }
                    int status = con.getResponseCode();
                    String ct = con.getContentType();
                    js("window.__nn&&__nn.httpHead(" + qid + "," + status + "," + JSONObject.quote(ct == null ? "application/json" : ct) + ")");
                    InputStream in = status >= 400 ? con.getErrorStream() : con.getInputStream();
                    if (in != null) try (InputStream s = in) {
                        byte[] buf = new byte[8192];
                        for (int n; (n = s.read(buf)) > 0; ) {
                            js("window.__nn&&__nn.httpChunk(" + qid + ",'" + Base64.encodeToString(buf, 0, n, Base64.NO_WRAP) + "')");
                        }
                    }
                    js("window.__nn&&__nn.httpEnd(" + qid + ")");
                } catch (Exception e) {
                    if (!requests.containsKey(id)) return; // aborted by the page
                    String host = "";
                    try { host = new URL(url).getHost(); } catch (Exception ignored) { }
                    String msg = "{\"error\":{\"message\":" + JSONObject.quote(host + ": " + e.getClass().getSimpleName() + (e.getMessage() != null ? " " + e.getMessage() : "")) + "}}";
                    js("window.__nn&&__nn.httpHead(" + qid + ",502,'application/json')");
                    js("window.__nn&&__nn.httpChunk(" + qid + ",'" + Base64.encodeToString(msg.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP) + "')");
                    js("window.__nn&&__nn.httpEnd(" + qid + ")");
                } finally {
                    requests.remove(id);
                    if (con != null) con.disconnect();
                }
            });
        }
        @JavascriptInterface public void httpAbort(String id) {
            HttpURLConnection c = requests.remove(id);
            if (c != null) io.execute(c::disconnect);
        }

        // ---- files ----
        @JavascriptInterface public void saveFile(String name, String mime, String base64) {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            main.post(() -> {
                int code = REQ_SAVE_BASE + (saveSeq++ % 1000); // one code per save, so overlapping saves never mix up files
                pendingSaves.put(code, bytes);
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime)
                        .putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(i, code); } catch (ActivityNotFoundException e) { Toasts.show(MainActivity.this, "No app available to save files"); }
            });
        }

        // ---- kanji widget ----
        @JavascriptInterface public void openWidgetSettings() { main.post(() -> startActivity(new Intent(MainActivity.this, WidgetConfigActivity.class))); }

        @JavascriptInterface public String appVersion() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
        }
    }

    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); }
}
