// word5 service worker. BUILD is stamped by scripts/publish-pages.js on every
// deploy, so each deploy gets a fresh cache and old caches are deleted.
// A new worker does NOT take over by itself: it waits until the player taps "update"
// (core/shell.js), which posts {type:'skipWaiting'}. Same method as Crappy Bird.
const BUILD = 'a513df8b45';
const CACHE = 'word5-' + BUILD;
const SHELL = ['./', 'index.html', 'games.json', 'manifest.webmanifest', 'core/clock.js', 'core/stats.js', 'core/marks.js', 'core/grid.js', 'core/gridgame.js', 'core/remarks.js', 'core/line.js', 'core/seed.js', 'core/pile.js', 'core/pilegame.js', 'core/cram.js', 'core/cramgame.js', 'icons/share-qr.svg', 'core/hive.js', 'core/hivegame.js', 'hive5/', 'puzzles/hive5/index.json', 'icons/games/hive5.svg', 'cram5/', 'puzzles/cram5/index.json', 'icons/games/cram5.svg', 'pile5/', 'puzzles/pile5/index.json', 'icons/games/pile5.svg', 'core/drop.js', 'core/dropgame.js', 'drop5/', 'puzzles/drop5/index.json', 'icons/games/drop5.svg', 'core/linegame.js', 'line5/', 'puzzles/line5/index.json', 'icons/games/line5.svg', 'grid5/', 'plan5/', 'puzzles/grid5/index.json', 'puzzles/plan5/index.json', 'icons/games/grid5.svg', 'icons/games/plan5.svg', 'core/swap.js', 'core/swapgame.js', 'hash5/', 'mesh5/', 'puzzles/hash5/index.json', 'puzzles/mesh5/index.json', 'icons/games/hash5.svg', 'icons/games/mesh5.svg', 'core/archive.js', 'core/backup.js', 'core/wordcheck.js', 'core/shell.js', 'clue5/clue5.js', 'puzzles/clue5/index.json',
  'core/word5.css', 'brand/pagewallpaper.jpg', 'brand/logo-small.png', 'icons/games/clue5.svg', 'brand/brand.css', 'clue5/', 'dict/allowed-v1.txt', 'dict/answers-v1.r13.txt', 'dict/excluded-v1.r13.txt', 'dict/NOTICE.txt', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'skipWaiting') self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('word5-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first, fall back to cache: a deploy shows up straight away when online,
// and everything still works offline. 'no-cache' makes the browser ask the server whether a file
// has changed; without it GitHub Pages' 10-minute cache lifetime could serve the old one.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok && new URL(e.request.url).origin === location.origin) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
