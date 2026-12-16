// Deck list (tree), deck options, custom study, filtered decks, import.
import { col, get, put, del, kv, setKv, all } from '../store.js';
import { esc, modal, toast, promptDialog, confirmDialog, uid, readFileText, download } from '../util.js';
import { deckCounts, getOrCreateDeck, deckByName, subtreeIds, deleteDeck, extendLimits, buildFiltered, emptyFiltered, DEFAULT_CONF, invalidate, today, dayOf } from '../sched.js';
import { searchCards } from './search.js';
import { addNote } from '../notes.js';

export async function render(view, params) {
  const draw = () => {
    invalidate();
    const decks = [...col.decks.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    const collapsed = new Set(decks.filter(d => d.collapsed).map(d => d.name));
    const hiddenBy = name => { const p = name.split('::'); for (let i = 1; i < p.length; i++) if (collapsed.has(p.slice(0, i).join('::'))) return true; return false; };
    const hasKids = name => decks.some(d => d.name.startsWith(name + '::'));
    const rows = decks.filter(d => !hiddenBy(d.name)).map(d => {
      const depth = d.name.split('::').length - 1; const c = deckCounts(d.id);
      const n = v => `<span class="num ${v ? '' : 'z'}">${v}</span>`;
      return `<div class="deck-row" data-id="${d.id}">
        <div class="name" style="padding-left:${depth * 20}px"><span class="tw" data-tw="${d.id}">${hasKids(d.name) ? (d.collapsed ? '▸' : '▾') : ''}</span><span class="t ${d.dyn ? 'c-new' : ''}" data-study="${d.id}">${esc(d.name.split('::').pop())}</span></div>
        <span class="num c-new">${n(c.new)}</span><span class="num c-learn">${n(c.learn)}</span><span class="num c-review">${n(c.review)}</span>
        <button class="gear" data-gear="${d.id}" title="Options">⚙</button></div>`;
    }).join('');
    view.innerHTML = `<div class="spread"><div><h1>Decks</h1><p class="sub">Spaced repetition with the FSRS algorithm. Click a deck to study it.</p></div>
      <div class="row"><a class="btn primary" href="#/add">＋ Add note</a><button class="btn" data-a="create">Create deck</button><button class="btn" data-a="filtered">Filtered deck</button><button class="btn" data-a="import">Import</button></div></div>
      <div class="card decktree"><div class="deck-row" style="font-size:12px;color:var(--muted)"><span>Deck</span><span class="num">New</span><span class="num">Learn</span><span class="num">Due</span><span></span></div>${rows || '<div class="empty">No decks</div>'}</div>
      <p class="small muted">Tip: study the top <b>中文</b> deck every day — it pulls new cards in curriculum order from all levels and skills. Subdecks can be studied on their own too.</p>`;
  };
  draw();
  view.addEventListener('click', async e => {
    const t = e.target;
    if (t.dataset.tw) { const d = get('decks', +t.dataset.tw); d.collapsed = !d.collapsed; put('decks', d); draw(); return; }
    if (t.dataset.study) { overview(+t.dataset.study); return; }
    if (t.dataset.gear) { gearMenu(+t.dataset.gear, draw); return; }
    const a = t.closest('[data-a]')?.dataset.a;
    if (a === 'create') { const name = await promptDialog('Deck name (use :: for subdecks)'); if (name) { getOrCreateDeck(name.trim()); draw(); } }
    if (a === 'filtered') filteredDialog(null, draw);
    if (a === 'import') importDialog(draw);
  });
  if (params.custom) customStudy(+params.custom, draw);
  if (params.deck) overview(+params.deck);

  function overview(did) {
    const d = get('decks', did); const c = deckCounts(did);
    const total = [...col.cards.values()].filter(x => subtreeIds(did).has(x.did)).length;
    const m = modal(`<h2>${esc(d.name.split('::').pop())}</h2><p class="muted small">${esc(d.name)}</p>${d.desc ? `<p>${esc(d.desc)}</p>` : ''}
      <div class="row" style="gap:28px;margin:16px 0"><div><div class="stat-big c-new">${c.new}</div><div class="small muted">New</div></div><div><div class="stat-big c-learn">${c.learn}</div><div class="small muted">Learning</div></div><div><div class="stat-big c-review">${c.review}</div><div class="small muted">To review</div></div><div><div class="stat-big">${total.toLocaleString()}</div><div class="small muted">Total cards</div></div></div>
      ${d.dyn ? `<p class="small muted">Filtered deck · search: <code>${esc(d.dyn.search)}</code></p>` : ''}
      <div class="actions"><button class="btn" data-x>Close</button>${d.dyn ? '<button class="btn" data-rb>Rebuild</button><button class="btn" data-em>Empty</button>' : '<button class="btn" data-cs>Custom study</button>'}<a class="btn primary" href="#/review?deck=${did}">Study now</a></div>`);
    m.el.querySelector('[data-x]').onclick = () => m.close();
    m.el.querySelector('.btn.primary').onclick = () => m.close();
    m.el.querySelector('[data-cs]')?.addEventListener('click', () => { m.close(); customStudy(did, draw); });
    m.el.querySelector('[data-rb]')?.addEventListener('click', () => { const n = buildFiltered(did, searchCards(d.dyn.search)); toast(`${n} cards`); m.close(); draw(); });
    m.el.querySelector('[data-em]')?.addEventListener('click', () => { emptyFiltered(did); m.close(); draw(); });
  }
}

function gearMenu(did, redraw) {
  const d = get('decks', did);
  const m = modal(`<h2>${esc(d.name)}</h2><div class="grid tight">
    ${d.dyn ? '<button class="btn" data-a="editdyn">Edit filter</button>' : '<button class="btn" data-a="options">Options</button>'}
    <button class="btn" data-a="rename">Rename</button><button class="btn" data-a="desc">Description</button>
    ${d.dyn ? '' : '<button class="btn" data-a="custom">Custom study</button>'}<button class="btn" data-a="export">Export (CSV)</button>
    <a class="btn" href="#/browse?q=${encodeURIComponent(`deck:"${d.name}"`)}">Browse cards</a><a class="btn" href="#/stats?deck=${did}">Statistics</a>
    <button class="btn" data-a="delete" style="color:var(--red)">Delete</button></div>`);
  m.el.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    m.close();
    if (a === 'options') optionsDialog(did, redraw);
    if (a === 'editdyn') filteredDialog(did, redraw);
    if (a === 'custom') customStudy(did, redraw);
    if (a === 'rename') {
      const nn = await promptDialog('New name', d.name); if (!nn || nn === d.name) return;
      for (const x of col.decks.values()) if (x.name === d.name || x.name.startsWith(d.name + '::')) { x.name = nn + x.name.slice(d.name.length); put('decks', x); }
      redraw();
    }
    if (a === 'desc') { const v = await promptDialog('Description', d.desc || ''); if (v != null) { d.desc = v; put('decks', d); } }
    if (a === 'export') exportCsv(did);
    if (a === 'delete') {
      const n = [...col.cards.values()].filter(c => subtreeIds(did).has(c.did)).length;
      if (await confirmDialog(`Delete "${d.name}" and its subdecks with ${n} cards? This cannot be undone.`, 'Delete')) { deleteDeck(did); redraw(); toast('Deck deleted'); }
    }
  };
}

