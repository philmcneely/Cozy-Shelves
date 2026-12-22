// "Wände gestalten" (key N, the menu): pictures for the walls. Two views:
//   the collection   own pictures (picked, dropped or pasted), posters searched by title, covers of the library, what
//                    hangs already (params: tab, for the search also q and kind 'film' | 'book'). A click takes
//                    a picture into the hand (world/posters.js), the crosshair chooses the place on the wall.
//   params.edit      the card of one hung poster at the side, the room stays in view: size, angle, over and under
//                    the others, margin, take down. Every change shows on the wall at once.
import { h, clear } from '../core/dom.js';
import { tr, getLanguage as lang } from '../core/i18n.js';
import { has } from '../core/platform.js';
import { coverSrc } from '../core/cover-art.js';
import { hasCoverImage } from '../world/book-art.js';
import { pictures, picture, addPicture, removePicture } from '../core/poster-store.js';
import { canRestack, restack, nextEighth, turn, MAX_POSTERS } from '../core/poster-math.js';
import { sharper, sharpenInHand, sharpNote, sharpDone, sourceLabel } from './poster-sharp.js';

const IMG = /^image\//;
const shot = 60;     // covers shown at a time
let lastTab = 'own';
// the last poster search stays for the next time the panel opens
const found = { q: '', kind: 'film', items: [], state: '', web: '', wait: 0 };

export async function mount(container, ctx, params = {}) {
  return params.edit ? card(container, ctx, params.edit) : collection(container, ctx, params);
}

const closeBtn = (ctx) => h('button.btn.icon', { title: tr({ de: 'Schließen', en: 'Close' }), 'aria-label': tr({ de: 'Schließen', en: 'Close' }), onclick: ctx.close }, '✕');

