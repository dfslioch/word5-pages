// hive5 engine: seven letters in a honeycomb, the first in the centre. Words are five letters from
// those seven (repeats allowed) that use the centre letter. Also reads swipes across the comb.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Hive = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LENGTH = 5, HOURS = 3, WIN = 5;

  // Hexagons with a point at the top, radius R (centre to point). Cell 0 is the centre; 1 to 6 go
  // round it clockwise from the right. The whole comb is WIDTH x HEIGHT units.
  var R = 20, DX = R * Math.sqrt(3), WIDTH = 3 * DX, HEIGHT = 5 * R;
  var CENTRES = [[0, 0], [1, 0], [0.5, 1], [-0.5, 1], [-1, 0], [-0.5, -1], [0.5, -1]]
    .map(function (p) { return [WIDTH / 2 + p[0] * DX, HEIGHT / 2 + p[1] * 1.5 * R]; });

  // words usable on this comb, whether or not they use the centre (sorted)
  function spellable(letters, words) {
    var out = [];
    words.forEach(function (w) {
      if (w.length !== LENGTH) return;
      for (var i = 0; i < LENGTH; i++) if (letters.indexOf(w[i]) < 0) return;
      out.push(w);
    });
    return out.sort();
  }
  function valid(letters, words) { return spellable(letters, words).filter(function (w) { return w.indexOf(letters[0]) >= 0; }); }
  // par is the number of everyday words: 1 point for every 10% of it, with no upper limit
  function score(found, par) { return Math.floor(10 * found / par); }
  function nextAt(found, par) { return Math.ceil((score(found, par) + 1) * par / 10); }

  // ---------- swiping ----------
  // A finger crossing the comb passes over letters it does not mean. What it does mean: where it
  // starts and lifts, where it turns, and where it rests. Those cells ("anchors") must all be letters
  // of the word; other cells crossed may be. points: [{x, y, t}] in comb units, t in milliseconds.
  var TOUCH = 0.74 * R;
  function cellAt(x, y, reach) {
    var best = -1, d = reach || TOUCH;
    CENTRES.forEach(function (c, i) { var e = Math.hypot(x - c[0], y - c[1]); if (e <= d) { d = e; best = i; } });
    return best;
  }
  function resample(points, step) {
    var out = [points[0]], last = points[0];
    for (var i = 1; i < points.length; i++) {
      var p = points[i], d = Math.hypot(p.x - last.x, p.y - last.y), n = Math.floor(d / step), from = last;
      for (var k = 1; k <= n; k++) {
        var f = k * step / d;
        last = { x: from.x + (p.x - from.x) * f, y: from.y + (p.y - from.y) * f, t: from.t + (p.t - from.t) * f };
        out.push(last);
      }
    }
    var end = points[points.length - 1];
    if (Math.hypot(end.x - last.x, end.y - last.y) > 0.01) out.push(end);
    return out;
  }
  // corners: places where the path turns sharply, with how sharply (degrees)
  function corners(path) {
    var turn = path.map(function (p, i) {
      var a = path[Math.max(0, i - 4)], b = path[Math.min(path.length - 1, i + 4)];
      var ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
      if (Math.hypot(ux, uy) < R * 0.3 || Math.hypot(vx, vy) < R * 0.3) return 0;
      return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180 / Math.PI;
    });
    var out = [];
    turn.forEach(function (a, i) {
      if (a < 55) return;
      for (var j = Math.max(0, i - 4); j <= Math.min(turn.length - 1, i + 4); j++) if (turn[j] > a || (turn[j] === a && j < i)) return;
      out.push({ i: i, angle: a });
    });
    return out;
  }
  // Small circles drawn inside one cell, which ask for that letter twice. Returns the visits (indices
  // into cells) that were circled: most of a full turn, one way round, with some width and height.
  function circled(path, cells, at) {
    var out = {}, cell = -1, sum = 0, xs = [], ys = [];
    function restart() { sum = 0; xs = []; ys = []; }
    function wide(a) { return Math.max.apply(null, a) - Math.min.apply(null, a) >= R * 0.25; }
    for (var i = 1; i < path.length - 1; i++) {
      var a = path[i - 1], p = path[i], b = path[i + 1], c = cellAt(p.x, p.y, R * 1.05);
      if (c !== cell) { cell = c; restart(); }
      if (c < 0) continue;
      var ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
      var turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180 / Math.PI;
      if (Math.abs(turn) > 150) { restart(); continue; } // doubling back is not circling
      sum += turn; xs.push(p.x); ys.push(p.y);
      if (Math.abs(sum) < 300 || !wide(xs) || !wide(ys)) continue;
      for (var j = 0; j < path.length; j++) { // the visit to this cell nearest the circle
        var k = at[i - j] >= 0 && cells[at[i - j]] === c ? at[i - j] : at[i + j] >= 0 && cells[at[i + j]] === c ? at[i + j] : -1;
        if (k >= 0) { out[k] = true; break; }
      }
      restart();
    }
    return out;
  }
  // { cells: cells crossed in order, anchors: {index into cells: 2 strong, 1 weak}, loops }
  // A circled cell appears twice in a row, both of them strong anchors.
  function trace(points) {
    var path = resample(points, R * 0.2), cells = [], at = [], anchors = {};
    path.forEach(function (p, i) {
      var c = cellAt(p.x, p.y, i === 0 || i === path.length - 1 ? R * 1.1 : TOUCH);
      if (c >= 0 && c !== cells[cells.length - 1]) cells.push(c);
      at.push(c >= 0 ? cells.length - 1 : -1);
    });
    function anchor(i, strength) {
      var c = cellAt(path[i].x, path[i].y, R * 1.05);
      if (c < 0) return;
      for (var k = 0; k < cells.length; k++) { // the visit to that cell nearest this point in the path
        for (var j = 0; j <= 6; j++) {
          if (at[i - j] === k && cells[k] === c || at[i + j] === k && cells[k] === c) { anchors[k] = Math.max(anchors[k] || 0, strength); return; }
        }
      }
    }
    corners(path).forEach(function (t) { anchor(t.i, t.angle > 100 ? 2 : 1); });
    // resting: the finger stays within a small circle for a while
    for (var i = 0; i < points.length;) {
      var j = i + 1;
      while (j < points.length && Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y) < R * 0.22) j++;
      var until = j < points.length ? points[j].t : points[points.length - 1].t;
      if (until - points[i].t >= 280) {
        var c = cellAt(points[i].x, points[i].y);
        var here = path.findIndex(function (p) { return p.t >= points[i].t; });
        if (c >= 0 && here >= 0) anchor(here, 2);
      }
      i = j;
    }
    if (cells.length) { anchors[0] = 2; anchors[cells.length - 1] = 2; }
    var round = circled(path, cells, at), twice = [], marks = {}, loops = 0;
    cells.forEach(function (c, k) {
      if (anchors[k]) marks[twice.length] = anchors[k];
      twice.push(c);
      if (!round[k]) return;
      marks[twice.length - 1] = 2; marks[twice.length] = 2; twice.push(c); loops++;
    });
    return { cells: twice, anchors: marks, loops: loops };
  }
  // can these letters be read along the cells, using the first, the last and every anchor of this
  // strength? Each letter needs its own visit: a swipe never doubles a letter unless it is circled.
  function fits(word, letters, t, strength) {
    var size = word.length;
    var cells = t.cells, last = cells.length - 1;
    var need = Object.keys(t.anchors).map(Number).filter(function (k) { return t.anchors[k] >= strength; });
    if (need.length > size || letters[cells[0]] !== word[0] || letters[cells[last]] !== word[size - 1]) return false;
    var used = [0];
    return (function go(n, j) {
      if (n === size) return j === last && need.every(function (k) { return used.indexOf(k) >= 0; });
      for (var k = j + 1; k <= last; k++) {
        if (letters[cells[k]] !== word[n]) continue;
        used.push(k);
        var ok = go(n + 1, k);
        used.pop();
        if (ok) return true;
      }
      return false;
    })(1, 0);
  }
  // { literal: the letters at the anchors, words: those from the list that the swipe could complete }
  // prefix: letters already entered, which this swipe carries on from
  function read(points, letters, list, prefix) {
    prefix = prefix || '';
    var t = trace(points);
    var literal = Object.keys(t.anchors).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return letters[t.cells[k]]; }).join('');
    var words = [];
    if (t.cells.length && prefix.length < LENGTH) {
      var open = list.filter(function (w) { return w.indexOf(prefix) === 0; });
      var rest = function (strength) { return function (w) { return fits(w.slice(prefix.length), letters, t, strength); }; };
      words = open.filter(rest(1));
      // a slight kink may not have been meant
      if (!words.length) words = open.filter(rest(2));
      if (words.indexOf(prefix + literal) >= 0) words = [prefix + literal];
    }
    return { literal: literal, words: words };
  }

  return { LENGTH: LENGTH, HOURS: HOURS, WIN: WIN, R: R, WIDTH: WIDTH, HEIGHT: HEIGHT, CENTRES: CENTRES,
    spellable: spellable, valid: valid, score: score, nextAt: nextAt, cellAt: cellAt, trace: trace, read: read };
});
