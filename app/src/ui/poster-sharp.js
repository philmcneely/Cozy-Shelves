// "In höherer Qualität suchen" for a picture on the wall or in the hand: the same picture, larger, takes its place
// (electron/library/poster-search.js better). Only the title goes out, with the author for a book.
import { tr, getLanguage as lang } from '../core/i18n.js';
import { addPicture } from '../core/poster-store.js';

const T = (de, en, v) => tr({ de, en }, v);
const NAMES = { imdb: 'IMDb', apple: 'Apple Books', goodreads: 'Goodreads', openlibrary: 'Open Library', amazon: 'Amazon' };
export const sourceLabel = (it) => NAMES[it.source] || it.site || T('aus dem Web', 'from the web');

/** Why there is no better one, in a sentence; `r` is an answer { state, wait, from }. */
export function sharpNote(r) {
  const n = Math.max(1, Math.ceil((r?.wait || 0) / 60000)), size = r?.from ? `${r.from.width} × ${r.from.height}` : '';
  return {
    best: T('Eine schärfere Fassung gibt es nicht, dieses Bild ist schon die beste ({s} Pixel).', 'There is no sharper version, this picture is already the best one ({s} pixels).', { s: size }),
    offline: T('Keine Verbindung zur Suche.', 'No connection to the search.'),
    busy: T('Die Bildersuche nimmt gerade keine Anfragen an. Später noch einmal versuchen.', 'The image search is not taking requests right now. Try again later.'),
    wait: T('Die Bildersuche ist in etwa {n} Minuten wieder möglich.', 'The image search is possible again in about {n} minutes.', { n }),
    undecodable: T('Dieses Bild ließ sich nicht lesen.', 'This picture could not be read.'),
  }[r?.state] || T('Dasselbe Bild wurde nirgends größer gefunden.', 'The same picture was not found anywhere in a larger size.');
}
export const sharpDone = (r) => T('Schärferes Bild übernommen: {a} → {b} Pixel', 'Sharper picture applied: {a} → {b} pixels', { a: `${r.from.width} × ${r.from.height}`, b: `${r.to.width} × ${r.to.height}` });

/** The sharper copy of a stored picture: { ok, rec, from, to } or { ok: false, state, wait, from }. `title`: other words to search with. */
export async function sharper(ctx, rec, title = rec.title) {
  const book = rec.bookId ? ctx.state.library.books.find((b) => b.id === rec.bookId) : null;
  try {
    const bytes = new Uint8Array(await rec.blob.arrayBuffer());
    const r = await ctx.api.invoke('posters:better', { bytes, title, kind: book ? 'book' : rec.kind || '', author: book?.author || '', isbn: book?.isbn || null, lang: String(book?.language || lang()).slice(0, 2) });
    if (!r?.ok) return r || { ok: false, state: 'offline' };
    const fine = await addPicture(new Blob([r.bytes], { type: 'image/jpeg' }), { title: rec.title, bookId: rec.bookId, kind: rec.kind });
    return { ok: true, rec: fine, from: { width: rec.w, height: rec.h }, to: { width: fine.w, height: fine.h } };
  } catch (e) { console.warn('[posters] sharper', e?.message || e); return { ok: false, state: 'offline' }; }
}
/** With the setting on: a cover taken into the hand is looked up in the background and gets finer by itself. */
export async function sharpenInHand(ctx, rec) {
  if (!ctx.state.settings.posterSharp || !rec.bookId) return;
  const r = await sharper(ctx, rec);
  if (r.ok) { ctx.posters().swap(rec.id, r.rec); ctx.toast?.(sharpDone(r)); }
}
