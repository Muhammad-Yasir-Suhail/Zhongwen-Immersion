// Card browser + note editor + Add note screen + note type manager
import { col, get, put, del, all, kv, setKv } from '../store.js';
import { esc, toast, modal, confirmDialog, promptDialog, fmtIvl, debounce, uid } from '../util.js';
import { suspend, forget, setDue, today, getOrCreateDeck, invalidate, nextNewPos } from '../sched.js';
import { searchCards } from './search.js';
import { addNote, updateNote, deleteNotes, sortField, cardsOf } from '../notes.js';
import { fieldEditorHtml, bindFieldEditor, readFields } from './common.js';
import { renderTemplate } from '../template.js';
import { furiganize } from '../lang.js';

export async function render(view, params, routeName) {
  if (routeName === 'add') return addScreen(view, params);
  let q = params.q ?? kv('browseQuery', 'deck:"中文::HSK 1*" is:review');
  let results = [], selected = new Set(), sortKey = 'sort', sortDir = 1, limit = 300, current = null;
  view.innerHTML = `<div class="spread"><h1>Browse</h1><div class="row"><a class="btn" href="#/add">＋ Add</a><button class="btn" data-a="notetypes">Note types</button></div></div>
    <div class="row" style="margin:12px 0"><input type="search" class="q" style="flex:1;min-width:240px" value="${esc(q)}" placeholder='Search: deck:"中文::HSK 1*" tag:leech is:due 吃 …'>
    <select class="preset"><option value="">Quick filters…</option><option>is:due</option><option>is:new</option><option>is:suspended</option><option>tag:leech</option><option>flag:1</option><option>is:marked</option><option>rated:1</option><option>added:1</option><option>deck:"中文::Mining"</option></select></div>
    <div class="row small bulk" style="margin-bottom:8px"><span class="count muted"></span>
      <button class="btn sm" data-b="suspend">Suspend</button><button class="btn sm" data-b="unsuspend">Unsuspend</button><button class="btn sm" data-b="forget">Reset to new</button>
      <button class="btn sm" data-b="setdue">Set due…</button><button class="btn sm" data-b="move">Change deck…</button><button class="btn sm" data-b="tag">Add tag…</button>
      <button class="btn sm" data-b="flag">Flag…</button><button class="btn sm" data-b="delete" style="color:var(--red)">Delete notes</button></div>
    <div class="split"><div class="card flat" style="padding:0;overflow:auto;max-height:72vh"><table class="tbl"><thead><tr><th data-s="sort">Sort field</th><th data-s="card">Card</th><th data-s="due">Due</th><th data-s="ivl">Ivl</th><th data-s="deck">Deck</th></tr></thead><tbody></tbody></table><div class="more"></div></div>
    <div class="card flat editor-pane"><div class="empty">Select a card to edit</div></div></div>`;
  const tbody = view.querySelector('tbody'), countEl = view.querySelector('.count'), pane = view.querySelector('.editor-pane');
  const cols = c => {
    const n = get('notes', c.nid); const nt = get('notetypes', n?.mid); const d = get('decks', c.did);
    const due = c.queue === -1 ? '(suspended)' : c.queue === -2 ? '(buried)' : c.type === 0 ? `New #${c.due}` : c.queue === 1 ? 'learning' : `${c.due - today()}d`;
    return { sort: sortField(n).slice(0, 60), card: nt ? (nt.cloze ? `Cloze ${c.ord + 1}` : nt.tmpls[c.ord]?.name) : '', due, ivl: c.type === 2 || c.type === 3 ? fmtIvl(c.ivl) : '', deck: d?.name.replace(/^中文::/, '') || '' };
  };
  const run = () => {
    q = view.querySelector('.q').value; setKv('browseQuery', q);
    results = searchCards(q);
    sortResults(); selected.clear(); drawRows();
  };
  const sortResults = () => {
    const key = c => sortKey === 'sort' ? sortField(get('notes', c.nid)) : sortKey === 'due' ? (c.type === 0 ? 1e9 + c.due : c.due) : sortKey === 'ivl' ? c.ivl || 0 : sortKey === 'deck' ? get('decks', c.did)?.name : c.ord;
    results.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
  };
  const drawRows = () => {
    countEl.textContent = `${results.length.toLocaleString()} cards${selected.size ? ` · ${selected.size} selected` : ''}`;
    tbody.innerHTML = results.slice(0, limit).map(c => { const r = cols(c); return `<tr data-id="${c.id}" class="${selected.has(c.id) ? 'sel' : ''}"><td class="jpf">${esc(r.sort)}${c.flag ? ' 🚩' : ''}</td><td>${esc(r.card)}</td><td>${esc(r.due)}</td><td>${r.ivl}</td><td class="small">${esc(r.deck)}</td></tr>`; }).join('');
    view.querySelector('.more').innerHTML = results.length > limit ? `<div style="padding:10px"><button class="btn sm" data-more>Show more (${results.length - limit} hidden)</button></div>` : '';
  };
  view.querySelector('.q').addEventListener('input', debounce(run, 300));
  view.querySelector('.preset').onchange = e => { if (e.target.value) { view.querySelector('.q').value = e.target.value; run(); } };
  view.addEventListener('click', async e => {
    if (e.target.closest('[data-more]')) { limit += 500; drawRows(); return; }
    const th = e.target.closest('th[data-s]'); if (th) { if (sortKey === th.dataset.s) sortDir *= -1; else { sortKey = th.dataset.s; sortDir = 1; } sortResults(); drawRows(); return; }
    const tr = e.target.closest('tbody tr');
    if (tr) {
      const id = +tr.dataset.id;
      if (e.ctrlKey || e.metaKey) selected.has(id) ? selected.delete(id) : selected.add(id);
      else if (e.shiftKey && selected.size) { const ids = results.map(c => c.id); const last = [...selected].at(-1); const [a, b] = [ids.indexOf(last), ids.indexOf(id)].sort((x, y) => x - y); for (let i = a; i <= b; i++) selected.add(ids[i]); }
      else { selected = new Set([id]); }
      drawRows(); openEditor(get('cards', id)); return;
    }
    const b = e.target.closest('[data-b]')?.dataset.b; if (b) bulk(b);
    if (e.target.closest('[data-a=notetypes]')) notetypeManager();
  });
  view.addEventListener('keydown', e => { if (e.key === 'a' && e.ctrlKey && !e.target.matches('input,[contenteditable]')) { e.preventDefault(); selected = new Set(results.map(c => c.id)); drawRows(); } });

  async function bulk(b) {
    const cards = [...selected].map(id => get('cards', id)).filter(Boolean);
    if (!cards.length) { toast('Select cards first (Ctrl/Shift-click, Ctrl+A)'); return; }
    if (b === 'suspend') suspend(cards, true); else if (b === 'unsuspend') suspend(cards.filter(c => c.queue === -1), false);
    else if (b === 'forget') { if (!await confirmDialog(`Reset ${cards.length} cards to new?`)) return; forget(cards); }
    else if (b === 'setdue') { const d = await promptDialog('Due in how many days? (0 = today)', '0'); if (d == null) return; setDue(cards, +d); }
    else if (b === 'move') {
      const name = await promptDialog('Move to deck (name)', get('decks', cards[0].did)?.name); if (!name) return;
      const d = getOrCreateDeck(name); for (const c of cards) { if (c.odid) c.odid = d.id; else c.did = d.id; put('cards', c); }
    } else if (b === 'tag') {
      const t = await promptDialog('Tags to add (space separated)'); if (!t) return;
      for (const nid of new Set(cards.map(c => c.nid))) { const n = get('notes', nid); n.tags = [...new Set([...n.tags, ...t.split(/\s+/).filter(Boolean)])]; put('notes', n); }
    } else if (b === 'flag') { const f = await promptDialog('Flag number 0–7 (0 = none, 1 = red, 2 = orange, 3 = green, 4 = blue)', '1'); if (f == null) return; for (const c of cards) { c.flag = +f; put('cards', c); } }
    else if (b === 'delete') { const nids = [...new Set(cards.map(c => c.nid))]; if (!await confirmDialog(`Delete ${nids.length} notes and all their cards? This cannot be undone.`, 'Delete')) return; deleteNotes(nids); pane.innerHTML = '<div class="empty">Deleted</div>'; }
    invalidate(); run(); toast('Done');
  }
  function openEditor(card) {
    current = card; const note = get('notes', card.nid); const nt = get('notetypes', note.mid);
    const tmpl = nt.cloze ? nt.tmpls[0] : nt.tmpls[card.ord];
    pane.innerHTML = `<div class="spread"><b>${esc(nt.name)}</b><span class="small muted">${card.reps || 0} reviews · ${card.lapses || 0} lapses · stability ${(card.s || 0).toFixed(1)}d</span></div>
      ${fieldEditorHtml(nt, note.fields)}<label class="field">Tags<input type="text" data-tags value="${esc(note.tags.join(' '))}"></label>
      <div class="row"><button class="btn primary" data-save>Save</button><button class="btn" data-preview>Preview card</button></div><div class="pv"></div>`;
    bindFieldEditor(pane);
    const save = () => { note.fields = { ...note.fields, ...readFields(pane) }; note.tags = pane.querySelector('[data-tags]').value.split(/\s+/).filter(Boolean); updateNote(note); toast('Saved'); drawRows(); };
    pane.querySelector('[data-save]').onclick = save;
    pane.onkeydown = e => { if (e.key === 'Enter' && e.ctrlKey) save(); };
    pane.querySelector('[data-preview]').onclick = () => {
      const front = renderTemplate(tmpl.q, note.fields, { side: 'q', cardOrd: card.ord });
      const m = modal(`<div class="rev-card">${front}</div><div class="actions"><button class="btn" data-flip>Show answer</button></div>`, { wide: true });
      furiganize(m.el);
      m.el.querySelector('[data-flip]').onclick = () => { m.el.querySelector('.rev-card').innerHTML = renderTemplate(tmpl.a, note.fields, { side: 'a', frontSide: front, cardOrd: card.ord }); furiganize(m.el); };
    };
  }
  run();
}