async function collection(container, ctx, params) {
  const po = ctx.posters(), urls = [];
  const url = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
  let tab = params.tab || lastTab, q = '', limit = shot;
  const panel = h('div.panel.posters-panel'); container.appendChild(panel);
  const body = h('div.panel-body');
  const note = (de, en) => ctx.toast?.(tr({ de, en }));
  const hold = (rec, sharpen = true) => {
    if (!po.take(rec)) { note(`An den Wänden hängen schon ${MAX_POSTERS} Bilder.`, `There are already ${MAX_POSTERS} pictures on the walls.`); return; }
    if (sharpen) sharpenInHand(ctx, rec);
    ctx.audio?.sfx?.('page'); ctx.close(); if (!ctx.state.entered) ctx.bus.emit('world:enter');
  };
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' }, onchange: () => { add([...file.files]); file.value = ''; } });
  const add = async (files) => {
    let last = null, bad = 0;
    for (const f of files) {
      if (f.type && !IMG.test(f.type)) { bad++; continue; }
      try { last = await addPicture(f, { title: (f.name || '').replace(/\.[^.]+$/, '') }); } catch (e) { bad++; console.warn('[posters]', e?.message || e); }
    }
    if (bad) note('Diese Datei ist kein lesbares Bild.', 'This file is not a readable picture.');
    if (files.length === 1 && last) hold(last); else { tab = 'own'; draw(); }
  };
  const drop = (e) => { e.preventDefault(); panel.classList.remove('dropping'); const f = [...(e.dataTransfer?.files || [])]; if (f.length) add(f); };
  container.addEventListener('dragover', (e) => { e.preventDefault(); panel.classList.add('dropping'); });
  container.addEventListener('dragleave', (e) => { if (e.target === container) panel.classList.remove('dropping'); });
  container.addEventListener('drop', drop);
  const paste = (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => IMG.test(x.type)); if (f.length) { e.preventDefault(); add(f); } };
  document.addEventListener('paste', paste);

  const tile = (src, title, onclick, extra) => h('div.po-tile', h('button.po-pic', { type: 'button', title, onclick }, h('img', { src, alt: title, loading: 'lazy', decoding: 'async' })), title ? h('span.po-name', title) : null, extra);
  const drawOwn = async () => {
    const list = await pictures().catch(() => []);
    if (tab !== 'own') return;
    clear(body);
    body.append(h('p.muted', tr({ de: 'Filmplakate, Fotos, Zeichnungen: Wähle Bilder aus, ziehe sie in dieses Fenster oder füge eines mit Strg + V ein. Ein Klick auf ein Bild nimmt es in die Hand.', en: 'Film posters, photos, drawings: choose pictures, drag them into this window or paste one with Ctrl + V. A click on a picture takes it into your hand.' })));
    const grid = h('div.po-grid', h('button.po-add', { type: 'button', onclick: () => file.click() }, h('span', '+'), tr({ de: 'Bilder wählen', en: 'Choose pictures' })));
    for (const rec of list) {
      const used = po.list.some((p) => p.img === rec.id);
      grid.appendChild(tile(url(rec.blob), rec.title, () => hold(rec), used ? null : h('button.po-del', { type: 'button', title: tr({ de: 'Aus der Sammlung löschen', en: 'Delete from the collection' }), 'aria-label': tr({ de: 'Aus der Sammlung löschen', en: 'Delete from the collection' }), onclick: async () => { await removePicture(rec.id).catch(() => {}); draw(); } }, '✕')));
    }
    body.appendChild(grid);
  };
  const drawCovers = () => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const all = ctx.state.library.books.filter((b) => hasCoverImage(b) && (!words.length || words.every((w) => `${b.title} ${b.author || ''} ${b.series || ''}`.toLowerCase().includes(w))));
    const grid = body.querySelector('.po-grid'); clear(grid);
    for (const b of all.slice(0, limit)) {
      const src = coverSrc(b, ctx.api);
      grid.appendChild(tile(src, b.title, async () => {
        try { const r = await fetch(src); hold(await addPicture(await r.blob(), { title: b.title, bookId: b.id })); }
        catch (e) { console.warn('[posters] cover', e?.message || e); note('Dieses Cover lässt sich nicht laden.', 'This cover cannot be loaded.'); }
      }));
    }
    body.querySelector('.po-more')?.remove();
    if (!all.length) grid.appendChild(h('p.muted', tr({ de: 'Kein Buch mit Cover gefunden.', en: 'No book with a cover found.' })));
    if (all.length > limit) body.appendChild(h('button.btn.po-more', { onclick: () => { limit += shot; drawCovers(); } }, tr({ de: `Weitere anzeigen (${all.length - limit})`, en: `Show more (${all.length - limit})` })));
  };
  const drawHung = async () => {
    const list = [...po.list].reverse(), grid = h('div.po-grid');
    clear(body);
    if (!list.length) { body.appendChild(h('p.muted', tr({ de: 'Noch hängt nichts von dir an den Wänden.', en: 'Nothing of yours is on the walls yet.' }))); return; }
    body.append(h('p.muted', tr({ de: 'Ein Klick öffnet die Karte des Bildes: Größe, Winkel, vorn oder hinten, abnehmen.', en: 'A click opens the card of the picture: size, angle, in front or behind, take down.' })), grid);
    for (const p of list) {
      const rec = await picture(p.img).catch(() => null);
      if (tab !== 'hung') return;
      grid.appendChild(tile(rec ? url(rec.blob) : '', p.title || '', () => { ctx.lookAtPoster(p.id); ctx.openPanel('posters', { edit: p.id }); }, h('button.po-del', { type: 'button', title: tr({ de: 'Abnehmen', en: 'Take down' }), 'aria-label': tr({ de: 'Abnehmen', en: 'Take down' }), onclick: () => { po.remove(p.id); draw(); } }, '✕')));
    }
  };
  // ---- posters by title: the pictures come while the reader types, a click takes one into the hand
  let run = 0, timer = null, grid2 = null, foot = null, busy = null;
  const films = has('webCovers');          // (the browser version reaches only the book catalogues that answer a page)
  if (params.q != null || params.kind) { Object.assign(found, { q: String(params.q || '').trim(), kind: params.kind || 'film', items: [], state: '', web: '' }); }
  if (!films) found.kind = 'book';
  const seek = async (web = false) => {
    clearTimeout(timer);
    const my = ++run, words = found.q.trim();
    if (words.length < 2) { Object.assign(found, { items: [], state: '', web: '' }); drawFound(); return; }
    if (web) found.web = 'searching'; else Object.assign(found, { items: [], state: 'searching', web: '' });
    drawFound();
    let r = null;
    try { r = await ctx.api.invoke('posters:search', { q: words, kind: found.kind, lang: lang(), web, not: web ? found.items.map((x) => x.key) : [] }); } catch (e) { console.warn('[posters] search', e?.message || e); }
    if (my !== run) return;
    if (web) { found.web = r?.state || 'offline'; found.wait = r?.wait || 0; found.items = found.items.concat(r?.items || []); } else { found.state = r?.state || 'offline'; found.items = r?.items || []; }
    drawFound();
  };
  const takeFound = async (it) => {
    if (busy) return;
    busy = it.key; drawFound();
    let r = null;
    try { r = await ctx.api.invoke('posters:get', it.key); } catch { /* below */ }
    busy = null;
    if (!panel.isConnected) return;
    try {
      if (!r?.ok) throw new Error(r?.error || 'offline');
      hold(await addPicture(new Blob([r.bytes], { type: 'image/jpeg' }), { title: r.title || found.q, kind: found.kind }), false);
    } catch (e) { drawFound(); if (e.message === 'stale') { seek(); return; } note('Dieses Bild ließ sich nicht laden.', 'This picture could not be loaded.'); }
  };
  const drawFound = () => {
    if (tab !== 'search' || !grid2) return;
    clear(grid2); clear(foot);
    for (const it of found.items) {
      const size = it.width && it.height ? `${it.width} × ${it.height}` : '';
      const t = tile(it.preview, [it.title, it.year].filter(Boolean).join(', '), () => takeFound(it), h('span.po-from', [sourceLabel(it), size].filter(Boolean).join(' · ')));
      t.classList.toggle('busy', busy === it.key); grid2.appendChild(t);
    }
    const min = Math.max(1, Math.ceil(found.wait / 60000));
    const say = (s) => ({ searching: tr({ de: 'Suche läuft …', en: 'Searching …' }), none: tr({ de: 'Kein passendes Bild gefunden.', en: 'No matching picture found.' }), offline: tr({ de: 'Keine Verbindung zur Suche.', en: 'No connection to the search.' }),
      busy: tr({ de: 'Die Bildersuche nimmt gerade keine Anfragen an. Später noch einmal versuchen.', en: 'The image search is not taking requests right now. Try again later.' }), wait: tr({ de: `Die Bildersuche ist in etwa ${min} Minuten wieder möglich.`, en: `The image search is possible again in about ${min} minutes.` }), off: tr({ de: 'Die Bildersuche ist in den Einstellungen ausgeschaltet.', en: 'The image search is switched off in the settings.' }) }[s] || '');
    const line = say(found.web || found.state);
    if (line) foot.appendChild(h('p.muted', { role: 'status' }, line));
    if (films && !found.web && found.state && found.state !== 'searching') foot.appendChild(h('button.btn.po-more', { type: 'button', onclick: () => seek(true) }, tr({ de: 'Mehr Bilder im Web suchen', en: 'Search the web for more pictures' })));
  };
  const drawSearch = () => {
    clear(body); grid2 = h('div.po-grid'); foot = h('div');
    const input = h('input.input', { type: 'search', placeholder: found.kind === 'book' ? tr({ de: 'Titel oder Autor eines Buches', en: 'Title or author of a book' }) : tr({ de: 'Titel eines Films oder einer Serie', en: 'Title of a film or a series' }), 'aria-label': tr({ de: 'Poster suchen', en: 'Find a poster' }), value: found.q,
      oninput: () => { found.q = input.value; clearTimeout(timer); timer = setTimeout(seek, 600); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); seek(); } } });
    const kinds = films ? h('div.seg', [['film', tr({ de: 'Film', en: 'Film' })], ['book', tr({ de: 'Buch', en: 'Book' })]].map(([k, l]) => h('button', { type: 'button', class: found.kind === k ? 'on' : '', 'aria-pressed': String(found.kind === k), onclick: () => { found.kind = k; drawSearch(); seek(); } }, l))) : null;
    body.append(h('div.po-find', input, kinds),
      h('p.muted', films ? tr({ de: 'Tippe einen Titel, die Bilder erscheinen sofort. Ein Klick nimmt eines in voller Größe in die Hand. Gesucht wird bei IMDb und in den Buchkatalogen, nur der Titel wird verschickt.', en: 'Type a title and the pictures appear at once. A click takes one into your hand in full size. IMDb and the book catalogues are asked, only the title is sent.' })
        : tr({ de: 'Im Browser und in der Android-App findet die Suche Buchcover. Filmplakate sucht die Desktop-App.', en: 'In the browser and the Android app the search finds book covers. Film posters are searched by the desktop app.' })), grid2, foot);
    drawFound(); if (!ctx.state.gamepad) input.focus();
  };

  const draw = () => {
    lastTab = tab;
    for (const b of tabs.children) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    if (tab === 'own') drawOwn();
    else if (tab === 'hung') drawHung();
    else if (tab === 'search') { drawSearch(); if (found.q && !found.items.length && !found.state) seek(); }
    else {
      clear(body);
      body.append(h('input.input.po-search', { type: 'search', placeholder: tr({ de: 'Titel oder Autor', en: 'Title or author' }), value: q, oninput: (e) => { q = e.target.value; limit = shot; drawCovers(); } }),
        h('label.po-check.po-sharp', h('input', { type: 'checkbox', checked: !!ctx.state.settings.posterSharp, onchange: (e) => { ctx.state.settings.posterSharp = e.target.checked; ctx.api.settings.set({ posterSharp: e.target.checked }); } }), tr({ de: 'Beim Aufhängen dasselbe Cover in höherer Qualität suchen', en: 'Look for the same cover in higher quality when hanging it' })), h('div.po-grid'));
      drawCovers();
    }
  };
  const tabs = h('div.seg.po-tabs', { role: 'tablist' }, [['own', tr({ de: 'Eigene Bilder', en: 'My pictures' })], ['search', tr({ de: 'Poster suchen', en: 'Find posters' })], ['covers', tr({ de: 'Buchcover', en: 'Book covers' })], ['hung', tr({ de: 'An der Wand', en: 'On the walls' })]]
    .map(([k, l]) => h('button', { type: 'button', role: 'tab', dataset: { tab: k }, onclick: () => { tab = k; draw(); } }, l)));
  panel.append(h('div.panel-header', tr({ de: 'Wände gestalten', en: 'Decorate the walls' }), h('span.spacer'), closeBtn(ctx)), tabs, body, file);
  draw();
  return { unmount() { run++; clearTimeout(timer); document.removeEventListener('paste', paste); for (const u of urls) URL.revokeObjectURL(u); }, onKey(e) { if (e.code === 'KeyN' && !e.ctrlKey && !e.metaKey && !e.altKey) { ctx.close(); return true; } return false; } };
}

