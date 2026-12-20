// word5 drop5 engine (game screen AND build script).
// The board is 8 wide by 6 tall, a string of 48 letters read row by row. Words are 5-letter paths
// of touching tiles (8 directions), no tile twice. Their letters vanish, the letters above fall,
// and new ones come in at the top of each column.
//
// The new letters get harder every WORDS words the player has found.
// HISTORY: the new letters are generated here, on the player's device, from the date. Everything
// that decides them (WEIGHTS, the difficulty steps, the seed text) belongs to generator G1 and
// must NEVER change. A different mix is G2 with its own start date; keep G1 as it is.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../core/seed.js'));
  else root.W5Drop = factory(root.W5Seed);
})(typeof self !== 'undefined' ? self : this, function (Seed) {
  'use strict';
  var WIDTH = 8, HEIGHT = 6, LENGTH = 5, HOURS = 3, WIN = 15, PER_POINT = 5;

  // ---- G1 letter mix -------------------------------------------------------
  // How often each letter a..z appears, per thousand, in the answer words of list v1.
  var WEIGHTS = [84, 24, 39, 49, 115, 19, 26, 32, 58, 3, 19, 56, 28, 48, 65, 33, 2, 72, 52, 59, 39, 13, 18, 4, 38, 5];
  var VOWELS = 'aeiou', CONSONANTS = 'bcdfghjklmnpqrstvwxyz', TRICKY = 'jkqvxz';
  // Every WORDS words found the mix gets harder, up to TOP steps (David, 2026-12-18).
  var WORDS = 10, TOP = 5;
  function level(words) { return Math.min(TOP, Math.floor(words / WORDS)); }
  // Games saved before that change stepped up with depth in the column; they replay that way.
  function depthLevel(n) { return Math.min(TOP, Math.floor(n / 6)); }
  // One letter of "set" at difficulty "lv": the tricky ones grow more likely.
  function pick(rng, set, lv) {
    var w = [], total = 0;
    for (var i = 0; i < set.length; i++) {
      var f = WEIGHTS[set.charCodeAt(i) - 97] * (TRICKY.indexOf(set[i]) >= 0 ? 10 + 3 * lv : 10);
      w.push(f); total += f;
    }
    var r = rng.int(total);
    for (var k = 0; ; k++) { r -= w[k]; if (r < 0) return set[k]; }
  }
  // Five letters, always two vowels and three consonants, in random order. Without the fixed share
  // of vowels the board silts up with consonants and the game dies early.
  function block(rng, lv) {
    var b = [pick(rng, VOWELS, lv), pick(rng, VOWELS, lv), pick(rng, CONSONANTS, lv), pick(rng, CONSONANTS, lv), pick(rng, CONSONANTS, lv)];
    return rng.shuffle(b);
  }

  // The new letters for one day: each column has its own stream. get(column, n, words), n from 0,
  // words = how many had been found before the one being cleared. Letters come in blocks of five,
  // and a block keeps the level in force when its first letter was needed. Without "words" (old
  // saved games) the level comes from the depth in the column.
  function supply(date) {
    var cols = [];
    return function (col, n, words) {
      var s = cols[col] || (cols[col] = { rng: Seed.mulberry32(Seed.fnv1a(Seed.seedString('drop5', 'L1', 'G1', date) + '|' + col)), made: [] });
      while (s.made.length <= n) s.made.push.apply(s.made, block(s.rng, words === undefined ? depthLevel(s.made.length) : level(words)));
      return s.made[n];
    };
  }

  // ---- paths and words -----------------------------------------------------
  var near = [];
  for (var i = 0; i < WIDTH * HEIGHT; i++) {
    var list = [], r = Math.floor(i / WIDTH), c = i % WIDTH;
    for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++)
      if ((dr || dc) && r + dr >= 0 && r + dr < HEIGHT && c + dc >= 0 && c + dc < WIDTH) list.push((r + dr) * WIDTH + c + dc);
    near.push(list);
  }
  function canStep(path, next) {
    return !path.length || (near[path[path.length - 1]].indexOf(next) >= 0 && path.indexOf(next) < 0);
  }

  // The words of the trie (see W5Grid.trie) on the board, stopping at "limit".
  function find(board, trie, limit) {
    var out = [], seen = {}, used = [];
    function walk(i, node, depth) {
      var n = node[board[i]];
      if (!n || out.length >= limit) return;
      if (depth === LENGTH) { if (!seen[n.word]) { seen[n.word] = true; out.push(n.word); } return; }
      used[i] = true;
      for (var k = 0; k < near[i].length; k++) if (!used[near[i][k]]) walk(near[i][k], n, depth + 1);
      used[i] = false;
    }
    for (var i = 0; i < board.length; i++) walk(i, trie, 1);
    return out;
  }

  // Remove the tiles of a word. "drawn" counts the letters each column has had so far and is
  // updated. Returns the new board, how many rows each tile now at i has fallen (moved), and
  // which columns took new letters.
  function drop(board, path, drawn, get, words) {
    var out = new Array(WIDTH * HEIGHT), moved = new Array(WIDTH * HEIGHT);
    for (var col = 0; col < WIDTH; col++) {
      var kept = [];
      for (var row = HEIGHT - 1; row >= 0; row--) if (path.indexOf(row * WIDTH + col) < 0) kept.push(row); // bottom first
      var gaps = HEIGHT - kept.length;
      for (var k = 0; k < kept.length; k++) {
        var to = HEIGHT - 1 - k;
        out[to * WIDTH + col] = board[kept[k] * WIDTH + col]; moved[to * WIDTH + col] = to - kept[k];
      }
      // the first new letter lands lowest: it is the first to fall in
      for (var g = 0; g < gaps; g++) {
        var at = (gaps - 1 - g) * WIDTH + col;
        out[at] = get(col, drawn[col] + g, words); moved[at] = gaps;
      }
      drawn[col] += gaps;
    }
    return { board: out.join(''), moved: moved };
  }

  function score(words) { return Math.floor(words / PER_POINT); }

  return { WIDTH: WIDTH, HEIGHT: HEIGHT, LENGTH: LENGTH, HOURS: HOURS, WIN: WIN, PER_POINT: PER_POINT, level: level, block: block, supply: supply, near: near, canStep: canStep, find: find, drop: drop, score: score };
});
