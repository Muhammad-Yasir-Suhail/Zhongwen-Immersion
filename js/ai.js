// Optional AI. The learner picks any provider in Settings → AI: Claude (Anthropic SDK), any cloud service with an
// OpenAI-compatible API (OpenAI, Gemini, OpenRouter, Groq, DeepSeek, Mistral, …) or a model running on this
// computer (Ollama, LM Studio, llama.cpp, Jan, …). Keys are stored only in this browser and sent only to the
// chosen provider. OpenAI-compatible requests go through the app's own local server (/ai-proxy in
// tools/serve.mjs) so no CORS setup is needed for cloud services or local model servers.
import { kv, setKv } from './store.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';
const CLAUDE_MODELS = [['claude-opus-5-5', 'Claude Opus 5.5 (best quality)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (faster, cheaper)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (fastest, cheapest)']];

// key: true = required, 'optional' = may be blank, false = none
export const PROVIDERS = {
  anthropic: { name: 'Anthropic (Claude)', short: 'Claude', api: 'anthropic', base: 'https://api.anthropic.com', key: true, keyHint: 'sk-ant-…', keyUrl: 'https://console.anthropic.com', models: CLAUDE_MODELS },
  openai: { name: 'OpenAI', short: 'OpenAI', base: 'https://api.openai.com/v1', key: true, keyHint: 'sk-…', keyUrl: 'https://platform.openai.com/api-keys' },
  gemini: { name: 'Google Gemini', short: 'Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', key: true, keyHint: 'AIza…', keyUrl: 'https://aistudio.google.com/apikey' },
  openrouter: { name: 'OpenRouter (many models, one key)', short: 'OpenRouter', base: 'https://openrouter.ai/api/v1', key: true, keyHint: 'sk-or-…', keyUrl: 'https://openrouter.ai/keys' },
  groq: { name: 'Groq', short: 'Groq', base: 'https://api.groq.com/openai/v1', key: true, keyHint: 'gsk_…', keyUrl: 'https://console.groq.com/keys' },
  deepseek: { name: 'DeepSeek', short: 'DeepSeek', base: 'https://api.deepseek.com/v1', key: true, keyHint: 'sk-…', keyUrl: 'https://platform.deepseek.com' },
  mistral: { name: 'Mistral', short: 'Mistral', base: 'https://api.mistral.ai/v1', key: true, keyHint: '', keyUrl: 'https://console.mistral.ai' },
  ollama: { name: 'Ollama (local model)', short: 'Ollama', base: 'http://localhost:11434/v1', key: false, local: true },
  lmstudio: { name: 'LM Studio (local model)', short: 'LM Studio', base: 'http://localhost:1234/v1', key: false, local: true },
  custom: { name: 'Other server (llama.cpp, Jan, vLLM…)', short: 'AI', base: 'http://localhost:8080/v1', key: 'optional', local: true },
};

// ---------- settings ----------
export function aiSettings() {
  const s = kv('settings', {}); const ai = s.ai || {};
  const provider = ai.provider ?? (s.apiKey ? 'anthropic' : ''); // older versions stored only an Anthropic key
  const p = PROVIDERS[provider] || null; const c = ai.cfg?.[provider] || {};
  const legacy = provider === 'anthropic';
  const key = (c.key ?? (legacy ? s.apiKey : '')) || '';
  const model = (c.model ?? (legacy ? s.aiModel : '')) || (legacy ? DEFAULT_MODEL : '');
  const base = (c.base || p?.base || '').trim().replace(/\/+$/, '');
  return { provider, p, key, model, base };
}
export function saveAiConfig(provider, patch) {
  const s = kv('settings', {}); s.ai = s.ai || {}; s.ai.cfg = s.ai.cfg || {};
  if (provider !== undefined && !patch) s.ai.provider = provider;
  else s.ai.cfg[provider] = { ...(s.ai.cfg[provider] || {}), ...patch };
  setKv('settings', s);
}
export function aiAvailable() {
  const { p, key, model, base } = aiSettings();
  return !!(p && model && base && (p.key !== true || key));
}
export const aiName = () => aiSettings().p?.short || 'AI';

