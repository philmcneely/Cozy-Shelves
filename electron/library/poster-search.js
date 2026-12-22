// Posters and covers looked up by a title, and the same picture in a higher quality.
//
//   search   a title → pictures at once: film and series posters from the suggestions of IMDb's search box (it also knows
//            the German titles, and names the size of every poster), book covers from Apple Books, Goodreads and Open
//            Library (cover-sources.js). `web` adds the image search engines (web-covers.js), which have small budgets.
//   get      a found picture as it is, in its full size
//   better   a picture in hand (a cover, a poster) → the largest copy that shows the same picture. A copy counts only
//            when its fingerprint is the same (cover-match.js), it has more pixels, and those pixels hold something the
//            picture in hand does not (index-book.js `gain`): a small file blown up is no higher quality.
//
// Only the title typed in or the title and author of the book leave the computer. No Node modules at the top: the
// browser version runs this file too (app/src/web/web-posters.js), with the sources that answer a page (CORS).
'use strict';
const M = require('./cover-match');
const { record, goodreadsImage, goodreadsUrl, parseGoodreads, appleUrl, parseApple, appleArt, olUrl, parseOpenLibrary, amazonCover } = require('./cover-sources');

const FULL_H = 2600;           // a poster larger than this is asked for in this height (no wall shows more)
const COVER_FULL = 1800;       // the stored cover of a book in high quality, at most this tall
const PREVIEW = 330;
const SHOWN = 18;              // pictures of one search
const KEEP = 400;              // found pictures remembered for get()
const LARGER = 1.15;           // a better copy has at least this many times the height …
/**
 * Real detail or only blown up? `gain` (index-book.js detailGain) is the detail lost in the step down to the size in hand,
 * as a share of what the next step of the same kind loses. A sharp picture loses about 1/f with every step by the factor
 * f; one that was blown up loses clearly less in the first (measured on film posters: 1.2 → 0.78 to 0.87, 2 → 0.45 to
 * 0.61, blown up to twice its size 0.31 to 0.41).
 */
const finer = (gain, f) => gain >= 0.95 * f ** -1.1;

// ---------------------------------------------------------------- IMDb ----------------------------------------------
const imdbUrl = (q) => 'https://v3.sg.media-imdb.com/suggestion/x/' + encodeURIComponent(String(q || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 100)) + '.json?includeVideos=0';
/** An IMDb picture in a height ("…_V1_.jpg" is the whole one). */
const imdbImage = (u, h = 0) => (h ? String(u).replace(/\._V1_[^/]*\.jpg$/i, `._V1_QL85_UY${h}_.jpg`) : String(u));
const FILM_KINDS = new Set(['movie', 'tvSeries', 'tvMiniSeries', 'tvMovie', 'tvSpecial', 'short', 'video', 'tvShort']);
/** The films and series of the suggestions that have a poster: [{ title, year, url, preview, width, height, page, source }]. */
function parseImdb(data) {
  const out = [];
  for (const d of Array.isArray(data?.d) ? data.d : []) {
    const i = d.i, u = String(i?.imageUrl || '');
    if (!FILM_KINDS.has(d.qid) || !/^https:\/\/m\.media-amazon\.com\/images\/M\/.+\._V1_\.jpg$/i.test(u)) continue;
    const w = +i.width || 0, h = +i.height || 0;
    // (a still from the film in landscape is no poster)
    if (w && h && w / h > 1.05) continue;
    out.push({ source: 'imdb', title: String(d.l || ''), year: d.y || null, width: w, height: h, url: h > FULL_H ? imdbImage(u, FULL_H) : u, preview: imdbImage(u, h && h < PREVIEW ? 0 : PREVIEW), page: 'https://www.imdb.com/title/' + d.id + '/' });
  }
  return out;
}

