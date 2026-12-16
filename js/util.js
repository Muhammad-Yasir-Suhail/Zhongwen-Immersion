// Small shared helpers
import { LEVELS, lvName } from './levels.js';
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let lastUid = 0;
export const uid = () => { let t = Date.now() * 1000; if (t <= lastUid) t = lastUid + 1; lastUid = t; return t; };
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pick = (a, n) => shuffle(a).slice(0, n);
export const sample = a => a[Math.floor(Math.random() * a.length)];
export const DAY = 86400000;

const jsonCache = new Map();
export function fetchJSON(url) {
  if (!jsonCache.has(url)) jsonCache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }));
  return jsonCache.get(url);
}

export function html(el, s) { el.innerHTML = s; return el; }
export function on(root, event, selector, fn) {
  root.addEventListener(event, e => { const t = e.target.closest(selector); if (t && root.contains(t)) fn(e, t); });
}

export function toast(msg, ms = 2400) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.getElementById('toasts').append(t); setTimeout(() => t.remove(), ms);
}

// Modal dialog. Returns { el, close }. content is HTML string.
export function modal(content, { wide = false, onClose } = {}) {
  const back = document.createElement('div'); back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog">${content}</div>`;
  const close = () => { back.remove(); document.removeEventListener('keydown', key); onClose?.(); };
  const key = e => { if (e.key === 'Escape') close(); };
  back.addEventListener('mousedown', e => { if (e.target === back) close(); });
  document.addEventListener('keydown', key);
  document.getElementById('modal-root').append(back);
  return { el: back.firstElementChild, close };
}
export function confirmDialog(msg, okLabel = 'OK') {
  return new Promise(res => {
    const m = modal(`<p>${esc(msg)}</p><div class="actions"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>${esc(okLabel)}</button></div>`, { onClose: () => res(false) });
    m.el.querySelector('[data-x]').onclick = () => m.close();
    m.el.querySelector('[data-ok]').onclick = () => { res(true); m.close(); };
  });
}
export function promptDialog(msg, value = '') {
  return new Promise(res => {
    let done = false;
    const m = modal(`<label class="field">${esc(msg)}<input type="text" value="${esc(value)}"></label><div class="actions"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>OK</button></div>`, { onClose: () => { if (!done) res(null); } });
    const inp = m.el.querySelector('input'); inp.focus(); inp.select();
    const ok = () => { done = true; res(inp.value); m.close(); };
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
    m.el.querySelector('[data-x]').onclick = () => m.close();
    m.el.querySelector('[data-ok]').onclick = ok;
  });
}

export function fmtIvl(days) {
  if (days < 1) { const m = Math.round(days * 1440); return m < 60 ? `${Math.max(1, m)}m` : `${Math.round(m / 60)}h`; }
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${(days / 30).toFixed(1).replace(/\.0$/, '')}mo`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, '')}y`;
}
export function fmtDuration(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
export function download(filename, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function readFileText(file) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(file); }); }
export function readFileDataURL(file) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); }); }
export function blobToDataURL(blob) { return readFileDataURL(blob); }
export const levelPill = n => n ? `<span class="pill n${n}">${lvName(n)}</span>` : '';
export const stripHtml = s => String(s ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ');
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function levenshtein(a, b) {
  const m = a.length, n = b.length; const d = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { let prev = d[0]; d[0] = i; for (let j = 1; j <= n; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
  return d[n];
}
// Character-level diff for answer comparison (LCS based)
export function diffHtml(given, expected) {
  const a = [...given], b = [...expected]; const m = a.length, n = b.length;
  const L = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, out = '';
  while (i < m && j < n) {
    if (a[i] === b[j]) { out += esc(a[i]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out += `<del>${esc(a[i++])}</del>`;
    else out += `<ins>${esc(b[j++])}</ins>`;
  }
  while (i < m) out += `<del>${esc(a[i++])}</del>`;
  while (j < n) out += `<ins>${esc(b[j++])}</ins>`;
  return `<span class="diff">${out}</span>`;
}
