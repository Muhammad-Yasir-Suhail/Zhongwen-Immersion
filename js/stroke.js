// Stroke-order data (Make Me a Hanzi / Hanzi Writer, converted), animation and a handwriting quiz with per-stroke checking.
import { fetchJSON } from './util.js';

export async function loadStrokes(ch) {
  const shard = await fetchJSON(`data/strokes/${ch.codePointAt(0) % 64}.json`);
  return shard[ch] || null;
}
const NS = 'http://www.w3.org/2000/svg';

export async function strokeSteps(el, text) {
  const chars = [...text].slice(0, 4);
  let out = '';
  for (const ch of chars) {
    const paths = await loadStrokes(ch); if (!paths) continue;
    out += `<div class="stroke-steps">` + paths.map((_, i) => `<svg viewBox="0 0 109 109">${paths.map((d, j) => `<path d="${d}" class="${j < i ? 'on' : j === i ? 'cur' : ''}"/>`).join('')}</svg>`).join('') + `</div>`;
  }
  el.innerHTML = out || '';
}

export async function animateStrokes(el, ch, { speed = 1, loop = false } = {}) {
  const paths = await loadStrokes(ch);
  if (!paths) { el.innerHTML = `<div class="muted small">No stroke data for ${ch}</div>`; return; }
  el.innerHTML = `<div class="stroke-box"><svg class="stroke-svg guide" viewBox="0 0 109 109"><line x1="54.5" y1="0" x2="54.5" y2="109" stroke="var(--line)" stroke-dasharray="2 2" stroke-width=".5"/><line y1="54.5" x1="0" y2="54.5" x2="109" stroke="var(--line)" stroke-dasharray="2 2" stroke-width=".5"/>${paths.map(d => `<path class="ghost" d="${d}"/>`).join('')}${paths.map(d => `<path class="anim" d="${d}"/>`).join('')}</svg></div>`;
  const anims = [...el.querySelectorAll('path.anim')];
  const run = async () => {
    for (const p of anims) { const L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = L; p.style.transition = 'none'; }
    for (const p of anims) {
      if (!el.isConnected) return;
      const L = p.getTotalLength(); p.getBoundingClientRect();
      p.style.transition = `stroke-dashoffset ${Math.max(.25, L / 90) / speed}s linear`; p.style.strokeDashoffset = 0;
      await new Promise(r => setTimeout(r, Math.max(250, L / 90 * 1000) / speed + 120));
    }
    if (loop && el.isConnected) { await new Promise(r => setTimeout(r, 1200)); run(); }
  };
  run();
  return { replay: run };
}

function samplePath(d, n = 24) {
  const svg = document.createElementNS(NS, 'svg'); const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d); svg.append(p); svg.style.position = 'absolute'; svg.style.visibility = 'hidden'; document.body.append(svg);
  const L = p.getTotalLength(); const pts = [];
  for (let i = 0; i < n; i++) { const q = p.getPointAtLength(L * i / (n - 1)); pts.push([q.x, q.y]); }
  svg.remove(); return { pts, L };
}
function resample(points, n = 24) {
  if (points.length < 2) return Array(n).fill(points[0] || [0, 0]);
  const seg = []; let total = 0;
  for (let i = 1; i < points.length; i++) { const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); seg.push(d); total += d; }
  const out = [points[0]]; let acc = 0, idx = 0;
  for (let k = 1; k < n - 1; k++) {
    const target = total * k / (n - 1);
    while (idx < seg.length && acc + seg[idx] < target) acc += seg[idx++];
    const t = seg[idx] ? (target - acc) / seg[idx] : 0;
    const a = points[idx], b = points[idx + 1] || a; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  out.push(points.at(-1)); return out;
}
const avgDist = (a, b) => a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1]), 0) / a.length;

