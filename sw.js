// word5 service worker. BUILD is stamped by scripts/publish-pages.js on every
// deploy, so each deploy gets a fresh cache and old caches are deleted.
// A new worker does NOT take over by itself: it waits until the player taps "update"
// (core/shell.js), which posts {type:'skipWaiting'}. Same method as Crappy Bird.
const BUILD = '897b990d19';
const CACHE = 'word5-' + BUILD;
const SHELL = ['./', 'core/step.js', 'core/mind.js', 'core/mindgame.js', 'mind5/', 'puzzles/mind5/index.json', 'icons/games/mind5.svg', 'core/stepgame.js', 'step5/', 'puzzles/step5/index.json', 'icons/games/step5.svg', 'index.html', 'games.json', 'manifest.webmanifest', 'core/clock.js', 'core/stats.js', 'core/marks.js', 'core/grid.js', 'core/gridgame.js', 'core/remarks.js', 'core/line.js', 'core/seed.js', 'core/pile.js', 'core/pilegame.js', 'core/cram.js', 'core/cramgame.js', 'icons/share-qr.svg', 'core/hive.js', 'core/hivegame.js', 'hive5/', 'puzzles/hive5/index.json', 'icons/games/hive5.svg', 'cram5/', 'puzzles/cram5/index.json', 'icons/games/cram5.svg', 'pile5/', 'puzzles/pile5/index.json', 'icons/games/pile5.svg', 'core/drop.js', 'core/dropgame.js', 'drop5/', 'puzzles/drop5/index.json', 'icons/games/drop5.svg', 'core/linegame.js', 'line5/', 'puzzles/line5/index.json', 'icons/games/line5.svg', 'grid5/', 'plan5/', 'puzzles/grid5/index.json', 'puzzles/plan5/index.json', 'icons/games/grid5.svg', 'icons/games/plan5.svg', 'core/swap.js', 'core/swapgame.js', 'hash5/', 'mesh5/', 'puzzles/hash5/index.json', 'puzzles/mesh5/index.json', 'icons/games/hash5.svg', 'icons/games/mesh5.svg', 'core/archive.js', 'core/backup.js', 'core/wordcheck.js', 'core/shell.js', 'clue5/clue5.js', 'puzzles/clue5/index.json',
  'core/word5.css', 'brand/pagewallpaper.jpg', 'brand/logo-small.png', 'icons/games/clue5.svg', 'brand/brand.css', 'clue5/', 'dict/allowed-v1.txt', 'dict/answers-v1.r13.txt', 'dict/excluded-v1.r13.txt', 'dict/NOTICE.txt', 'icons/icon-192.png', 'icons/word5-tile.svg', 'icons/icon-512.png', 'icons/icon-32.png'];

// Every puzzle month of every game is stored too (they are small), so an installed app can start and
// carry on with no connection at all. Each game's index.json gives its first and last month. A month that
// cannot be fetched is skipped, never a reason to fail the install.
const GAMES = ['clue5', 'hash5', 'mesh5', 'grid5', 'plan5', 'line5', 'drop5', 'pile5', 'cram5', 'hive5', 'step5', 'mind5'];
function monthsOf(ix) {
  const out = []; let y = +ix.start.slice(0, 4), m = +ix.start.slice(5, 7);
  const ey = +ix.through.slice(0, 4), em = +ix.through.slice(5, 7);
  while (y < ey || (y === ey && m <= em)) { out.push(y + '-' + String(m).padStart(2, '0')); if (++m > 12) { m = 1; y++; } }
  return out;
}
// onlyMissing: when asked again later (the top-up adds months without a new deploy), fetch only what is not stored yet.
async function precachePuzzles(onlyMissing) {
  const c = await caches.open(CACHE);
  await Promise.all(GAMES.map(async g => {
    try {
      const r = await fetch('puzzles/' + g + '/index.json', { cache: 'reload' });
      if (!r.ok) return;
      await c.put('puzzles/' + g + '/index.json', r.clone());
      const months = monthsOf(await r.json());
      await Promise.all(months.map(async mo => {
        const url = 'puzzles/' + g + '/' + mo + '.json';
        if (onlyMissing && await c.match(url)) return;
        try { const f = await fetch(url, { cache: 'reload' }); if (f.ok) await c.put(url, f); } catch (e) {}
      }));
    } catch (e) {}
  }));
}
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => precachePuzzles(false)));
});
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'skipWaiting') self.skipWaiting();
  if (e.data && e.data.type === 'precache') e.waitUntil(precachePuzzles(true));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('word5-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first, fall back to cache: a deploy shows up straight away when online, and everything still
// works offline. 'no-cache' makes the browser ask the server whether a file has changed; without it
// GitHub Pages' 10-minute cache lifetime could serve the old one.
// On a bad connection (wifi with no internet, a dead zone) a request can hang instead of failing, so
// after SLOW_MS the stored copy is used if there is one, and the late network reply still refreshes the
// store for next time. With no stored copy it keeps waiting for the network. Once one request has timed
// out, later ones are answered from the store at once for SLOW_FOR ms (the page makes many in a row, and
// waiting 3 s on each would add up to a long freeze), while the network is still tried in the background.
const SLOW_MS = 3000, SLOW_FOR = 60000;
let slowUntil = 0;
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const sameOrigin = new URL(req.url).origin === location.origin;
  const stored = () => caches.match(req, { ignoreSearch: true });
  const network = () => fetch(req, { cache: 'no-cache' }).then(r => {
    if (r.ok && sameOrigin) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  });
  e.respondWith((async () => {
    if (Date.now() < slowUntil) {
      const c = await stored();
      if (c) { e.waitUntil(network().then(() => { slowUntil = 0; }, () => {})); return c; }
    }
    return new Promise(resolve => {
      let done = false;
      const answer = r => { if (!done) { done = true; resolve(r); } };
      const timer = setTimeout(() => { stored().then(c => { if (c) { slowUntil = Date.now() + SLOW_FOR; answer(c); } }); }, SLOW_MS);
      network().then(r => { clearTimeout(timer); if (!done) slowUntil = 0; answer(r); })
        .catch(() => { clearTimeout(timer); stored().then(c => answer(c || Response.error())); });
    });
  })());
});
