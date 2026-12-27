// step5 engine: a word ladder. The player changes one letter at a time, every step a real word, from the
// start word to the target. Once per puzzle a LEAP may change two letters at once (both ends real words).
// Par is the shortest route through everyday words with the leap used best. Used by the browser game, the
// build script and the tests, so par is worked out in exactly one place.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Step = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LENGTH = 5, BASE = 5, CLEAN = 2, HINT = 1, PAR_MIN = 5, PAR_MAX = 8;

  // Letters that differ between two five-letter words.
  function ham(a, b) { var h = 0; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) h++; return h; }
  // What a move from prev to w is: 'step' (one letter), 'leap' (two letters), or null.
  function kind(prev, w) { var h = ham(prev, w); return h === 1 ? 'step' : h === 2 ? 'leap' : null; }

  // Words joined by one-letter changes (adj) and by two-letter changes (jmp). Two words are joined when
  // they match once the same one (or two) positions are blanked out.
  function graph(words) {
    var n = words.length, adj = [], jmp = [], one = {}, two = {}, i, p, q, k;
    for (i = 0; i < n; i++) { adj.push([]); jmp.push([]); }
    function add(map, key, id) { (map[key] || (map[key] = [])).push(id); }
    for (i = 0; i < n; i++) {
      var w = words[i];
      for (p = 0; p < LENGTH; p++) {
        add(one, p + w.slice(0, p) + '_' + w.slice(p + 1), i);
        for (q = p + 1; q < LENGTH; q++) add(two, p + '' + q + w.slice(0, p) + '_' + w.slice(p + 1, q) + '_' + w.slice(q + 1), i);
      }
    }
    Object.keys(one).forEach(function (key) { var l = one[key]; l.forEach(function (a) { l.forEach(function (b) { if (a !== b) adj[a].push(b); }); }); });
    Object.keys(two).forEach(function (key) { var l = two[key]; l.forEach(function (a) { l.forEach(function (b) { if (a !== b && ham(words[a], words[b]) === 2) jmp[a].push(b); }); }); });
    var index = {}; words.forEach(function (w, j) { index[w] = j; });
    return { words: words, n: n, adj: adj, jmp: jmp, index: index };
  }

  // Shortest routes from word s, with the leap unused (leapUsed false) or already spent. A state is a word on
  // layer 0 (leap still to come) or layer 1 (leap spent); the leap moves from layer 0 to layer 1.
  function search(g, s, leapUsed) {
    var n = g.n, dist = new Int16Array(2 * n).fill(-1), from = new Int32Array(2 * n).fill(-1), start = (leapUsed ? n : 0) + s, queue = [start];
    dist[start] = 0;
    for (var h = 0; h < queue.length; h++) {
      var x = queue[h], layer = x >= n ? 1 : 0, u = layer ? x - n : x, y, v, j;
      for (j = 0; j < g.adj[u].length; j++) { v = g.adj[u][j]; y = layer * n + v; if (dist[y] < 0) { dist[y] = dist[x] + 1; from[y] = x; queue.push(y); } }
      if (!layer) for (j = 0; j < g.jmp[u].length; j++) { v = g.jmp[u][j]; y = n + v; if (dist[y] < 0) { dist[y] = dist[x] + 1; from[y] = x; queue.push(y); } }
    }
    function best(t) { var a = dist[t], b = dist[n + t]; return a < 0 ? b : b < 0 ? a : Math.min(a, b); }
    // the words of one shortest route to t, from s
    function route(t) {
      var d = best(t); if (d < 0) return null;
      var x = (dist[t] === d) ? t : n + t, out = [];
      for (; x >= 0; x = from[x]) out.push(g.words[x >= n ? x - n : x]);
      return out.reverse();
    }
    return { best: best, route: route };
  }

  // Points: BASE at par, one fewer for each link over, one more for each link under (no upper limit),
  // plus CLEAN for finishing without an undo, minus HINT for each hint. Never below 0.
  function score(links, par, clean, hints) {
    var chain = links <= par ? BASE + (par - links) : Math.max(0, BASE - (links - par));
    return Math.max(0, chain + (clean ? CLEAN : 0) - (hints || 0) * HINT);
  }

  // The marks for one row, the same in the game and the share text: 'g' the letter is in the target's place,
  // 'o' it changed on this link, 'x' otherwise.
  function marks(word, prev, target) {
    var out = '';
    for (var i = 0; i < word.length; i++) out += word[i] === target[i] ? 'g' : (prev && prev[i] !== word[i]) ? 'o' : 'x';
    return out;
  }

  return { LENGTH: LENGTH, BASE: BASE, CLEAN: CLEAN, HINT: HINT, PAR_MIN: PAR_MIN, PAR_MAX: PAR_MAX,
           ham: ham, kind: kind, graph: graph, search: search, score: score, marks: marks };
});
