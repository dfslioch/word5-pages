// word5 line5 engine (game screen AND build script).
// The grid is a string of 25 letters, read row by row. A word is a whole straight line: a row,
// a column or a main diagonal, read either way (12 lines, 24 readings). At every step exactly
// one of them is a word. Finding it removes its five tiles, and the gaps are closed from one side.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Line = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SIZE = 5, REACH = 3 /* tiles a swipe must cover */, ROUNDS = 10, WIN = 3, HINT_SECONDS = 30;

  function run(start, step) { var out = []; for (var i = 0; i < SIZE; i++) out.push(start + step * i); return out; }
  var LINES = [];
  for (var i = 0; i < SIZE; i++) LINES.push(run(i * SIZE, 1)); // rows
  for (var j = 0; j < SIZE; j++) LINES.push(run(j, SIZE));     // columns
  LINES.push(run(0, SIZE + 1), run(SIZE - 1, SIZE - 1));       // the two main diagonals

  function read(grid, cells) { return cells.map(function (c) { return grid[c]; }).join(''); }

  // Every reading that is in the Set: { line, word, cells (in reading order) }.
  function readings(grid, words) {
    var out = [];
    LINES.forEach(function (l, n) {
      [l, l.slice().reverse()].forEach(function (cells) {
        var w = read(grid, cells);
        if (words.has(w)) out.push({ line: n, word: w, cells: cells });
      });
    });
    return out;
  }
  // The one word on the grid, or null if there is none or more than one.
  // A palindrome reads the same from both ends of its line and still counts once.
  function only(grid, words) {
    var all = readings(grid, words);
    if (!all.length) return null;
    return all.every(function (r) { return r.line === all[0].line && r.word === all[0].word; }) ? all[0] : null;
  }

  // The tiles of a swipe that started on "start" and has reached "current": it must start at an
  // end of a line. Returns null if the two don't share such a line.
  function swipe(start, current) {
    for (var n = 0; n < LINES.length; n++) {
      var l = LINES[n];
      var cells = l[0] === start ? l : l[SIZE - 1] === start ? l.slice().reverse() : null;
      if (cells && cells.indexOf(current) >= 0) return cells.slice(0, cells.indexOf(current) + 1);
    }
    return null;
  }

  // What a swipe selects: once it has covered REACH tiles the rest of the line is taken as read.
  function whole(cells) {
    if (cells.length < REACH) return cells;
    for (var far = 0; far < SIZE * SIZE; far++) {
      var all = swipe(cells[0], far);
      if (all && all.length === SIZE && cells.every(function (c, i) { return all[i] === c; })) return all;
    }
    return cells;
  }

  // Remove the tiles and close the gaps. "from" is the side the new letters come in at
  // ('t', 'b', 'l' or 'r'); every column (or row) shifts away from that side. The five new letters
  // fill the gaps left at that side, in reading order. "moved[i]" is how many places the tile now
  // at i has travelled (new tiles: how far in they came), which is what the animation shows.
  function refill(grid, cells, from, letters) {
    var out = new Array(SIZE * SIZE), moved = new Array(SIZE * SIZE), fresh = [];
    for (var lane = 0; lane < SIZE; lane++) {
      var at = []; // tile numbers of this lane, starting at the side the letters come from
      for (var p = 0; p < SIZE; p++) {
        var q = from === 't' || from === 'l' ? p : SIZE - 1 - p;
        at.push(from === 't' || from === 'b' ? q * SIZE + lane : lane * SIZE + q);
      }
      var kept = [];
      for (var k = 0; k < SIZE; k++) if (cells.indexOf(at[k]) < 0) kept.push(k);
      var gaps = SIZE - kept.length;
      for (var g = 0; g < gaps; g++) { fresh.push(at[g]); moved[at[g]] = gaps; }
      kept.forEach(function (old, n) { out[at[gaps + n]] = grid[at[old]]; moved[at[gaps + n]] = gaps + n - old; });
    }
    fresh.sort(function (a, b) { return a - b; });
    fresh.forEach(function (c, n) { out[c] = letters[n]; });
    return { grid: out.join(''), moved: moved, fresh: fresh };
  }

  // Seconds for one word, to the nearest half.
  function seconds(ms) { return Math.round(ms / 500) / 2; }
  // Under a minute 5 points, under two 4, and so on down to 0.
  function score(total) { return Math.max(0, 5 - Math.floor(total / 60)); }

  return { SIZE: SIZE, ROUNDS: ROUNDS, WIN: WIN, HINT_SECONDS: HINT_SECONDS, LINES: LINES, read: read, readings: readings, only: only, swipe: swipe, whole: whole, refill: refill, seconds: seconds, score: score };
});
