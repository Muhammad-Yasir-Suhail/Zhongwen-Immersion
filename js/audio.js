// Audio analysis: pitch (F0) tracking, loudness, mora segmentation and pitch-accent patterns.
let ctx = null;
const audioCtx = () => ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)());

export async function decode(blobOrDataUrl) {
  const buf = typeof blobOrDataUrl === 'string' ? await (await fetch(blobOrDataUrl)).arrayBuffer() : await blobOrDataUrl.arrayBuffer();
  const audio = await audioCtx().decodeAudioData(buf);
  const ch = audio.getChannelData(0);
  // downsample to ~16 kHz (plenty for voice pitch, ~9x faster analysis)
  const k = Math.max(1, Math.floor(audio.sampleRate / 16000));
  const out = new Float32Array(Math.floor(ch.length / k));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += ch[i * k + j]; out[i] = s / k; }
  return { samples: out, rate: audio.sampleRate / k, duration: audio.duration };
}

// YIN-style pitch tracker. Returns frames [{ t, f0 (Hz or null), rms }]
export function pitchTrack({ samples, rate }, { hop = 0.01, win = 0.04, fmin = 70, fmax = 500 } = {}) {
  const W = Math.round(win * rate), H = Math.round(hop * rate);
  const tauMin = Math.floor(rate / fmax), tauMax = Math.min(Math.ceil(rate / fmin), W - 1);
  const frames = []; const d = new Float32Array(tauMax + 1);
  let peak = 0; for (let i = 0; i < samples.length; i += 64) peak = Math.max(peak, Math.abs(samples[i]));
  for (let start = 0; start + W < samples.length; start += H) {
    let rms = 0; for (let i = 0; i < W; i++) rms += samples[start + i] ** 2; rms = Math.sqrt(rms / W);
    let f0 = null;
    if (rms > peak * 0.06) {
      for (let tau = 1; tau <= tauMax; tau++) { let s = 0; for (let i = 0; i < W - tau; i++) { const x = samples[start + i] - samples[start + i + tau]; s += x * x; } d[tau] = s; }
      let run = 0; let best = -1;
      for (let tau = 1; tau <= tauMax; tau++) { run += d[tau]; const cm = d[tau] * tau / (run || 1); d[tau] = cm; }
      for (let tau = tauMin; tau <= tauMax; tau++) if (d[tau] < 0.15) { while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++; best = tau; break; }
      if (best > 0) f0 = rate / best;
    }
    frames.push({ t: start / rate, f0, rms });
  }
  // remove octave jumps with a median filter
  const f = frames.map(x => x.f0);
  for (let i = 2; i < f.length - 2; i++) { const w = f.slice(i - 2, i + 3).filter(Boolean).sort((a, b) => a - b); if (frames[i].f0 && w.length >= 3) frames[i].f0 = w[w.length >> 1]; }
  return frames;
}
export const semitones = (f, ref) => 12 * Math.log2(f / ref);

// Voiced span (trims leading/trailing silence)
export function speechSpan(frames) {
  const peak = Math.max(...frames.map(f => f.rms)); const on = frames.map(f => f.rms > peak * 0.12);
  const a = on.indexOf(true), b = on.lastIndexOf(true);
  return a < 0 ? null : { a, b, start: frames[a].t, end: frames[b].t };
}

// ---------- morae and pitch accent ----------
const SMALL = 'ゃゅょぁぃぅぇぉャュョァィゥェォ';
export function morae(kana) {
  const out = [];
  for (const ch of kana) { if (SMALL.includes(ch) && out.length) out[out.length - 1] += ch; else out.push(ch); }
  return out;
}
// Pattern of H/L per mora (+ the following particle) for accent number n
export function accentPattern(mCount, n) {
  const p = [];
  for (let i = 1; i <= mCount; i++) {
    if (n === 0) p.push(i === 1 ? 'L' : 'H');
    else if (n === 1) p.push(i === 1 ? 'H' : 'L');
    else p.push(i === 1 ? 'L' : i <= n ? 'H' : 'L');
  }
  if (mCount === 1 && n === 0) p[0] = 'L';
  const particle = n === 0 ? 'H' : 'L';
  return { pattern: p, particle, name: n === 0 ? 'heiban (flat)' : n === 1 ? 'atamadaka (head-high)' : n === mCount ? 'odaka (tail-high, drops on the particle)' : 'nakadaka (middle-high)' };
}

// Split the voiced span into equal time slices, one per mora, and take the median pitch of each.
// (Japanese morae are roughly equal in length, so this is a reasonable approximation.)
export function moraPitches(frames, n) {
  const span = speechSpan(frames); if (!span) return null;
  const voiced = frames.slice(span.a, span.b + 1);
  const all = voiced.map(f => f.f0).filter(Boolean).sort((a, b) => a - b);
  if (all.length < 5) return null;
  const ref = all[all.length >> 1];
  const per = [];
  for (let i = 0; i < n; i++) {
    const s = voiced.slice(Math.floor(i * voiced.length / n), Math.floor((i + 1) * voiced.length / n)).map(f => f.f0).filter(Boolean).sort((a, b) => a - b);
    per.push(s.length ? semitones(s[s.length >> 1], ref) : null);
  }
  return { per, ref, span, durationMs: (span.end - span.start) * 1000 };
}

// Compare measured pitch steps with the expected H/L pattern. Returns per-mora verdicts and a 0–100 score.
export function comparePattern(per, pattern) {
  const verdict = pattern.map(() => 'ok'); let checks = 0, good = 0;
  for (let i = 1; i < pattern.length; i++) {
    const exp = pattern[i] === pattern[i - 1] ? 0 : pattern[i] === 'H' ? 1 : -1;
    if (per[i] == null || per[i - 1] == null) continue;
    const diff = per[i] - per[i - 1]; const got = diff > 1 ? 1 : diff < -1 ? -1 : 0;
    checks++;
    if (got === exp || (exp === 0 && Math.abs(diff) < 1.8)) good++; else verdict[i] = exp === 1 ? 'should-rise' : exp === -1 ? 'should-fall' : 'should-stay';
  }
  return { verdict, score: checks ? Math.round(100 * good / checks) : 0 };
}

// Short silences inside speech (e.g. for small っ) — returns gap durations in ms with their position (0..1)
export function innerPauses(frames) {
  const span = speechSpan(frames); if (!span) return [];
  const peak = Math.max(...frames.map(f => f.rms)); const out = []; let s = -1;
  for (let i = span.a; i <= span.b; i++) {
    const quiet = frames[i].rms < peak * 0.08;
    if (quiet && s < 0) s = i; else if (!quiet && s >= 0) { const ms = (frames[i].t - frames[s].t) * 1000; if (ms >= 40) out.push({ ms, at: (frames[s].t - span.start) / (span.end - span.start) }); s = -1; }
  }
  return out;
}
