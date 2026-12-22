// Posters by title and the same picture in a higher quality (poster-search.js), on a made-up network and decoder:
// a picture is the text "pic:<name>:<height>[:blown]". node electron/library/test-posters.js
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { PosterSearch, parseImdb, imdbUrl, imdbImage, largest, webQuery, finer } = require('./poster-search');
const { Net } = require('./cover-sources');
const { WebCovers } = require('./web-covers');
const { Library } = require('./library');

let failed = 0;
const test = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.error('FAIL ' + name + '\n' + (e.stack || e)); } };
const quiet = { log() {}, warn() {} };
const pic = (name, h, blown) => Buffer.concat([Buffer.from(`pic:${name}:${h}${blown ? ':blown' : ''}`), Buffer.alloc(3000)]);
/** A grid of its own for every name: coarse patches, so that two names are never the same picture. */
const gridOf = (name) => {
  let s = 7; for (const c of name) s = (Math.imul(s, 31) + c.charCodeAt(0)) >>> 0;
  const cell = Array.from({ length: 64 }, () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return [s >>> 24, (s >>> 16) & 255, (s >>> 8) & 255]; });
  const g = new Uint8Array(32 * 32 * 3);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) g.set(cell[(y >> 2) * 8 + (x >> 2)], (y * 32 + x) * 3);
  return g;
};
const decode = async (job) => {
  const m = /^pic:([\w-]+):(\d+)(:blown)?/.exec(Buffer.from(job.bytes || '').toString('latin1'));
  if (!m) return { ok: false, error: 'undecodable' };
  const height = +m[2], out = { ok: true, width: Math.round(height * 0.67), height, boxHeight: height, aspect: 0.67, grid: gridOf(m[1]), preview: 'data:image/jpeg;base64,AA', stats: { w: 100, h: 150, ink: 0.4, strong: 0.1, filled: 0.5, lumaStd: 60, bgLuma: 120, bgSat: 40 } };
  if (job.gain) out.gain = m[3] ? 0.1 : 0.9;
  if (job.jpeg) { const h = Math.min(job.jpeg, height); Object.assign(out, { jpeg: 'data:image/jpeg;base64,' + Buffer.from('JPEG ' + m[1] + ' ' + h).toString('base64'), color: '#336699', jpegWidth: Math.round(h * 0.67), jpegHeight: h }); }
  return out;
};
const M = 'https://m.media-amazon.com/images/M/';
const film = (id, l, y, w, h, qid = 'movie') => ({ id, l, y, qid, i: { width: w, height: h, imageUrl: `${M}${l.replace(/\W/g, '')}@._V1_.jpg` } });
/** The network: answers(url) → an object (JSON), a Buffer (a picture) or null (404). */
const network = (answers, log = []) => Object.assign(async (url) => {
  log.push(url);
  const a = answers(url);
  if (a instanceof Error) throw a;
  if (a == null) return { ok: false, status: 404, contentType: '', buffer: Buffer.alloc(0) };
  return Buffer.isBuffer(a) ? { ok: true, status: 200, contentType: 'image/jpeg', buffer: a } : { ok: true, status: 200, contentType: 'application/json', buffer: Buffer.from(JSON.stringify(a)) };
}, { log });
const make = (fetch, more = {}) => new PosterSearch({ net: new Net({ fetch, log: quiet, pace: 0, pause: 0 }), decode, log: quiet, ...more });