function optionsDialog(did, redraw) {
  const d = get('decks', did);
  const confs = all('dconf'); if (!confs.length) put('dconf', { ...DEFAULT_CONF });
  let cur = { ...DEFAULT_CONF, ...get('dconf', d.conf ?? 1) };
  const m = modal(`<h2>Options — ${esc(d.name.split('::').pop())}</h2>
    <label class="field">Preset<select data-preset>${all('dconf').map(c => `<option value="${c.id}" ${c.id === cur.id ? 'selected' : ''}>${esc(c.name)} (used by ${[...col.decks.values()].filter(x => (x.conf ?? 1) === c.id).length})</option>`).join('')}</select></label>
    <div class="row"><button class="btn sm" data-clone>Clone preset</button><button class="btn sm" data-rename>Rename preset</button></div>
    <h3>Daily limits</h3><div class="split"><label class="field">New cards/day<input type="number" data-k="newPerDay" min="0"></label><label class="field">Maximum reviews/day<input type="number" data-k="revPerDay" min="0"></label></div>
    <h3>Learning</h3><div class="split"><label class="field">Learning steps (minutes)<input type="text" data-k="learnSteps"></label><label class="field">Relearning steps (minutes)<input type="text" data-k="relearnSteps"></label></div>
    <h3>FSRS</h3><div class="split"><label class="field">Desired retention (0.70–0.99)<input type="number" step="0.01" min="0.7" max="0.99" data-k="retention"></label><label class="field">Maximum interval (days)<input type="number" data-k="maxIvl"></label></div>
    <label class="field">FSRS parameters (19 comma-separated; blank = default)<input type="text" data-k="w"></label>
    <h3>Ordering &amp; burying</h3><div class="split"><label class="field">New card order<select data-k="newOrder"><option value="due">Curriculum / added order</option><option value="random">Random</option></select></label>
    <label class="field">New/review mix<select data-k="newMix"><option value="mix">Mix with reviews</option><option value="after">Show after reviews</option><option value="before">Show before reviews</option></select></label></div>
    <label class="row small"><input type="checkbox" data-k="burySiblings"> Bury related cards (siblings) until the next day</label>
    <label class="row small"><input type="checkbox" data-k="autoplay"> Automatically play audio</label>
    <h3>Leeches</h3><div class="split"><label class="field">Leech threshold (lapses)<input type="number" data-k="leechThreshold"></label><label class="field">Leech action<select data-k="leechAction"><option value="tag">Tag only</option><option value="suspend">Suspend card</option></select></label></div>
    <div class="actions"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Save</button></div>`, { wide: true });
  const fill = () => m.el.querySelectorAll('[data-k]').forEach(i => { const v = cur[i.dataset.k]; if (i.type === 'checkbox') i.checked = !!v; else i.value = Array.isArray(v) ? v.join(i.dataset.k === 'w' ? ', ' : ' ') : (v ?? ''); });
  fill();
  m.el.querySelector('[data-preset]').onchange = e => { cur = { ...DEFAULT_CONF, ...get('dconf', +e.target.value) }; fill(); };
  const read = () => {
    m.el.querySelectorAll('[data-k]').forEach(i => {
      const k = i.dataset.k;
      if (i.type === 'checkbox') cur[k] = i.checked;
      else if (k === 'learnSteps' || k === 'relearnSteps') cur[k] = i.value.split(/[\s,]+/).map(Number).filter(x => x > 0);
      else if (k === 'w') { const w = i.value.split(/[\s,]+/).map(Number).filter(x => !isNaN(x) && i.value.trim()); cur.w = w.length === 19 ? w : null; }
      else if (i.type === 'number') cur[k] = +i.value; else cur[k] = i.value;
    });
    cur.retention = Math.min(0.99, Math.max(0.7, cur.retention || 0.9));
  };
  m.el.querySelector('[data-clone]').onclick = async () => { read(); const name = await promptDialog('Name for new preset', cur.name + ' copy'); if (!name) return; cur = { ...cur, id: uid(), name }; put('dconf', cur); const sel = m.el.querySelector('[data-preset]'); sel.add(new Option(name, cur.id, true, true)); };
  m.el.querySelector('[data-rename]').onclick = async () => { const name = await promptDialog('Preset name', cur.name); if (name) { cur.name = name; m.el.querySelector('[data-preset]').selectedOptions[0].text = name; } };
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('[data-ok]').onclick = () => { read(); put('dconf', cur); d.conf = cur.id; put('decks', d); m.close(); redraw(); toast('Options saved'); };
}