// ---------- errors ----------
function friendly(status, detail = '') {
  const { p, base } = aiSettings(); const who = p?.short || 'The AI service';
  const d = detail ? ` (${String(detail).slice(0, 200)})` : '';
  if (status === 401) return new Error(`${who} rejected the API key. Check it in Settings → AI.${d}`);
  if (status === 402) return new Error(`${who} says the account has no credit left.${d}`);
  if (status === 403) return new Error(`This API key is not allowed to use this model.${d}`);
  if (status === 404) return new Error(`Model or address not found. Check the model name and server URL in Settings → AI.${d}`);
  if (status === 429) return new Error(`Rate limited by ${who}. Wait a moment and try again.${d}`);
  if (status === 502 || status === 0) return new Error(p?.local
    ? `Could not reach ${who} at ${base}. Make sure it is running and a model is loaded.${d}`
    : `Could not reach ${who}. Check your internet connection.${d}`);
  if (status >= 500) return new Error(`${who} had a temporary problem. Try again.${d}`);
  return new Error(`${who} returned an error${d || ` (HTTP ${status})`}.`);
}
function anthropicError(e) {
  if (e?.status) return friendly(e.status, e?.error?.error?.message || '');
  if (e?.name === 'APIConnectionError' || e?.message?.includes('fetch')) return friendly(0);
  return e instanceof Error ? e : new Error(String(e));
}

// ---------- Anthropic (Claude) ----------
let sdkPromise = null, client = null, clientKey = '';
const loadSdk = () => sdkPromise || (sdkPromise = import('../vendor/anthropic-sdk.mjs').then(m => m.default));
async function claude() {
  const { key } = aiSettings();
  if (!key) throw new Error('No API key. Add your Anthropic API key in Settings → AI.');
  if (!client || clientKey !== key) {
    const Anthropic = await loadSdk();
    // The key belongs to the user and lives only in their own browser, so direct browser access is intended here.
    client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 });
    clientKey = key;
  }
  return client;
}
const textOf = msg => msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
function checkStop(msg) { if (msg.stop_reason === 'refusal') throw new Error('The AI declined this request.'); return msg; }

// ---------- OpenAI-compatible (cloud and local) ----------
let proxyOk = null; // null = untested, false = app not served by tools/serve.mjs → call the provider directly
async function http(method, url, body, signal) {
  const { key } = aiSettings();
  const headers = { 'content-type': 'application/json' }; if (key) headers.authorization = `Bearer ${key}`;
  const init = { method, headers, signal, body: body ? JSON.stringify(body) : undefined };
  // Android app: the phone makes the request itself (no CORS limits, local network servers allowed)
  if (window.__nnFetch) return window.__nnFetch(url, init);
  if (proxyOk !== false) {
    try {
      const r = await fetch('/ai-proxy', { ...init, headers: { ...headers, 'x-ai-target': url } });
      if (r.headers.get('x-ai-proxy') === '1') { proxyOk = true; return r; }
      proxyOk = false;
    } catch (e) { if (signal?.aborted) throw e; proxyOk = false; }
  }
  try { return await fetch(url, init); }
  catch (e) { if (signal?.aborted) throw e; throw friendly(0, 'the browser blocked the request; open the app with start.bat so requests go through its local server'); }
}
async function errorFrom(r) {
  let t = ''; try { t = await r.text(); const j = JSON.parse(t); t = j.error?.message || j.error || j.message || t; } catch { /* plain text */ }
  return friendly(r.status, typeof t === 'string' ? t : JSON.stringify(t));
}
function toOpenAI(system, messages) {
  const { p } = aiSettings();
  const conv = c => {
    if (typeof c === 'string') return c;
    const parts = c.map(b => {
      if (b.type === 'text') return { type: 'text', text: b.text };
      if (b.type === 'image') return { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } };
      if (b.type === 'document') throw new Error(`${p.short} can't read scanned PDFs directly. Copy the text out of the PDF, attach a screenshot of each page instead, or switch to Claude in Settings → AI.`);
      return null;
    }).filter(Boolean);
    // plain string when there are no images: some local servers only accept string content
    return parts.every(x => x.type === 'text') ? parts.map(x => x.text).join('\n\n') : parts;
  };
  return [...(system ? [{ role: 'system', content: system }] : []), ...messages.map(m => ({ role: m.role, content: conv(m.content) }))];
}
// Reasoning models (DeepSeek-R1, Qwen3, …) may put their thinking in <think> tags; never show it to the learner
const visible = t => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trimStart();
async function* sse(r) {
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const d = line.slice(5).trim(); if (d === '[DONE]') return;
      try { yield JSON.parse(d); } catch { /* keep-alive or partial line */ }
    }
  }
}
async function chatOpenAI({ system, messages, maxTokens, onText, signal, extra = {} }) {
  const { provider, model, base } = aiSettings();
  const body = { model, messages: toOpenAI(system, messages), stream: true, ...extra };
  body[provider === 'openai' ? 'max_completion_tokens' : 'max_tokens'] = maxTokens;
  const r = await http('POST', `${base}/chat/completions`, body, signal);
  if (!r.ok) throw await errorFrom(r);
  let full = '', finish = null;
  for await (const ev of sse(r)) {
    if (ev.error) throw friendly(500, ev.error.message || JSON.stringify(ev.error));
    const ch = ev.choices?.[0]; if (!ch) continue;
    const d = ch.delta?.content || ''; if (d) { full += d; onText?.(d, visible(full)); }
    if (ch.finish_reason) finish = ch.finish_reason;
  }
  return { text: visible(full).trim(), finish };
}
function parseLoose(t) {
  t = visible(t).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* fall through */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fall through */ }
  throw new Error('The model did not return valid JSON. Try again, or choose a larger model in Settings → AI.');
}