async function card(container, ctx, id) {
  const po = ctx.posters();
  // "In höherer Qualität suchen": { words, busy, note, before: the picture until then }
  const sharp = { words: null, busy: false, note: '', before: null };
  container.classList.add('poster-side');
  const panel = h('div.panel.poster-card'); container.appendChild(panel);
  const range = (label, min, max, step, value, fmt, apply) => {
    const val = h('span.val', fmt(value));
    const input = h('input.range', { type: 'range', min, max, step, value, 'aria-label': label, oninput: (e) => { const v = parseFloat(e.target.value); val.textContent = fmt(v); apply(v); }, onchange: () => draw() });
    return h('div.setting', h('label', label), h('div.ctl', input, val));
  };
  const draw = () => {
    const p = po.get(id);
    if (!p) { ctx.close(); return; }
    const can = canRestack(po.list, id), stack = (dir) => { po.commit(restack(po.list, id, dir)); draw(); };
    const find = async () => {
      const rec = await picture(p.img).catch(() => null);
      if (!rec || sharp.busy) return;
      sharp.busy = true; sharp.note = tr({ de: 'Suche dasselbe Bild in höherer Qualität …', en: 'Looking for the same picture in higher quality …' }); draw();
      const r = await sharper(ctx, rec, (sharp.words ?? rec.title ?? '').trim());
      sharp.busy = false;
      if (r.ok) { sharp.before = rec; po.swap(rec.id, r.rec); }
      sharp.note = r.ok ? sharpDone(r) : sharpNote(r);
      if (panel.isConnected) draw(); else if (r.ok) ctx.toast?.(sharp.note);
    };
    const btn = (label, on, { off = false, cls = '' } = {}) => h('button.btn.small', { type: 'button', class: cls, disabled: off, onclick: on }, label);
    clear(panel);
    panel.append(
      h('div.panel-header', p.title || tr({ de: 'Bild an der Wand', en: 'Picture on the wall' }), h('span.spacer'), closeBtn(ctx)),
      h('div.panel-body',
        // (the slider runs evenly through the sizes: 12 cm to 4 m)
        range(tr({ de: 'Breite', en: 'Width' }), Math.log(0.12), Math.log(4), 0.01, Math.log(p.w), (v) => `${Math.round(Math.exp(v) * 100)} cm`, (v) => po.update(id, { w: Math.exp(v) })),
        range(tr({ de: 'Drehung', en: 'Angle' }), -180, 180, 1, p.rot, (v) => `${Math.round(v)}°`, (v) => po.update(id, { rot: turn(v) })),
        h('div.po-row', btn('↺ 45°', () => { po.update(id, { rot: nextEighth(p.rot, 1) }); draw(); }), btn(tr({ de: 'Gerade', en: 'Straight' }), () => { po.update(id, { rot: 0 }); draw(); }), btn('↻ 45°', () => { po.update(id, { rot: nextEighth(p.rot, -1) }); draw(); })),
        h('h3.settings-group', tr({ de: 'Überlappung', en: 'Overlap' })),
        h('div.po-row', btn(tr({ de: 'Eins nach vorn', en: 'One forward' }), () => stack(1), { off: !can.up }), btn(tr({ de: 'Eins nach hinten', en: 'One back' }), () => stack(-1), { off: !can.down }),
          btn(tr({ de: 'Ganz nach vorn', en: 'To the front' }), () => stack(Infinity), { off: !can.up }), btn(tr({ de: 'Ganz nach hinten', en: 'To the back' }), () => stack(-Infinity), { off: !can.down })),
        !can.up && !can.down ? h('p.small.muted', tr({ de: 'Kein anderes Bild liegt darüber oder darunter.', en: 'No other picture lies over or under it.' })) : null,
        h('label.po-check', h('input', { type: 'checkbox', checked: p.edge === 'white', onchange: (e) => { po.update(id, { edge: e.target.checked ? 'white' : undefined }); } }), tr({ de: 'Weißer Rand', en: 'White margin' })),
        h('h3.settings-group', tr({ de: 'Bildqualität', en: 'Picture quality' })),
        h('input.input', { type: 'text', value: sharp.words ?? p.title ?? '', disabled: sharp.busy, placeholder: tr({ de: 'Titel des Films oder Buches', en: 'Title of the film or book' }), 'aria-label': tr({ de: 'Titel für die Suche', en: 'Title to search for' }), oninput: (e) => { sharp.words = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') find(); } }),
        h('div.po-row', btn(tr({ de: 'In höherer Qualität suchen', en: 'Search in higher quality' }), find, { off: sharp.busy }),
          sharp.before && !sharp.busy ? btn(tr({ de: 'Rückgängig', en: 'Undo' }), () => { po.swap(p.img, sharp.before); sharp.before = null; sharp.note = ''; draw(); }) : null),
        sharp.note ? h('p.small.muted', { role: 'status' }, sharp.note) : null,
        h('div.po-row.po-end',
          btn(tr({ de: 'Umhängen', en: 'Move' }), () => { ctx.close(); po.lift(id); }, { cls: 'primary' }),
          btn(tr({ de: 'Noch einmal', en: 'Another one' }), async () => { const rec = await picture(p.img); if (rec) { ctx.close(); po.take(rec, { w: p.w }); } }),
          btn(tr({ de: 'Abnehmen', en: 'Take down' }), () => { po.remove(id); ctx.close(); }))),
    );
  };
  draw();
  return { unmount() { container.classList.remove('poster-side'); }, onKey(e) { if (e.key === 'Delete') { po.remove(id); ctx.close(); return true; } return false; } };
}
