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
  // A swipe means the tiles it goes through the middle of, in order (David). Going straight through
  // a tile counts it; going round it does not. Where the finger turns sharply it clearly meant the
  // tile, so the spot widens there: a hairpin counts anywhere in the tile, a moderate turn within
  // 0.65 of the radius. The first and last tiles count wherever the finger touches and lifts, a
  // pause counts, and a small circle inside a tile asks for its letter twice.
  // points: [{x, y, t}] in comb units, t in milliseconds.
  var SPOT = 0.4 * R, TURN_REACH = 0.65 * R, MILD = 55, HAIRPIN = 100, REST_MS = 280;
  function cellAt(x, y, reach) {
    var best = -1, d = reach || SPOT;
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
  // signed turn (degrees) at path[i], looking four samples either side; 0 if the path barely moves
  function turnAt(path, i) {
    var p = path[i], a = path[Math.max(0, i - 4)], b = path[Math.min(path.length - 1, i + 4)];
    var ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
    if (Math.hypot(ux, uy) < R * 0.3 || Math.hypot(vx, vy) < R * 0.3) return 0;
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180 / Math.PI;
  }
  // sharp turns: [{ i, angle }], the sharpest within each stretch of nine samples
  function corners(path) {
    var turn = path.map(function (p, i) { return Math.abs(turnAt(path, i)); }), out = [];
    turn.forEach(function (a, i) {
      if (a < MILD) return;
      for (var j = Math.max(0, i - 4); j <= Math.min(turn.length - 1, i + 4); j++) if (turn[j] > a || (turn[j] === a && j < i)) return;
      out.push({ i: i, angle: a });
    });
    return out;
  }
  var coarse = null; // the path the other events are indexed on, set by trace
  function nearest(p) { var best = 0, d = Infinity; coarse.forEach(function (q, k) { var e = Math.hypot(q.x - p.x, q.y - p.y) + Math.abs(q.t - p.t) * 1e-6; if (e < d) { d = e; best = k; } }); return best; }
  // Small circles drawn inside one tile: most of a full turn one way round, with some width and
  // height. Returns [{ i, cell }].
  function circles(path) {
    var out = [], cell = -1, sum = 0, xs = [], ys = [];
    function restart() { sum = 0; xs = []; ys = []; }
    function wide(v) { return Math.max.apply(null, v) - Math.min.apply(null, v) >= R * 0.25; }
    for (var i = 1; i < path.length - 1; i++) {
      var p = path[i], c = cellAt(p.x, p.y, R * 1.05);
      if (c !== cell) { cell = c; restart(); }
      if (c < 0) continue;
      var turn = turnStep(path, i);
      if (Math.abs(turn) > 150) { restart(); continue; } // doubling back is not circling
      sum += turn; xs.push(p.x); ys.push(p.y);
      if (Math.abs(sum) >= 300 && wide(xs) && wide(ys)) { out.push({ i: i, at: nearest(p), cell: c }); restart(); }
    }
    return out;
  }
  function turnStep(path, i) {
    var a = path[i - 1], p = path[i], b = path[i + 1];
    var ux = p.x - a.x, uy = p.y - a.y, vx = b.x - p.x, vy = b.y - p.y;
    return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180 / Math.PI;
  }
  // { cells: tiles meant, in order (a circled tile twice in a row), loops: how many were circled }
  function trace(points) {
    var path = resample(points, R * 0.2), events = [], last = path.length - 1, inside = -1;
    coarse = path;
    events.push({ i: 0, cell: cellAt(path[0].x, path[0].y, R * 1.05) });
    path.forEach(function (p, i) { // going through the middle of a tile
      var c = cellAt(p.x, p.y, SPOT);
      if (c >= 0 && c !== inside) events.push({ i: i, cell: c });
      inside = c;
    });
    corners(path).forEach(function (t) { // a sharp turn widens the spot
      var c = cellAt(path[t.i].x, path[t.i].y, t.angle > HAIRPIN ? R * 1.05 : TURN_REACH);
      if (c >= 0) events.push({ i: t.i, cell: c });
    });
    for (var i = 0; i < points.length;) { // resting: the finger stays within a small circle for a while
      var j = i + 1;
      while (j < points.length && Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y) < R * 0.22) j++;
      var until = j < points.length ? points[j].t : points[points.length - 1].t;
      if (until - points[i].t >= REST_MS) {
        var rc = cellAt(points[i].x, points[i].y, R * 0.9), here = path.findIndex(function (p) { return p.t >= points[i].t; });
        if (rc >= 0 && here >= 0) events.push({ i: here, cell: rc });
      }
      i = j;
    }
    circles(resample(points, R * 0.1)).forEach(function (c) { events.push({ i: c.at, cell: c.cell, twice: true }); });
    events.push({ i: last + 1, cell: cellAt(path[last].x, path[last].y, R * 1.05) });
    events.sort(function (a, b) { return a.i - b.i; });
    var cells = [], loops = 0, doubled = false;
    events.forEach(function (e) {
      if (e.cell < 0) return;
      if (e.cell !== cells[cells.length - 1]) { cells.push(e.cell); doubled = false; }
      if (e.twice && !doubled) { cells.push(e.cell); doubled = true; loops++; }
    });
    return { cells: cells, loops: loops };
  }
  // { literal: the letters of the tiles meant }
  function read(points, letters) {
    return { literal: trace(points).cells.map(function (c) { return letters[c]; }).join('') };
  }

  return { LENGTH: LENGTH, HOURS: HOURS, WIN: WIN, R: R, WIDTH: WIDTH, HEIGHT: HEIGHT, CENTRES: CENTRES,
    spellable: spellable, valid: valid, score: score, nextAt: nextAt, cellAt: cellAt, trace: trace, read: read, SPOT: SPOT };
});