// Handwriting quiz: draw each stroke in order. Calls onDone({ mistakes, total }).
export async function drawQuiz(el, text, { onDone, onStroke } = {}) {
  const chars = [...text].filter(c => c.trim());
  const datas = []; for (const ch of chars) datas.push(await loadStrokes(ch));
  if (datas.some(d => !d)) { el.innerHTML = `<div class="muted small">No stroke data — write it on paper, then reveal.</div>`; onDone?.({ mistakes: 0, total: 0, skipped: true }); return; }
  let ci = 0, si = 0, mistakes = 0, strokeMiss = 0, total = datas.reduce((a, d) => a + d.length, 0);
  el.innerHTML = `<div class="stroke-box"><svg class="stroke-svg guide" viewBox="0 0 109 109"><line x1="54.5" y1="0" x2="54.5" y2="109" stroke="var(--line)" stroke-dasharray="2 2" stroke-width=".5"/><line y1="54.5" x1="0" y2="54.5" x2="109" stroke="var(--line)" stroke-dasharray="2 2" stroke-width=".5"/><g class="drawn"></g></svg><canvas></canvas></div>
    <div class="row" style="justify-content:center;margin-top:8px"><span class="small muted dq-status"></span><button class="btn sm dq-hint" type="button">Hint</button><button class="btn sm dq-skip" type="button">Show all</button></div>`;
  const box = el.querySelector('.stroke-box'), cv = el.querySelector('canvas'), g = el.querySelector('.drawn'), status = el.querySelector('.dq-status');
  const ctx = cv.getContext('2d');
  const fit = () => { const r = cv.getBoundingClientRect(); cv.width = r.width * devicePixelRatio; cv.height = r.height * devicePixelRatio; };
  fit();
  const upd = () => { status.textContent = chars.length > 1 ? `${chars[ci]} · stroke ${si + 1}/${datas[ci].length}` : `Stroke ${si + 1} of ${datas[ci].length}`; };
  const showChar = () => { g.innerHTML = ''; upd(); };
  const addPath = (d, cls) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); if (cls) p.setAttribute('class', cls); g.append(p); return p; };
  let hintEl = null;
  const showHint = () => { hintEl?.remove(); hintEl = addPath(datas[ci][si], 'hint'); };
  const finish = () => { status.textContent = mistakes ? `Done · ${mistakes} mistake${mistakes > 1 ? 's' : ''}` : 'Perfect!'; el.querySelector('.dq-hint').remove(); el.querySelector('.dq-skip').remove(); onDone?.({ mistakes, total }); };
  const advance = () => {
    hintEl?.remove(); hintEl = null; addPath(datas[ci][si], 'done'); si++; strokeMiss = 0;
    if (si >= datas[ci].length) { ci++; si = 0; if (ci >= chars.length) return finish(); setTimeout(showChar, 450); }
    else upd();
    onStroke?.();
  };
  showChar();
  let pts = null;
  const toUnit = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 109, (e.clientY - r.top) / r.height * 109]; };
  cv.onpointerdown = e => { if (ci >= chars.length) return; cv.setPointerCapture(e.pointerId); pts = [toUnit(e)]; };
  cv.onpointermove = e => {
    if (!pts) return; const p = toUnit(e); const q = pts.at(-1); pts.push(p);
    const s = cv.width / 109; ctx.lineWidth = 3.2 * s; ctx.lineCap = 'round'; ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--accent');
    ctx.beginPath(); ctx.moveTo(q[0] * s, q[1] * s); ctx.lineTo(p[0] * s, p[1] * s); ctx.stroke();
  };
  cv.onpointerup = () => {
    if (!pts) return; const user = pts; pts = null; ctx.clearRect(0, 0, cv.width, cv.height);
    if (user.length < 2) return;
    const exp = samplePath(datas[ci][si]).pts; const u = resample(user, exp.length);
    const d = avgDist(u, exp), dRev = avgDist([...u].reverse(), exp);
    const ok = d < 17 && Math.hypot(u[0][0] - exp[0][0], u[0][1] - exp[0][1]) < 26;
    if (ok) advance();
    else {
      mistakes++; strokeMiss++;
      const bad = document.createElementNS(NS, 'polyline'); bad.setAttribute('points', user.map(p => p.join(',')).join(' ')); bad.setAttribute('class', 'bad'); bad.setAttribute('style', 'fill:none;stroke:var(--red);stroke-width:3;stroke-linecap:round;opacity:.7');
      g.append(bad); setTimeout(() => bad.remove(), 500);
      status.textContent = dRev < 17 ? 'Wrong direction — try again' : 'Not quite — try again';
      if (strokeMiss >= 2) showHint();
    }
  };
  el.querySelector('.dq-hint').onclick = () => { mistakes++; showHint(); };
  el.querySelector('.dq-skip').onclick = () => { mistakes += total; while (ci < chars.length) advance(); };
  window.addEventListener('resize', fit, { once: true });
}