// ---------------------------------------------------------------- books ---------------------------------------------
/** The largest form a catalogue has of a picture. */
function largest(url) {
  if (/mzstatic\.com\//.test(url)) return appleArt(url, 10000);           // (Apple answers with the original, never larger)
  if (/\.gr-assets\.com\//.test(url)) return goodreadsImage(url);
  return url;
}
const ofRecord = (r) => (r.cover?.url ? { source: r.source, title: [r.title, r.subtitle].filter(Boolean).join(': '), author: (r.authors || [])[0] || '', year: String(r.year || '').slice(0, 4) || null, width: 0, height: 0, url: largest(r.cover.url), preview: r.cover.preview || r.cover.url, page: r.page || null } : null);

const surnameOf = (a) => { const s = String(a || '').split(/[;&]/)[0].trim(); return s.includes(',') ? s.split(',')[0].trim() : s.split(/\s+/).pop() || ''; };

class PosterSearch {
  /**
   * @param net      cover-sources.js Net (the pauses and budgets of every host)
   * @param decode   (job) → the look at a picture (app/src/core/index-book.js imageJob)
   * @param engines  { search(query) → { answered, cands, blocked, wait }, image(cand) → the original's bytes } | null: the
   *                 image search engines of web-covers.js
   * @param sources  the sources that can be asked: 'imdb', 'apple', 'goodreads', 'openlibrary', 'amazon'
   */
  constructor({ net, decode, engines = null, sources = ['imdb', 'apple', 'goodreads', 'openlibrary', 'amazon'], log = console, network = () => true }) {
    Object.assign(this, { net, decode, engines, sources, log, network });
    this.found = new Map(); this.seq = 0;
  }
  async json(url) { const { status, data } = await this.net.json(url, { maxBytes: 2 << 20, retries: 1 }); if (!(status > 0 && status < 500)) throw new Error('status ' + status); return data; }
  async bytes(url, max = 24 << 20) {
    const r = await this.net.get(url, { timeout: 30000, maxBytes: max, accept: 'image/*', retries: 1 });
    if (!r.ok || !r.buffer || r.buffer.length < 1000 || (r.contentType && !/^image\//i.test(r.contentType))) throw new Error('no picture');
    return r.buffer;
  }

  /** What the catalogues know of a title. { answered, items } (each source on its own: one that is away costs nothing) */
  async catalogues({ q, kind, author = '', lang = 'de', isbn = null }) {
    const has = (s) => this.sources.includes(s), surname = surnameOf(author), jobs = [];
    const both = [q, surname].filter(Boolean).join(' ');
    if (kind !== 'book' && has('imdb')) jobs.push(this.json(imdbUrl(q)).then(parseImdb));
    if (kind !== 'film') {
      if (has('apple')) jobs.push(this.json(appleUrl({ title: q, author: surname, lang })).then((d) => parseApple(d).map(ofRecord)));
      if (has('goodreads')) jobs.push(this.json(goodreadsUrl({ title: both })).then((d) => parseGoodreads(d).map(ofRecord)));
      if (has('openlibrary')) jobs.push(this.json(olUrl({ title: q, author: surname, lang })).then((d) => parseOpenLibrary(d).map(ofRecord)));
      if (isbn && has('amazon')) { const c = amazonCover(isbn); if (c) jobs.push(Promise.resolve([ofRecord(record({ source: 'amazon', title: q, authors: [author], cover: c }))])); }
    }
    const done = await Promise.allSettled(jobs);
    const lists = done.filter((r) => r.status === 'fulfilled').map((r) => r.value.filter(Boolean));
    for (const r of done) if (r.status === 'rejected') this.log.warn?.('[posters] ' + (r.reason?.code || r.reason?.message || r.reason));
    // in turn, the first of every source, then the second …
    const items = [], seen = new Set();
    for (let i = 0; lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && !seen.has(l[i].url)) { seen.add(l[i].url); items.push(l[i]); }
    return { answered: lists.length > 0, items };
  }

  /** The previews of found pictures: loaded, looked at (no blank picture, none twice) and remembered. */
  async look(items, have = []) {
    const out = [];
    await Promise.all(items.map(async (it, i) => {
      try {
        const d = await this.decode({ bytes: await this.bytes(it.preview, 4 << 20), grid: true, preview: 260, stats: true });
        if (!d?.ok || !d.preview || ['blank', 'uniform'].includes(M.weakKind(d.stats))) return;
        out.push({ ...it, i, fp: M.fingerprint(d.grid, d.aspect), thumb: d.preview });
      } catch (e) { this.log.warn?.('[posters] preview', e?.code || e?.message); }
    }));
    return this.#distinct(out.sort((a, b) => a.i - b.i), have);
  }
  #distinct(list, have = []) {
    const keep = [];
    for (const it of list) {
      const same = [...have, ...keep].find((x) => M.samePicture(x.fp, it.fp));
      if (!same) keep.push(it);
      // of two copies in one search the larger one stays, in the place of the first
      else if (keep.includes(same) && it.height > same.height && same.height) keep[keep.indexOf(same)] = it;
    }
    return keep;
  }
  #offer(it) {
    const key = 'q' + ++this.seq;
    this.found.set(key, it);
    while (this.found.size > KEEP) this.found.delete(this.found.keys().next().value);
    return { key, preview: it.thumb, title: it.title, year: it.year || null, author: it.author || '', width: it.width || 0, height: it.height || 0, source: it.source, site: it.site || '', page: it.page || null };
  }

  /**
   * The pictures of a title. kind 'film' | 'book' | '' (both); `web`: the image search engines instead of the
   * catalogues; `not`: keys already shown. { ok, items, state: 'done' | 'none' | 'offline' | 'busy' | 'wait' | 'off', wait }
   */
  async search({ q, kind = '', lang = 'de', web = false, not = [] } = {}) {
    q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (q.length < 2) return { ok: true, items: [], state: 'none' };
    if (!this.network()) return { ok: false, items: [], state: 'offline' };
    const have = not.map((k) => this.found.get(k)).filter(Boolean);
    if (web) {
      if (!this.engines) return { ok: true, items: [], state: 'off' };
      const r = await this.engines.search(webQuery(q, kind, lang));
      if (!r.answered) return { ok: true, items: [], state: r.state || 'offline', wait: r.wait || 0 };
      const list = r.cands.filter((c) => c.preview && c.fp && M.downloadable(c) && c.aspect > 0.4 && c.aspect < 1.1)
        .map((c) => ({ source: 'web', site: c.site, title: c.title, year: null, width: c.width, height: c.height, page: c.url, fp: c.fp, thumb: c.preview, cand: c }));
      const items = this.#distinct(list, have).slice(0, SHOWN).map((x) => this.#offer(x));
      return { ok: true, items, state: items.length ? 'done' : 'none' };
    }
    const r = await this.catalogues({ q, kind, lang });
    if (!r.answered) return { ok: false, items: [], state: 'offline' };
    const items = (await this.look(r.items.slice(0, SHOWN))).map((x) => this.#offer(x));
    return { ok: true, items, state: items.length ? 'done' : 'none' };
  }
  /** A found picture in its full size: { ok, bytes, title, year, page, source }. */
  async get(key) {
    const it = this.found.get(key);
    if (!it) return { ok: false, error: 'stale' };
    try {
      const bytes = it.cand ? await this.engines.image(it.cand) : await this.bytes(it.url);
      if (!bytes) return { ok: false, error: 'download' };
      return { ok: true, bytes, title: it.title, year: it.year || null, author: it.author || '', page: it.page || null, source: it.source, site: it.site || '' };
    } catch (e) { return { ok: false, error: e?.code || 'download' }; }
  }

  /**
   * The same picture, larger. `bytes` the picture in hand, `title`, `author`, `isbn`, `kind`, `lang` what it is;
   * `jpeg` also returns it as a cover of at most this height. { ok, bytes, width, height, from: { width, height }, look,
   * url, page, source, site } or { ok: false, state: 'best' (only copies that are no better) | 'none' | 'offline' |
   * 'undecodable' | 'busy' | 'wait', wait, from }.
   */
  async better({ bytes, title = '', author = '', isbn = null, kind = '', lang = 'de', jpeg = 0 } = {}) {
    const mine = await this.decode({ bytes, grid: true, stats: true });
    if (!mine?.ok || !mine.grid) return { ok: false, state: 'undecodable' };
    const fp = M.fingerprint(mine.grid, mine.aspect), h0 = mine.boxHeight || mine.height, from = { width: Math.round(h0 * mine.aspect), height: h0 };
    if (!this.network()) return { ok: false, state: 'offline', from };
    const q = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (q.length < 2) return { ok: false, state: 'none', from };
    let same = 0;
    /** The largest of `list` (copies of the picture by their previews) that keeps its promise. */
    const take = async (list) => {
      let best = null;
      for (const c of list.sort((a, b) => (b.height || 1e4) - (a.height || 1e4)).slice(0, 5)) {
        if (c.height && c.height < h0 * LARGER) continue;
        if (best && c.height && c.height <= best.height) break;
        try {
          const buf = c.cand ? await this.engines.image(c.cand) : await this.bytes(c.url);
          if (!buf) continue;
          const d = await this.decode({ bytes: buf, grid: true, stats: true, gain: h0, ...(jpeg ? { jpeg } : {}) });
          if (!d?.ok || !M.verifyDownload(fp, M.fingerprint(d.grid, d.aspect))) continue;
          const h = d.boxHeight || d.height;
          if (h < h0 * LARGER || !finer(d.gain, h / h0) || (best && h <= best.height)) continue;
          best = { ok: true, bytes: buf, look: d, width: Math.round(h * d.aspect), height: h, from, url: c.url || c.cand?.image || null, page: c.page || null, source: c.source, site: c.site || '' };
          if (h >= FULL_H * 0.9) break;
        } catch (e) { this.log.warn?.('[posters] copy', e?.code || e?.message); }
      }
      return best;
    };
    const r = await this.catalogues({ q, kind, author, lang, isbn });
    const copies = (await Promise.all(r.items.slice(0, 24).map(async (it) => {
      try {
        const d = await this.decode({ bytes: await this.bytes(it.preview, 4 << 20), grid: true });
        return d?.ok && M.samePicture(fp, M.fingerprint(d.grid, d.aspect)) ? it : null;
      } catch { return null; }
    }))).filter(Boolean);
    same += copies.length;
    let best = await take(copies), state = r.answered ? null : 'offline', wait = 0;
    // the catalogues have no larger one: the image search engines, when one is free
    if (!best && this.engines) {
      const w = await this.engines.search(webQuery([q, surnameOf(author)].filter(Boolean).join(' '), kind, lang));
      if (w.answered) {
        const list = w.cands.filter((c) => c.fp && M.downloadable(c) && M.samePicture(fp, c.fp));
        same += list.length; state = null;
        best = await take(list.map((c) => ({ source: 'web', site: c.site, page: c.url, height: c.height, cand: c })));
      } else if (!same) { state = w.state && w.state !== 'off' ? w.state : state; wait = w.wait || 0; }
    }
    return best || { ok: false, state: state || (same ? 'best' : 'none'), wait, from };
  }
}
/** The question for an image search engine: the title and the word for what is looked for. */
function webQuery(q, kind, lang) {
  const de = lang === 'de', word = kind === 'film' ? (de ? 'Filmplakat' : 'movie poster') : kind === 'book' ? (de ? 'Buch Cover' : 'book cover') : (de ? 'Plakat' : 'poster');
  return { q: `${q} ${word}`, lang: de ? 'de' : 'en', region: de ? 'de-de' : 'us-en', title: q, author: '', titleWords: M.words ? M.words(q) : q.toLowerCase().split(/\s+/), authorWords: [] };
}

module.exports = { PosterSearch, parseImdb, imdbUrl, imdbImage, largest, webQuery, finer, LARGER, FULL_H, COVER_FULL };
