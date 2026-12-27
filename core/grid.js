// word5 letter-grid engine, shared by grid5 and plan5 (game screen AND build script).
// A grid is a string of size*size letters, read row by row (grid5 is 5x5, plan5 4x4). Words are 5-letter paths of
// touching tiles (8 directions). One tile can serve any number of words. Within a word:
//   reuse off - each tile once;
//   reuse on  - a tile may be returned to, but never used twice in a row (one E spells
//               "lever" but not "levee"). Never-twice-in-a-row is automatic: a tile is
//               not its own neighbour.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Grid = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LENGTH = 5;
  // What makes each game different: board size, and whether a word may return to a tile.
  var RULES = { grid5: { size: 5, reuse: false }, plan5: { size: 4, reuse: true } };

  // neighbour lists, built once per board size
  var cache = {};
  function near(size) {
    if (cache[size]) return cache[size];
    var all = [];
    for (var i = 0; i < size * size; i++) {
      var list = [], r = Math.floor(i / size), c = i % size;
      for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++)
        if ((dr || dc) && r + dr >= 0 && r + dr < size && c + dc >= 0 && c + dc < size) list.push((r + dr) * size + c + dc);
      all.push(list);
    }
    return (cache[size] = all);
  }

  // May tile "next" be added to the path (a list of tile numbers)?
  function canStep(path, next, reuse, size) {
    if (!path.length) return true;
    return near(size)[path[path.length - 1]].indexOf(next) >= 0 && (reuse || path.indexOf(next) < 0);
  }

  function trie(words) {
    var top = {};
    words.forEach(function (w) {
      var n = top;
      for (var i = 0; i < w.length; i++) n = n[w[i]] || (n[w[i]] = {});
      n.word = w;
    });
    return top;
  }

  // Every word of the trie that can be traced in the grid, sorted.
  var stamp = 0;
  function find(grid, words, reuse) {
    var out = [], used = [], around = near(Math.round(Math.sqrt(grid.length)));
    stamp++; // marks words already listed during this search
    function walk(i, node, depth) {
      var n = node[grid[i]];
      if (!n) return;
      if (depth === LENGTH) { if (n.stamp !== stamp) { n.stamp = stamp; out.push(n.word); } return; }
      used[i] = true;
      var next = around[i];
      for (var k = 0; k < next.length; k++) if (reuse || !used[next[k]]) walk(next[k], n, depth + 1);
      used[i] = false;
    }
    for (var i = 0; i < grid.length; i++) walk(i, words, 1);
    return out.sort();
  }

  // Every layout reachable with up to "swaps" swaps (the dealt one included), in a fixed order.
  function reachable(grid, swaps) {
    var all = new Set([grid]);
    for (var s = 0; s < swaps; s++) {
      var next = new Set(all);
      all.forEach(function (g) {
        for (var a = 0; a < g.length; a++) for (var b = a + 1; b < g.length; b++) {
          if (g[a] === g[b]) continue;
          var t = g.split(''); t[a] = g[b]; t[b] = g[a]; next.add(t.join(''));
        }
      });
      all = next;
    }
    return Array.from(all);
  }
  // The layouts holding the most words of the trie after up to "swaps" swaps.
  function bestSwaps(grid, words, reuse, swaps) {
    var count = -1, grids = [];
    reachable(grid, swaps).forEach(function (g) {
      var n = find(g, words, reuse).length;
      if (n > count) { count = n; grids = []; }
      if (n === count) grids.push(g);
    });
    return { count: count, grids: grids };
  }

  // The fewest swaps (up to "max") that turn one layout into another, as pairs of tile numbers,
  // or null. Used to show which letters were swapped with which.
  function swapPairs(from, to, max) {
    function search(g, depth) {
      if (g === to) return [];
      if (!depth) return null;
      for (var a = 0; a < g.length; a++) for (var b = a + 1; b < g.length; b++) {
        if (g[a] === g[b]) continue;
        var t = g.split(''); t[a] = g[b]; t[b] = g[a];
        var rest = search(t.join(''), depth - 1);
        if (rest) return [[a, b]].concat(rest);
      }
      return null;
    }
    for (var n = 0; n <= max; n++) { var found = search(from, n); if (found) return found; }
    return null;
  }

  // Words per point for a puzzle, fixed from its par (par / 10, rounded, at least 1) so a point always costs the same
  // number of words within a puzzle (no uneven steps). Par is then worth about 10 points.
  function step(par) { return Math.max(1, Math.round(par / 10)); }
  // One point per step words; not capped.
  function score(found, par) { return Math.floor(found / step(par)); }
  // Words needed for the next point.
  function nextAt(found, par) { return (score(found, par) + 1) * step(par); }

  return { RULES: RULES, LENGTH: LENGTH, HOURS: 3, WIN: 5, /* points that count as a win */ step: step, canStep: canStep, trie: trie, find: find, bestSwaps: bestSwaps, swapPairs: swapPairs, score: score, nextAt: nextAt };
});
