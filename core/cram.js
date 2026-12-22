// cram5 engine, shared by the game screen, the build script and the tests.
// A puzzle is a set of five-letter spaces on a 10 x 10 board and one word for each; the player
// drags the words into the spaces. A space is [row, column, down (0 across, 1 down)].
(function (root) {
  'use strict';
  var N = 10, LENGTH = 5, HINT_SECONDS = 30, PAR_PER_WORD = 15, POINT_SECONDS = 15;

  function cells(s) { var out = []; for (var i = 0; i < LENGTH; i++) out.push(s[2] ? (s[0] + i) * N + s[1] : s[0] * N + s[1] + i); return out; }
  // 10 words on Monday up to 16 on Sunday (UTC date)
  function count(date) { return 10 + (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7; }
  function par(words) { return words * PAR_PER_WORD; }
  function limit(words) { return 2 * par(words); }
  // a space as one number for the puzzle file
  function pack(s) { return s[2] * 100 + s[0] * N + s[1]; }
  function unpack(n) { return [Math.floor(n % 100 / N), n % N, Math.floor(n / 100)]; }
  // words in place, plus (finished puzzles only) a point for beating par, then one more for every full 15 seconds under it
  function score(correct, words, seconds) {
    return correct + (correct === words && seconds < par(words) ? 1 + Math.floor((par(words) - seconds) / POINT_SECONDS) : 0);
  }
  // how many ways the words fill the spaces; stops at 2, which is all a test for "only one" needs
  function solutions(spaces, words) {
    var at = spaces.map(cells), grid = {}, used = [], done = [], found = 0;
    (function go(n) {
      if (found > 1) return;
      if (n === spaces.length) { found++; return; }
      var best = -1, fits = null;
      for (var i = 0; i < spaces.length; i++) {
        if (done[i]) continue;
        var f = [];
        for (var k = 0; k < words.length; k++) {
          if (!used[k] && at[i].every(function (c, j) { return !grid[c] || grid[c] === words[k][j]; })) f.push(k);
        }
        if (!fits || f.length < fits.length) { best = i; fits = f; }
      }
      done[best] = true;
      fits.forEach(function (k) {
        var before = at[best].map(function (c) { return grid[c]; });
        used[k] = true; at[best].forEach(function (c, j) { grid[c] = words[k][j]; });
        go(n + 1);
        used[k] = false; at[best].forEach(function (c, j) { grid[c] = before[j]; });
      });
      done[best] = false;
    })(0);
    return found;
  }

  var api = { N: N, LENGTH: LENGTH, HINT_SECONDS: HINT_SECONDS, POINT_SECONDS: POINT_SECONDS, cells: cells, count: count, par: par, limit: limit, pack: pack, unpack: unpack, score: score, solutions: solutions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.W5Cram = api;
})(this);