(async () => {
  await test('IMDb: films and series with a poster, no people, games or stills', () => {
    const list = parseImdb({ d: [film('tt1', 'Metropolis', 1927, 559, 826), film('tt2', 'Huge', 2000, 3000, 4500), { id: 'nm1', l: 'Somebody', i: { imageUrl: M + 'x._V1_.jpg', width: 100, height: 200 } },
      film('tt3', 'Still', 2001, 1600, 900), { id: 'tt4', l: 'No picture', qid: 'movie' }, film('tt5', 'Game', 2002, 500, 700, 'videoGame'), { ...film('tt6', 'Elsewhere', 2003, 500, 700), i: { width: 500, height: 700, imageUrl: 'https://evil.example/a._V1_.jpg' } }] });
    assert.deepStrictEqual(list.map((x) => x.title), ['Metropolis', 'Huge']);
    assert.strictEqual(list[0].url, M + 'Metropolis@._V1_.jpg');
    assert.strictEqual(list[1].url, M + 'Huge@._V1_QL85_UY2600_.jpg');
    assert.strictEqual(list[0].preview, M + 'Metropolis@._V1_QL85_UY330_.jpg');
    assert.deepStrictEqual(parseImdb(null), []);
    assert.strictEqual(imdbUrl('  Das  Boot / 1 '), 'https://v3.sg.media-imdb.com/suggestion/x/das%20boot%20%2F%201.json?includeVideos=0');
    assert.strictEqual(imdbImage('a._V1_.jpg'), 'a._V1_.jpg');
  });
  await test('the largest form of a catalogue picture, the words for an image search', () => {
    assert.strictEqual(largest('https://is1-ssl.mzstatic.com/a/b.jpg/900x900bb.jpg'), 'https://is1-ssl.mzstatic.com/a/b.jpg/10000x10000bb.jpg');
    assert.strictEqual(largest('https://i.gr-assets.com/books/1._SX50_.jpg'), 'https://i.gr-assets.com/books/1.jpg');
    assert.strictEqual(webQuery('Das Boot', 'film', 'de').q, 'Das Boot Filmplakat');
    assert.strictEqual(webQuery('Jaws', 'film', 'en').q, 'Jaws movie poster');
  });
  await test('real detail or blown up (measured pictures)', () => {
    for (const [r, f] of [[0.82, 1.2], [0.78, 1.22], [0.57, 1.67], [0.45, 2], [0.61, 2], [0.35, 3.75]]) assert(finer(r, f), `${r} at ${f}`);
    for (const [r, f] of [[0.57, 1.4], [0.58, 1.4], [0.41, 2], [0.34, 2], [0.31, 2], [0.25, 2.35]]) assert(!finer(r, f), `${r} at ${f}`);
  });
  await test('a film: every poster once, the full picture on request, only the title is sent', async () => {
    const f = network((u) => (/suggestion/.test(u) ? { d: [film('tt1', 'Metropolis', 1927, 559, 826), film('tt2', 'Metropolis2', 2001, 770, 1073), film('tt3', 'Broken', 2002, 700, 1000)] }
      : /Broken/.test(u) ? null : /Metropolis2?@/.test(u) ? pic(/Metropolis2/.test(u) ? 'b' : 'a', /UY330/.test(u) ? 330 : 826) : null));
    const ps = make(f), r = await ps.search({ q: ' Metropolis ', kind: 'film' });
    assert.strictEqual(r.state, 'done');
    assert.deepStrictEqual(r.items.map((x) => [x.title, x.width, x.height, x.source]), [['Metropolis', 559, 826, 'imdb'], ['Metropolis2', 770, 1073, 'imdb']]);
    assert(!('url' in r.items[0]) && !('fp' in r.items[0]));
    const g = await ps.get(r.items[0].key);
    assert(g.ok && g.bytes.toString('latin1').startsWith('pic:a:826'));
    assert.strictEqual((await ps.get('nope')).error, 'stale');
    assert(f.log.every((u) => /^https:\/\/(v3\.sg\.media-imdb|m\.media-amazon)\.com\//.test(u)));
  });
  await test('nothing found, no answer, no title', async () => {
    assert.strictEqual((await make(network(() => ({ d: [] }))).search({ q: 'xyz', kind: 'film' })).state, 'none');
    assert.strictEqual((await make(network(() => new Error('net::ERR_INTERNET_DISCONNECTED'))).search({ q: 'xyz', kind: 'film' })).state, 'offline');
    assert.strictEqual((await make(network(() => null), { network: () => false }).search({ q: 'xyz' })).state, 'offline');
    const f = network(() => null); await make(f).search({ q: ' a ' }); assert.strictEqual(f.log.length, 0);
  });
  const ask = (size, { blown = false, name = 'a' } = {}) => network((u) => (/suggestion/.test(u) ? { d: [film('tt9', 'Other', 1990, 1500, 2200), film('tt1', 'Metropolis', 1927, Math.round(size * 0.67), size)] } : /Other/.test(u) ? pic('other', /UY330/.test(u) ? 330 : 2200) : pic(name, /UY330/.test(u) ? 330 : size, blown)));
  await test('the same picture larger; never another one, never a blown up one, never a smaller one', async () => {
    const mine = pic('a', 500);
    const r = await make(ask(1200)).better({ bytes: mine, title: 'Metropolis', kind: 'film' });
    assert(r.ok, r.state); assert.strictEqual(r.height, 1200); assert.deepStrictEqual(r.from, { width: 335, height: 500 });
    assert.strictEqual((await make(ask(1200, { blown: true })).better({ bytes: mine, title: 'Metropolis', kind: 'film' })).state, 'best');
    assert.strictEqual((await make(ask(520)).better({ bytes: mine, title: 'Metropolis', kind: 'film' })).state, 'best');
    assert.strictEqual((await make(ask(1200, { name: 'c' })).better({ bytes: mine, title: 'Metropolis', kind: 'film' })).state, 'none');
    assert.strictEqual((await make(ask(1200)).better({ bytes: Buffer.from('x'), title: 'Metropolis' })).state, 'undecodable');
    assert.strictEqual((await make(ask(1200)).better({ bytes: mine, title: '' })).state, 'none');
  });
  await test('the image search helps when the catalogues have none, and says when it cannot', async () => {
    const M2 = require('./cover-match'), g = gridOf('a'), fp = M2.fingerprint(g, 0.67);
    const cand = { preview: 'data:,', fp, aspect: 0.67, width: 1340, height: 2000, site: 'plakate.example', url: 'https://plakate.example/1', image: 'https://plakate.example/1.jpg', title: 'Metropolis' };
    const none = network(() => ({ d: [] }));
    const r = await make(none, { engines: { search: async () => ({ answered: true, cands: [cand] }), image: async () => pic('a', 2000) } }).better({ bytes: pic('a', 500), title: 'Metropolis', kind: 'film' });
    assert(r.ok, r.state); assert.strictEqual(r.site, 'plakate.example');
    const w = await make(none, { engines: { search: async () => ({ answered: false, state: 'wait', wait: 5000 }) } }).better({ bytes: pic('a', 500), title: 'Metropolis', kind: 'film' });
    assert.deepStrictEqual([w.ok, w.state, w.wait], [false, 'wait', 5000]);
  });
  await test('a book: the sharper copy becomes the cover, "Rückgängig" brings the old one back', async () => {
    const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-posters-'));
    try {
      const data = { folders: [], webCovers: true }, settings = { data, get: (k) => (k ? data[k] : data) };
      fs.mkdirSync(path.join(ud, 'covers'));
      const lib = new Library({ userData: ud, settings, emit: () => {}, getIndexer: () => null });
      lib.books.m = { id: 'm', path: '/b/m.epub', relPath: 'm.epub', folder: '/b', format: 'epub', title: 'Der Schimmelreiter', author: 'Theodor Storm', language: 'de', indexed: true, hasCover: true, coverColor: '#111111', bookmarks: [], annotations: [], positions: [] };
      fs.writeFileSync(lib.coverPath('m'), pic('a', 500));
      const art = 'https://is1-ssl.mzstatic.com/x/a.jpg/100x100bb.jpg';
      const f = network((u) => (/itunes\.apple/.test(u) ? { results: [{ kind: 'ebook', trackId: 1, trackName: 'Der Schimmelreiter', artistName: 'Theodor Storm', artworkUrl100: art }] } : /mzstatic/.test(u) ? pic('a', /200x200/.test(u) ? 200 : 2400) : /goodreads/.test(u) ? [] : null));
      const wc = new WebCovers({ library: lib, settings, userData: ud, decode, fetch: f, pause: 0, pace: 0, gap: 0, log: quiet });
      const r = await wc.sharperCover('m');
      assert(r.ok, r.state); assert.deepStrictEqual([r.from.height, r.to.height], [500, 1800]);
      assert.strictEqual(fs.readFileSync(lib.coverPath('m'), 'utf8'), 'JPEG a 1800');
      assert.strictEqual(lib.books.m.coverSource, 'web'); assert.strictEqual(lib.books.m.coverChoice, 'web');
      const u = wc.undoSharper('m');
      assert(u.ok); assert(fs.readFileSync(lib.coverPath('m'), 'latin1').startsWith('pic:a:500'));
      assert.strictEqual(lib.books.m.coverSource, undefined); assert.strictEqual(lib.books.m.coverColor, '#111111');
      assert(!fs.existsSync(lib.coverBackupPath('m')));
      assert.strictEqual(wc.undoSharper('m').ok, false);
      wc.stopped = true;
    } finally { fs.rmSync(ud, { recursive: true, force: true }); }
  });
  console.log(failed ? `${failed} failed` : 'all ok');
  process.exit(failed ? 1 : 0);
})();