// ---------- public API ----------
// Streaming text reply. onText(delta, fullSoFar) is called as text arrives. Returns the full text.
export async function streamText({ system, messages, effort = 'low', maxTokens = 4000, onText, signal } = {}) {
  const { p, model } = aiSettings();
  if (!aiAvailable()) throw new Error('AI is not set up. Choose a provider in Settings → AI.');
  if (p.api === 'anthropic') {
    const c = await claude();
    try {
      const stream = c.beta.messages.stream({
        model, max_tokens: maxTokens, system, messages,
        output_config: { effort },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      }, { signal });
      let full = '';
      stream.on('text', d => { full += d; onText?.(d, full); });
      return textOf(checkStop(await stream.finalMessage()));
    } catch (e) { if (signal?.aborted) return ''; throw anthropicError(e); }
  }
  try { return (await chatOpenAI({ system, messages, maxTokens, onText, signal })).text; }
  catch (e) { if (signal?.aborted) return ''; throw e; }
}

// Structured JSON answer that matches a JSON schema. content may be a string or content blocks (text, image, PDF document).
export async function askJSON({ system, content, schema, effort = 'medium', maxTokens = 16000 } = {}) {
  const { p, model } = aiSettings();
  if (!aiAvailable()) throw new Error('AI is not set up. Choose a provider in Settings → AI.');
  if (p.api === 'anthropic') {
    const c = await claude();
    try {
      const stream = c.beta.messages.stream({
        model, max_tokens: maxTokens, system,
        messages: [{ role: 'user', content }],
        output_config: { effort, format: { type: 'json_schema', schema } },
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      });
      const msg = checkStop(await stream.finalMessage());
      if (msg.stop_reason === 'max_tokens') throw new Error('The document is too long for one pass. Try a shorter part.');
      return JSON.parse(textOf(msg));
    } catch (e) { throw anthropicError(e); }
  }
  // Not every server supports JSON schemas, so try the strictest format first and fall back.
  const sys = `${system}\n\nReply with ONLY one JSON object (no markdown, no commentary) that matches this JSON schema:\n${JSON.stringify(schema)}`;
  const formats = [{ response_format: { type: 'json_schema', json_schema: { name: 'result', schema, strict: false } } }, { response_format: { type: 'json_object' } }, {}];
  let lastErr;
  for (const extra of formats) {
    try {
      const { text, finish } = await chatOpenAI({ system: sys, messages: [{ role: 'user', content }], maxTokens, extra });
      if (finish === 'length') throw new Error('The answer was cut off: the material is too long for this model. Try a shorter part or a model with a larger context.');
      return parseLoose(text);
    } catch (e) {
      lastErr = e;
      if (!/HTTP 4(00|22)|response_format|json_schema|not supported|unsupported|invalid/i.test(e.message)) throw e;
    }
  }
  throw lastErr;
}

// Model names for Settings → AI (live list from the provider when it offers one)
export async function listModels() {
  const { p, base } = aiSettings(); if (!p) return [];
  if (p.api === 'anthropic') {
    try { const page = await (await claude()).models.list({ limit: 100 }); const ids = page.data.map(m => m.id); if (ids.length) return ids; } catch { /* use the built-in list */ }
    return CLAUDE_MODELS.map(m => m[0]);
  }
  const r = await http('GET', `${base}/models`);
  if (!r.ok) throw await errorFrom(r);
  const j = await r.json();
  return (j.data || j.models || []).map(m => String(m.id || m.name || '').replace(/^models\//, '')).filter(Boolean).sort();
}

// Quick check used by Settings → AI → "Test"
export async function testKey() {
  const t = await streamText({ system: 'You are a helpful assistant.', messages: [{ role: 'user', content: 'Reply with the single Chinese word: 你好' }], maxTokens: 300 });
  if (!t.trim()) throw new Error('The model returned an empty reply.');
  return t.trim();
}
