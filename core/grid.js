// word5 letter-grid engine, shared by grid5 and plan5 (game screen AND build script).
// A grid is a string of SIZE*SIZE letters, read row by row. Words are 5-letter paths of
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
  var SIZE = 5, LENGTH = 5;

  var near = [];
  for (var i = 0; i < SIZE * SIZE; i++) {
    var list = [], r = Math.floor(i / SIZE), c = i % SIZE;
    for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++)
      if ((dr || dc) && r + dr >= 0 && r + dr < SIZE && c + dc >= 0 && c + dc < SIZE) list.push((r + dr) * SIZE + c + dc);
    near.push(list);
  }

  // May tile "next" be added to the path (a list of tile numbers)?
  function canStep(path, next, reuse) {
    if (!path.length) return true;
    return near[path[path.length - 1]].indexOf(next) >= 0 && (reuse || path.indexOf(next) < 0);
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
    var out = [], used = [];
    stamp++; // marks words already listed during this search
    function walk(i, node, depth) {
      var n = node[grid[i]];
      if (!n) return;
      if (depth === LENGTH) { if (n.stamp !== stamp) { n.stamp = stamp; out.push(n.word); } return; }
      used[i] = true;
      var next = near[i];
      for (var k = 0; k < next.length; k++) if (reuse || !used[next[k]]) walk(next[k], n, depth + 1);
      used[i] = false;
    }
    for (var i = 0; i < grid.length; i++) walk(i, words, 1);
    return out.sort();
  }

  // 1 point for every 10% of the target reached; not capped.
  function score(found, target) { return Math.floor(found * 10 / target); }
  // Words needed for the next point.
  function nextAt(found, target) { return Math.ceil((score(found, target) + 1) * target / 10); }

  return { SIZE: SIZE, LENGTH: LENGTH, HOURS: 3, WIN: 5, /* points that count as a win */ near: near, canStep: canStep, trie: trie, find: find, score: score, nextAt: nextAt };
});
