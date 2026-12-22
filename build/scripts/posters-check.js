// "Wände gestalten" with the poster search, against the real sources (IMDb's suggestions, the book catalogues):
//   a film typed in shows its posters, a click takes one into the hand in full size; a hung small cover and the cover of
//   a book become the same picture in a higher quality, "Rückgängig" brings the old one back.
//   COZYSHELVES_BOOKS="<library with one book that has a small cover>|structured" COZYSHELVES_USERDATA=<fresh folder>
//   COZYSHELVES_COVERS_LIVE=1 node build/screenshot.js posters-check
module.exports = async ({ page, shot, sleep }) => {
  let bad = 0;
  const check = (name, ok, detail) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); };
  page.on('pageerror', (e) => check('no error in the page', false, e.message));
  const wait = (fn, arg, ms = 90000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 300 }).then(() => true, () => false);
  await wait(() => window.__app?.state.library.books.some((b) => b.indexed && b.hasCover), null, 240000);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await ev(() => { __app.closeAllPanels?.(); __app.state.settings.webCovers = false; return window.api.settings.set({ webCovers: false, graphics: { ...__app.state.settings.graphics, quality: 'low' } }); });

  await ev(() => __app.openPanel('posters', { tab: 'search', kind: 'film', q: '' }));
  await wait(() => document.querySelector('.po-find input'));
  await page.fill('.po-find input', 'Metropolis');
  const t0 = Date.now();
  check('posters of a film appear while typing', await wait(() => document.querySelectorAll('.posters-panel .po-tile').length > 2, null, 90000), (Date.now() - t0) + ' ms');
  // the search by itself (with software rendering the picture of the room takes most of the time above)
  console.log('search', await ev(async () => { const t = performance.now(), r = await window.api.invoke('posters:search', { q: 'Nosferatu', kind: 'film' }); return [r.state, r.items.length, Math.round(performance.now() - t) + ' ms']; }));
  await sleep(500); await shot('posters-film');
  await ev(() => document.querySelector('.posters-panel .po-pic').click());
  check('a click takes the full picture into the hand', await wait(() => __app.world.posters.carry?.poster.title && __app.world.posters.ghost?.material.map, null, 60000), await ev(() => __app.world.posters.carry?.poster));
  await ev(() => __app.world.posters.cancel());

  await ev(() => __app.openPanel('posters', { tab: 'search', kind: 'book', q: 'Faust Goethe' }));
  check('covers of a book', await wait(() => document.querySelectorAll('.posters-panel .po-tile').length > 2, null, 40000));
  await sleep(500); await shot('posters-book');
  await ev(() => __app.closeAllPanels());

  // a small cover on the wall gets finer
  const id = await ev(() => __app.state.library.books.find((b) => b.hasCover).id);
  await ev(() => __app.openPanel('posters', { tab: 'covers' }));
  await wait(() => document.querySelector('.posters-panel .po-pic')); await sleep(800); await shot('posters-covers');
  await ev(() => document.querySelector('.posters-panel .po-pic').click());
  await wait(() => __app.world.posters.carry);
  await ev(() => { const po = __app.world.posters, c = po.carry.poster, w = [...po.walls.values()].find((x) => x.spec.len > 4); po.cancel(); po.commit([{ ...c, wall: w.spec.id, u: w.spec.len / 2, y: 1.7 }]); });
  const pid = await ev(() => __app.world.posters.list[0]?.id);
  await ev((p) => __app.openPanel('posters', { edit: p }), pid);
  const before = await ev(() => ({ ...__app.world.posters.list[0] }));
  const press = (sel, re) => ev(([s, r]) => [...document.querySelectorAll(s)].find((b) => new RegExp(r).test(b.textContent))?.click(), [sel, re]);
  await wait(() => document.querySelector('.poster-card')); await press('.poster-card button', 'höherer Qualität|higher quality');
  check('the hung cover gets finer', await wait((img) => __app.world.posters.list[0].img !== img, before.img, 90000), await ev(() => document.querySelector('.poster-card [role=status]')?.textContent));
  await sleep(500); await shot('posters-card');
  await press('.poster-card button', 'Rückgängig|Undo');
  check('and back', await wait((img) => __app.world.posters.list[0].img === img, before.img, 5000));
  await ev(() => __app.closeAllPanels());

  // the cover of the book itself
  const size = () => ev(async (b) => { const i = new Image(); i.src = `cover://${b}/${b}.jpg?${Math.random()}`; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, id);
  const s0 = await size();
  await ev((b) => __app.openPanel('bookinfo', { id: b }), id);
  await wait(() => document.querySelector('.rd-bi-cover-tools')); await press('.rd-bi-cover-tools button', 'höherer Qualität|higher quality');
  await wait(() => /→|>|\./.test(document.querySelector('.rd-bi-cover-tools [role=status]')?.textContent || '') && !/…/.test(document.querySelector('.rd-bi-cover-tools [role=status]').textContent), null, 90000);
  const s1 = await size();
  check('the cover of the book gets finer', s1[1] > s0[1] * 1.15, [s0, s1]);
  await sleep(700); await shot('posters-bookinfo');
  await press('.rd-bi-cover-tools button', 'Rückgängig|Undo'); await sleep(1500);
  check('and back', (await size())[1] === s0[1], await size());
  console.log(bad ? bad + ' FAILED' : 'ALL PASSED');
};
