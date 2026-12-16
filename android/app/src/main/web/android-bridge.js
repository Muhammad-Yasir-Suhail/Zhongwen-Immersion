// Android app only (added to index.html by the APK build). Connects the web app to Android through
// window.ZhongwenNative: Chinese text-to-speech, speech recognition, AI requests without CORS limits,
// and saving files. Loaded as a classic script before the app's modules so the polyfills are in place first.
(function () {
  'use strict';
  const N = window.ZhongwenNative;
  if (!N) return;
  let seq = 0; const nid = () => 'n' + (++seq) + '_' + Date.now().toString(36);
  const nn = window.__nn = { tts: {}, sr: {}, http: {} };

  // ---------------- text-to-speech (Web Speech API → Android TextToSpeech) ----------------
  function SpeechSynthesisUtterance(text) {
    this.text = text == null ? '' : String(text); this.lang = 'zh-CN'; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null;
    this.onstart = this.onend = this.onerror = this.onboundary = this.onpause = this.onresume = this.onmark = null;
  }
  let voices = [];
  const synth = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null,
    getVoices() {
      try { voices = JSON.parse(N.ttsVoices()).map(v => ({ name: v.name, lang: v.lang, localService: !!v.local, default: false, voiceURI: v.name })); } catch { }
      return voices;
    },
    speak(u) {
      const id = nid(); nn.tts[id] = u; synth.speaking = true;
      N.ttsSpeak(id, String(u.text || ''), Number(u.rate) || 1, u.voice ? u.voice.name : '');
    },
    cancel() { nn.tts = {}; synth.speaking = false; N.ttsStop(); },
    pause() { }, resume() { },
    addEventListener(t, f) { if (t === 'voiceschanged') synth.onvoiceschanged = f; },
    removeEventListener() { },
  };
  nn.ttsEvent = (id, type, a, b) => {
    const u = nn.tts[id]; if (!u) return;
    const ev = { type, utterance: u, charIndex: a || 0, charLength: b || 0, name: 'word', elapsedTime: 0 };
    if (type === 'start') u.onstart && u.onstart(ev);
    else if (type === 'boundary') u.onboundary && u.onboundary(ev);
    else {
      delete nn.tts[id];
      if (!Object.keys(nn.tts).length) synth.speaking = false;
      if (type === 'end') u.onend && u.onend(ev);
      else { if (!N.ttsHasChinese()) nn.noVoice(); u.onerror && u.onerror(Object.assign(ev, { error: 'synthesis-failed' })); }
    }
  };
  nn.voicesChanged = () => { synth.getVoices(); synth.onvoiceschanged && synth.onvoiceschanged({ type: 'voiceschanged' }); };
  let warned = false;
  nn.noVoice = () => {
    if (warned) return; warned = true;
    if (confirm('No Chinese voice is installed on this phone, so audio is silent.\n\nOpen text-to-speech settings to install one (Speech Services by Google → Chinese (Mandarin))?')) N.openTtsSettings();
  };
  try { Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true, writable: true }); } catch { window.speechSynthesis = synth; }
  window.SpeechSynthesisUtterance = SpeechSynthesisUtterance;

  // ---------------- speech recognition (Web Speech API → Android SpeechRecognizer) ----------------
  function result(alts, isFinal) {
    const r = alts.map(([t, c]) => ({ transcript: t, confidence: c }));
    r.isFinal = isFinal; r.item = i => r[i]; return r;
  }
  function SR() {
    this.lang = 'zh-CN'; this.interimResults = false; this.continuous = false; this.maxAlternatives = 1;
    this.onresult = this.onerror = this.onend = this.onstart = this.onspeechstart = this.onspeechend = this.onaudiostart = this.onnomatch = null;
    this._id = null; this._finals = []; this._stopping = false; this._started = false;
  }
  SR.prototype._run = function () { nn.sr[this._id] = this; N.srStart(this._id, this.lang || 'zh-CN', true, this.maxAlternatives || 1); };
  SR.prototype.start = function () {
    if (this._id) throw new DOMException('Recognition has already started.', 'InvalidStateError');
    this._id = nid(); this._finals = []; this._stopping = false; this._started = false; this._run();
  };
  SR.prototype.stop = function () { if (!this._id) return; this._stopping = true; N.srStop(this._id); };
  SR.prototype.abort = function () { if (!this._id) return; this._stopping = true; N.srAbort(this._id); };
  SR.prototype.addEventListener = function (t, f) { this['on' + t] = f; };
  SR.prototype._emit = function (partial) {
    if (partial && !this.interimResults) return;
    const results = this._finals.slice();
    if (partial && partial.length) results.push(result(partial, false));
    results.item = i => results[i];
    this.onresult && this.onresult({ type: 'result', results, resultIndex: Math.max(0, results.length - 1) });
  };
  nn.srEvent = (id, type, data) => {
    const r = nn.sr[id]; if (!r) return;
    if (type === 'start') { if (!r._started) { r._started = true; r.onstart && r.onstart({ type: 'start' }); r.onaudiostart && r.onaudiostart({}); } }
    else if (type === 'speechstart') r.onspeechstart && r.onspeechstart({});
    else if (type === 'speechend') r.onspeechend && r.onspeechend({});
    else if (type === 'partial') r._emit(data);
    else if (type === 'final') { if (data && data.length) { r._finals.push(result(data, true)); r._emit(null); } }
    else if (type === 'error') {
      // In continuous mode Chrome keeps listening through silence; do the same instead of failing.
      if (r.continuous && !r._stopping && data === 'no-speech') { r._silent = true; return; }
      r._error = data;
      r.onerror && r.onerror({ type: 'error', error: data, message: data });
    } else if (type === 'end') {
      delete nn.sr[id];
      if (r.continuous && !r._stopping && !r._error) { r._run(); return; } // Android stops after each sentence; keep going
      r._id = null; r._error = null;
      r.onend && r.onend({ type: 'end' });
    }
  };
  if (N.canRecognize()) window.SpeechRecognition = window.webkitSpeechRecognition = SR;

  // ---------------- HTTP for AI features: native request, streamed back as a fetch Response ----------------
  const b64 = s => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  window.__nnFetch = (url, init = {}) => new Promise((resolve, reject) => {
    const id = nid(); let ctrl, done = false;
    const stream = new ReadableStream({ start(c) { ctrl = c; }, cancel() { done = true; N.httpAbort(id); } });
    nn.http[id] = {
      head(status, ct) { resolve(new Response(stream, { status, headers: { 'content-type': ct || 'application/json', 'x-ai-proxy': '1' } })); },
      chunk(data) { if (!done) ctrl.enqueue(b64(data)); },
      end() { delete nn.http[id]; if (!done) { done = true; ctrl.close(); } },
    };
    const signal = init.signal;
    if (signal) signal.addEventListener('abort', () => {
      N.httpAbort(id); delete nn.http[id];
      const err = new DOMException('The request was aborted.', 'AbortError');
      if (!done) { done = true; try { ctrl.error(err); } catch { } }
      reject(err);
    });
    const headers = {}; new Headers(init.headers || {}).forEach((v, k) => { headers[k] = v; });
    N.http(id, (init.method || 'GET').toUpperCase(), url, JSON.stringify(headers), init.body == null ? '' : String(init.body));
  });
  nn.httpHead = (id, s, ct) => nn.http[id] && nn.http[id].head(s, ct);
  nn.httpChunk = (id, d) => nn.http[id] && nn.http[id].chunk(d);
  nn.httpEnd = (id) => nn.http[id] && nn.http[id].end();

  // ---------------- saving files (backups, exports): <a download> → Android "Save as" ----------------
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download') && /^(blob|data):/.test(this.href)) {
      const name = this.getAttribute('download') || 'download';
      fetch(this.href).then(r => r.blob()).then(blob => new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); }))
        .then(d => N.saveFile(name, d.slice(5, d.indexOf(';')) || 'application/octet-stream', d.slice(d.indexOf(',') + 1)))
        .catch(e => alert('Could not save: ' + e.message));
      return;
    }
    return click.call(this);
  };

  // YouTube's own captions (Chinese + YouTube's English translation), read when its player loads them
  const utf8 = s => s ? new TextDecoder().decode(b64(s)) : '';
  nn.captions = (id, kind, type, data) => {
    const detail = { id, kind, type, text: utf8(data) };
    const st = (nn.capStore = nn.capStore || {}); (st[id] = st[id] || {})[type] = detail;
    window.dispatchEvent(new CustomEvent('yt-captions', { detail }));
  };

  // Save pending changes when the app goes to the background
  nn.flush = () => import('./store.js') /* relative to this script, which lives in js/ */.then(m => m.flush && m.flush()).catch(() => { });
  window.ZhongwenApp = { android: true, openWidgetSettings: () => N.openWidgetSettings() };
})();
