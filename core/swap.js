// word5 swap engine, shared by Hash5 and Mesh5 (game screen AND build script).
// Cells sit on a 5x5 board, numbered row*5+col. A grid is a string with one letter per
// USED cell, in board order (16 letters for Hash5, 21 for Mesh5).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Swap = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var EXTRA = 5; // swap limit = true minimum + 5

  // lines: which rows carry an across word and which columns a down word
  function shape(rows, cols) {
    var cells = [], index = {}, words = [];
    for (var r = 0; r < 5; r++) for (var c = 0; c < 5; c++)
      if (rows.indexOf(r) >= 0 || cols.indexOf(c) >= 0) { index[r * 5 + c] = cells.length; cells.push(r * 5 + c); }
    rows.forEach(function (r) { words.push([0, 1, 2, 3, 4].map(function (c) { return index[r * 5 + c]; })); });
    cols.forEach(function (c) { words.push([0, 1, 2, 3, 4].map(function (r) { return index[r * 5 + c]; })); });
    return { cells: cells, words: words }; // words hold positions in the grid string
  }
  var SHAPES = { hash5: shape([1, 3], [1, 3]), mesh5: shape([0, 2, 4], [0, 2, 4]) };

  // 'g' right place, 'y' in one of this tile's words but elsewhere, 'x' neither.
  // Yellows are counted per word, like Clue5: one E left to place gives only one yellow E.
  // A crossing tile is yellow if EITHER word gives it one.
  function marks(sh, grid, solution) {
    var out = [];
    for (var i = 0; i < sh.cells.length; i++) out.push(grid[i] === solution[i] ? 'g' : 'x');
    sh.words.forEach(function (w) {
      var left = {};
      w.forEach(function (i) { if (grid[i] !== solution[i]) left[solution[i]] = (left[solution[i]] || 0) + 1; });
      w.forEach(function (i) { // position order decides which tile gets the yellow
        if (grid[i] !== solution[i] && left[grid[i]] > 0) { left[grid[i]]--; out[i] = 'y'; }
      });
    });
    return out.join('');
  }

  function swap(grid, a, b) {
    var t = grid.split(''), x = t[a]; t[a] = t[b]; t[b] = x;
    return t.join('');
  }

  // The true fewest swaps from grid to solution. Every wrong tile is an arrow
  // "letter here -> letter wanted here". The arrows split into loops; a loop of k arrows
  // takes k-1 swaps, so the answer is (wrong tiles) - (most loops possible).
  // Repeated letters allow several splits, so all of them are searched (with a memo).
  function minSwaps(grid, solution) {
    var edges = {}, wrong = 0;
    for (var i = 0; i < grid.length; i++) if (grid[i] !== solution[i]) {
      var k = grid[i] + solution[i]; edges[k] = (edges[k] || 0) + 1; wrong++;
    }
    var memo = {};
    function mostLoops() {
      var keys = Object.keys(edges).filter(function (k) { return edges[k] > 0; }).sort();
      if (!keys.length) return 0;
      var state = keys.map(function (k) { return k + edges[k]; }).join('');
      if (memo[state] !== undefined) return memo[state];
      // some loop must use the first arrow: try every simple loop through it
      var from = keys[0][0], best = 0, seen = {};
      seen[from] = true;
      edges[keys[0]]--;
      (function walk(at) {
        if (at === from) { best = Math.max(best, 1 + mostLoops()); return; }
        seen[at] = true;
        keys.forEach(function (k) {
          if (k[0] !== at || !edges[k] || (seen[k[1]] && k[1] !== from)) return;
          edges[k]--; walk(k[1]); edges[k]++;
        });
        seen[at] = false;
      })(keys[0][1]);
      edges[keys[0]]++;
      return (memo[state] = best);
    }
    return wrong - mostLoops();
  }

  function wordsOf(sh, grid) { return sh.words.map(function (w) { return w.map(function (i) { return grid[i]; }).join(''); }); }

  return { EXTRA: EXTRA, SHAPES: SHAPES, marks: marks, swap: swap, minSwaps: minSwaps, wordsOf: wordsOf };
});