function customStudy(did, redraw) {
  const d = get('decks', did);
  const m = modal(`<h2>Custom study — ${esc(d.name.split('::').pop())}</h2>
    <label class="row"><input type="radio" name="cs" value="new" checked> Increase today's new card limit by <input type="number" value="10" data-n="new" style="width:80px"></label>
    <label class="row"><input type="radio" name="cs" value="rev"> Increase today's review limit by <input type="number" value="50" data-n="rev" style="width:80px"></label>
    <label class="row"><input type="radio" name="cs" value="forgot"> Review forgotten cards from the last <input type="number" value="2" data-n="forgot" style="width:80px"> days</label>
    <label class="row"><input type="radio" name="cs" value="ahead"> Review ahead by <input type="number" value="2" data-n="ahead" style="width:80px"> days</label>
    <label class="row"><input type="radio" name="cs" value="preview"> Preview new cards added in the last <input type="number" value="7" data-n="preview" style="width:80px"> days</label>
    <label class="row"><input type="radio" name="cs" value="tag"> Study by tag: <input type="text" data-n="tag" placeholder="e.g. leech" style="width:160px"></label>
    <div class="actions"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>OK</button></div>`);
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('[data-ok]').onclick = () => {
    const v = m.el.querySelector('input[name=cs]:checked').value; const n = m.el.querySelector(`[data-n=${v}]`).value;
    const deckQ = `deck:"${d.name}"`;
    if (v === 'new') { extendLimits(did, +n, 0); m.close(); location.hash = `#/review?deck=${did}`; return; }
    if (v === 'rev') { extendLimits(did, 0, +n); m.close(); location.hash = `#/review?deck=${did}`; return; }
    const spec = { forgot: [`${deckQ} rated:${n}:1`, true], ahead: [`${deckQ} prop:due<=${n} -is:new`, true], preview: [`${deckQ} is:new added:${n}`, false], tag: [`${deckQ} tag:${n}`, true] }[v];
    let fd = deckByName('Custom Study Session');
    if (fd) emptyFiltered(fd.id); else fd = getOrCreateDeck('Custom Study Session');
    fd.dyn = { search: spec[0], limit: 200, order: 'due', resched: spec[1] }; put('decks', fd);
    const cnt = buildFiltered(fd.id, searchCards(spec[0]));
    m.close();
    if (!cnt) { toast('No cards matched'); redraw(); return; }
    location.hash = `#/review?deck=${fd.id}`;
  };
}