function addScreen(view) {
  const nts = all('notetypes'); const decks = all('decks').filter(d => !d.dyn).sort((a, b) => a.name.localeCompare(b.name));
  let ntId = kv('addNt', 'nt-basic'); if (!get('notetypes', ntId)) ntId = nts[0].id;
  let did = kv('addDeck', decks.find(d => d.name === '中文::Mining')?.id || decks[0]?.id);
  const draw = () => {
    const nt = get('notetypes', ntId);
    view.innerHTML = `<h1>Add note</h1><p class="sub">Create your own cards. Supports Anki-style templates, cloze deletions, pinyin brackets and images.</p>
      <div class="split"><label class="field">Type<select data-nt>${nts.map(n => `<option value="${n.id}" ${n.id === ntId ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select></label>
      <label class="field">Deck<select data-deck>${decks.map(d => `<option value="${d.id}" ${d.id === did ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label></div>
      <div class="card">${fieldEditorHtml(nt)}<label class="field">Tags<input type="text" data-tags value="${esc(kv('addTags', ''))}"></label>
      <div class="row"><button class="btn primary" data-add>Add (Ctrl+Enter)</button>${nt.cloze ? '<button class="btn" data-cloze>Cloze selection [...]</button>' : ''}</div></div>`;
    bindFieldEditor(view);
    view.querySelector('[data-nt]').onchange = e => { ntId = e.target.value; setKv('addNt', ntId); draw(); };
    view.querySelector('[data-deck]').onchange = e => { did = +e.target.value; setKv('addDeck', did); };
    const add = () => {
      const f = readFields(view); if (!Object.values(f).some(v => v.replace(/<[^>]+>/g, '').trim())) { toast('Fields are empty'); return; }
      const tags = view.querySelector('[data-tags]').value; setKv('addTags', tags);
      try { const { cards } = addNote(ntId, f, did, tags.split(/\s+/).filter(Boolean)); toast(`Added ${cards.length} card${cards.length === 1 ? '' : 's'}`); draw(); view.querySelector('[contenteditable]').focus(); }
      catch (e) { toast(e.message); }
    };
    view.querySelector('[data-add]').onclick = add;
    view.onkeydown = e => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); add(); } };
    view.querySelector('[data-cloze]')?.addEventListener('mousedown', e => {
      e.preventDefault(); const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed) { toast('Select text in the Text field first'); return; }
      const txt = view.querySelector('[data-field]').innerHTML; const n = Math.max(0, ...[...txt.matchAll(/\{\{c(\d+)::/g)].map(m => +m[1])) + 1;
      document.execCommand('insertText', false, `{{c${n}::${sel.toString()}}}`);
    });
    view.querySelector('[contenteditable]').focus();
  };
  draw();
}

function notetypeManager() {
  const draw = () => all('notetypes').map(n => `<tr data-id="${n.id}"><td>${esc(n.name)}</td><td>${n.fields.length} fields · ${n.cloze ? 'cloze' : n.tmpls.length + ' card types'}</td><td class="small muted">${[...col.notes.values()].filter(x => x.mid === n.id).length} notes</td></tr>`).join('');
  const m = modal(`<h2>Note types</h2><table class="tbl"><tbody>${draw()}</tbody></table><div class="actions"><button class="btn" data-new>Clone selected as new</button><button class="btn" data-x>Close</button></div><div class="nt-edit"></div>`, { wide: true });
  let selId = null;
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.onclick = async e => {
    const tr = e.target.closest('tr[data-id]');
    if (tr) { selId = tr.dataset.id; editNt(get('notetypes', selId), m.el.querySelector('.nt-edit')); }
    if (e.target.closest('[data-new]')) {
      const src = get('notetypes', selId || 'nt-basic'); const name = await promptDialog('Name', src.name + ' (copy)'); if (!name) return;
      const nt = JSON.parse(JSON.stringify(src)); nt.id = 'nt-' + uid(); nt.name = name; nt.builtin = false; put('notetypes', nt);
      m.el.querySelector('tbody').innerHTML = draw();
    }
  };
}
function editNt(nt, el) {
  el.innerHTML = `<hr><h3>${esc(nt.name)}</h3>
    <label class="field">Fields (one per line — renaming keeps data by position)<textarea data-fields>${esc(nt.fields.join('\n'))}</textarea></label>
    ${nt.tmpls.map((t, i) => `<h3>Card type: <input type="text" data-tname="${i}" value="${esc(t.name)}"></h3><div class="split"><label class="field">Front template<textarea data-q="${i}" style="min-height:120px;font-family:monospace;font-size:12px">${esc(t.q)}</textarea></label><label class="field">Back template<textarea data-a="${i}" style="min-height:120px;font-family:monospace;font-size:12px">${esc(t.a)}</textarea></label></div>`).join('')}
    <p class="small muted">Template syntax: {{Field}}, {{#Field}}…{{/Field}}, {{FrontSide}}, {{furigana:Field}}, {{kana:Field}}, {{kanji:Field}}, {{tts:Field}}, {{type:Field}}, {{cloze:Field}}, {{jp:Field}} (auto pinyin), {{draw:Field}} (handwriting quiz), {{strokes:Field}}, {{speak:Field}} (speech check), {{hint:Field}}</p>
    <div class="row">${nt.cloze ? '' : '<button class="btn" data-addt>Add card type</button>'}<button class="btn primary" data-savent>Save note type</button></div>`;
  el.querySelector('[data-addt]')?.addEventListener('click', () => { nt.tmpls.push({ name: `Card ${nt.tmpls.length + 1}`, q: `{{${nt.fields[1] || nt.fields[0]}}}`, a: `{{FrontSide}}<hr id="answer">{{${nt.fields[0]}}}` }); editNt(nt, el); });
  el.querySelector('[data-savent]').onclick = () => {
    const newFields = el.querySelector('[data-fields]').value.split('\n').map(s => s.trim()).filter(Boolean);
    const old = nt.fields;
    if (newFields.join() !== old.join()) for (const n of col.notes.values()) if (n.mid === nt.id) { const f = {}; newFields.forEach((name, i) => f[name] = n.fields[name] ?? n.fields[old[i]] ?? ''); n.fields = f; put('notes', n); }
    nt.fields = newFields;
    nt.tmpls.forEach((t, i) => { t.name = el.querySelector(`[data-tname="${i}"]`).value; t.q = el.querySelector(`[data-q="${i}"]`).value; t.a = el.querySelector(`[data-a="${i}"]`).value; });
    put('notetypes', nt);
    // generate cards for newly added templates
    if (!nt.cloze) for (const n of col.notes.values()) if (n.mid === nt.id) { const have = new Set(cardsOf(n.id).map(c => c.ord)); const any = cardsOf(n.id)[0]; nt.tmpls.forEach((t, ord) => { if (!have.has(ord) && any) put('cards', { ...any, id: uid(), ord, due: nextNewPos(), odid: undefined, type: 0, queue: 0, ivl: 0, s: 0, d: 0, reps: 0, lapses: 0, step: 0, last: 0, flag: 0 }); }); }
    invalidate(); toast('Note type saved');
  };
}
