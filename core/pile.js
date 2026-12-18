// word5 pile5 engine: the hollow pyramid, which tile blocks which, and which words can be picked.
//
// A tile is 2 x 2 units on a half-tile grid. The pyramid has five hollow layers, A (top, 1 tile),
// B (2x2, 4), C (3x3 ring, 8), D (4x4 ring, 12) and E (5x5 ring, 16): 41 positions. A puzzle fills 30
// of them. A tile is blocked while a tile in a higher layer overlaps it: a corner tile blocks three
// of the layer below, a side tile two.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Pile = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var WORDS = 6, LENGTH = 5, TILES = WORDS * LENGTH;

  // every position, from the top layer down: { x, y, layer }
  var SPOTS = [];
  [1, 2, 3, 4, 5].forEach(function (n, layer) {
    var off = 5 - n;
    for (var r = 0; r < n; r++)
      for (var c = 0; c < n; c++)
        if (!r || !c || r === n - 1 || c === n - 1) SPOTS.push({ x: off + 2 * c, y: off + 2 * r, layer: layer });
  });

  function overlap(a, b) { return Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2; }

  // tiles: up to 30 of the spots. A pile is a bit mask of the tiles still there (30 fits in an int);
  // over[i] is the mask of the tiles lying on tile i.
  function build(tiles) {
    var over = tiles.map(function (a) {
      return tiles.reduce(function (m, b, j) { return b.layer < a.layer && overlap(a, b) ? m | (1 << j) : m; }, 0);
    });
    return { tiles: tiles, over: over };
  }
  function full(map) { return Math.pow(2, map.tiles.length) - 1; }
  function free(map, pile, i) { return (pile & (1 << i)) !== 0 && (pile & map.over[i]) === 0; }

  // Every word that can be picked from a pile, one tile at a time, each free when picked. Returns
  // { word: [mask of the tiles used, ...] }. "trie" is nested letters ending in .word.
  function spell(map, letters, pile, trie) {
    var found = {};
    (function walk(left, used, node, depth) {
      for (var i = 0; i < map.tiles.length; i++) {
        if (!free(map, left, i)) continue;
        var next = node[letters[i]];
        if (!next) continue;
        var u = used | (1 << i);
        if (depth + 1 === LENGTH) {
          var list = found[next.word] || (found[next.word] = []);
          if (list.indexOf(u) < 0) list.push(u);
        } else walk(left & ~(1 << i), u, next, depth + 1);
      }
    })(pile, 0, trie, 0);
    return found;
  }

  // The tiles (in picking order) that spell "word" from this pile, or null.
  function path(map, letters, pile, word) {
    for (var i = 0; i < map.tiles.length; i++) {
      if (!free(map, pile, i) || letters[i] !== word[0]) continue;
      if (word.length === 1) return [i];
      var rest = path(map, letters, pile & ~(1 << i), word.slice(1));
      if (rest) return [i].concat(rest);
    }
    return null;
  }

  // ---- time and score -------------------------------------------------------
  var HINT_SECONDS = 30, WIN = 3;
  function seconds(ms) { return Math.round(ms / 500) / 2; }
  // total seconds, hints included: 60 or less scores 6, one less for each further minute, 0 after six
  function score(total) { return Math.max(0, 7 - Math.max(1, Math.ceil(total / 60))); }

  return { path: path, HINT_SECONDS: HINT_SECONDS, WIN: WIN, seconds: seconds, score: score, WORDS: WORDS, LENGTH: LENGTH, TILES: TILES, SPOTS: SPOTS, build: build, full: full, free: free, spell: spell };
});