function filteredDialog(did, redraw) {
  const d = did ? get('decks', did) : null;
  const dyn = d?.dyn || { search: 'is:due', limit: 100, order: 'due', resched: true };
  const m = modal(`<h2>${d ? 'Edit' : 'Create'} filtered deck</h2>
    <label class="field">Name<input type="text" data-name value="${esc(d?.name || 'Filtered Deck ' + (all('decks').filter(x => x.dyn).length + 1))}"></label>
    <label class="field">Search (same syntax as the browser)<input type="text" data-search value="${esc(dyn.search)}"></label>
    <div class="split"><label class="field">Limit<input type="number" data-limit value="${dyn.limit}"></label><label class="field">Order<select data-order>
      ${[['due', 'Due date'], ['random', 'Random'], ['lapses', 'Most lapses'], ['retrievability', 'Lowest retrievability (most forgotten)']].map(([v, l]) => `<option value="${v}" ${dyn.order === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label class="row small"><input type="checkbox" data-resched ${dyn.resched ? 'checked' : ''}> Reschedule cards based on my answers</label>
    <p class="small muted">Examples: <code>tag:leech</code> · <code>deck:"中文::HSK 1*" is:review prop:ivl&lt;7</code> · <code>flag:1</code> · <code>rated:7:1</code></p>
    <div class="actions"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Build</button></div>`);
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('[data-ok]').onclick = () => {
    const name = m.el.querySelector('[data-name]').value.trim(); if (!name) return;
    let deck = d || getOrCreateDeck(name);
    deck.name = name; deck.dyn = { search: m.el.querySelector('[data-search]').value, limit: +m.el.querySelector('[data-limit]').value || 100, order: m.el.querySelector('[data-order]').value, resched: m.el.querySelector('[data-resched]').checked };
    put('decks', deck);
    const n = buildFiltered(deck.id, searchCards(deck.dyn.search));
    m.close(); toast(`${n} cards in filtered deck`); redraw();
  };
}

function exportCsv(did) {
  const ids = subtreeIds(did); const seen = new Set(); const rows = [];
  for (const c of col.cards.values()) {
    if (!ids.has(c.odid || c.did) || seen.has(c.nid)) continue; seen.add(c.nid);
    const n = get('notes', c.nid); if (!n) continue;
    rows.push([...Object.values(n.fields), n.tags.join(' ')].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
  }
  download(get('decks', did).name.replace(/[:\\/]+/g, '_') + '.csv', '﻿' + rows.join('\n'), 'text/csv');
}

function importDialog(redraw) {
  const nts = all('notetypes');
  const m = modal(`<h2>Import notes</h2><p class="muted small">Import a CSV or tab-separated text file (for example, exported from Anki as "Notes in Plain Text"). Each column maps to a field in order; an extra last column can hold tags.</p>
    <input type="file" accept=".csv,.tsv,.txt" data-file>
    <div class="split" style="margin-top:12px"><label class="field">Note type<select data-nt>${nts.map(n => `<option value="${n.id}">${esc(n.name)}</option>`).join('')}</select></label>
    <label class="field">Deck<input type="text" data-deck value="Imported"></label></div>
    <label class="row small"><input type="checkbox" data-tagscol> Last column contains tags</label>
    <div class="import-preview small muted"></div>
    <div class="actions"><button class="btn" data-x>Cancel</button><button class="btn primary" data-ok>Import</button></div>`, { wide: true });
  let rows = [];
  m.el.querySelector('[data-file]').onchange = async e => {
    const text = await readFileText(e.target.files[0]);
    const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l && !l.startsWith('#'));
    const sep = lines[0]?.includes('\t') ? '\t' : ',';
    rows = lines.map(l => sep === '\t' ? l.split('\t') : parseCsvLine(l));
    m.el.querySelector('.import-preview').innerHTML = `${rows.length} rows · first: ${esc(rows[0]?.join(' | ').slice(0, 200))}`;
  };
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('[data-ok]').onclick = () => {
    if (!rows.length) { toast('Choose a file first'); return; }
    const nt = get('notetypes', m.el.querySelector('[data-nt]').value); const deck = getOrCreateDeck(m.el.querySelector('[data-deck]').value.trim() || 'Imported');
    const tagsCol = m.el.querySelector('[data-tagscol]').checked; let n = 0;
    for (const r of rows) {
      const tags = tagsCol ? r.pop().split(/\s+/).filter(Boolean) : [];
      const f = {}; nt.fields.forEach((name, i) => f[name] = r[i] ?? '');
      try { addNote(nt.id, f, deck.id, tags); n++; } catch { }
    }
    m.close(); toast(`Imported ${n} notes`); redraw();
  };
}
function parseCsvLine(l) { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; }
