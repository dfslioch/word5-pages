// word5 backup and restore: every game's history in one file.
// It takes all "word5.stats.<game>" keys, so a new game is included without any change here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Backup = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // day arithmetic for rebuilding streaks; looked up when needed so script order does not matter
  function clock() { return typeof module === 'object' && module.exports ? require('./clock.js') : self.W5Clock; }
  var PREFIX = 'word5.stats.', GAME = /^[a-z0-9]+$/;

  function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isStats(s) { return isObject(s) && s.v === 1 && (s.progress === undefined || isObject(s.progress)) && (s.results === undefined || isObject(s.results)); }

  // All games held in a Storage object, as { game: stats }. Unreadable entries are skipped.
  function collect(storage) {
    var games = {};
    for (var i = 0; i < storage.length; i++) {
      var k = storage.key(i);
      if (k.indexOf(PREFIX) !== 0 || !GAME.test(k.slice(PREFIX.length))) continue;
      try { var s = JSON.parse(storage.getItem(k)); if (isStats(s)) games[k.slice(PREFIX.length)] = s; } catch (e) {}
    }
    return games;
  }

  function create(storage, nowMs) { return JSON.stringify({ app: 'word5', format: 1, made: new Date(nowMs).toISOString(), games: collect(storage) }); }

  // Returns { made, games } or throws an Error with a message fit to show the player.
  function read(text) {
    var d;
    try { d = JSON.parse(text); } catch (e) { d = null; }
    if (!isObject(d) || d.app !== 'word5' || !isObject(d.games)) throw new Error('that is not a word5 backup file.');
    if (d.format !== 1) throw new Error('that backup was made by a newer word5. reload this page and try again.');
    var names = Object.keys(d.games);
    if (!names.length) throw new Error('that backup holds no game history.');
    names.forEach(function (g) { if (!GAME.test(g) || !isStats(d.games[g])) throw new Error('that backup file is damaged.'); });
    return { made: String(d.made || ''), games: d.games };
  }

  // Puzzles with any progress, for telling the player what they are about to replace.
  function puzzles(stats) { return stats ? Object.keys(stats.progress || {}).length : 0; }

  // Replaces the history of each game in the backup. Games not in the backup are left alone.
  // If any write fails, everything is put back as it was.
  function restore(storage, backup) {
    var before = {};
    Object.keys(backup.games).forEach(function (g) { before[g] = storage.getItem(PREFIX + g); });
    try {
      Object.keys(backup.games).forEach(function (g) { storage.setItem(PREFIX + g, JSON.stringify(backup.games[g])); });
    } catch (e) {
      Object.keys(before).forEach(function (g) {
        if (before[g] === null) storage.removeItem(PREFIX + g); else storage.setItem(PREFIX + g, before[g]);
      });
      throw new Error('this browser would not save the history, so nothing was changed.');
    }
  }

  // ---------- merging ----------
  // A puzzle counted for the streak when it was finished on its own day without being abandoned (stats.js).
  function counted(stats, date) { return !!stats.results && stats.results[date] !== undefined; }

  // True when record a should win over record b for the same puzzle (David, 2026-12-26):
  // a finished one beats an unfinished one; then the one that counted for the streak; then the better
  // score; then the shorter time where both recorded one ("elapsed"); otherwise the one already here (b).
  function better(a, sa, b, sb, date) {
    if (!!a.done !== !!b.done) return !!a.done;
    if (!a.done) return false;
    if (counted(sa, date) !== counted(sb, date)) return counted(sa, date);
    var x = +a.score || 0, y = +b.score || 0;
    if (x !== y) return x > y;
    if (typeof a.elapsed === 'number' && typeof b.elapsed === 'number' && a.elapsed !== b.elapsed) return a.elapsed < b.elapsed;
    return false;
  }

  // Merges two histories of one game and returns a new stats object. Puzzles are matched by date and the
  // winner (see better) is kept whole. The totals are then REBUILT from the kept puzzles, never added, so a
  // puzzle held on both devices counts once: played and wins from own-day results, archive counts from
  // finished puzzles that did not count for the streak, streaks by replaying the counted days in order.
  // Best streak and best accumulator never drop below what either history had recorded.
  function mergeStats(here, there) {
    var C = clock(), out = JSON.parse(JSON.stringify(Object.assign({}, there, here)));
    var progress = {}, results = {};
    var dates = {};
    [here, there].forEach(function (s) { Object.keys(s.progress || {}).forEach(function (d) { dates[d] = 1; }); Object.keys(s.results || {}).forEach(function (d) { dates[d] = 1; }); });
    Object.keys(dates).sort().forEach(function (d) {
      var a = (here.progress || {})[d], b = (there.progress || {})[d], keep, from;
      if (a && b) { if (better(b, there, a, here, d)) { keep = b; from = there; } else { keep = a; from = here; } }
      else if (a) { keep = a; from = here; } else if (b) { keep = b; from = there; }
      else { // a result with no saved puzzle: keep the better score
        var ra = (here.results || {})[d], rb = (there.results || {})[d];
        results[d] = ra === undefined ? rb : rb === undefined ? ra : Math.max(ra, rb); return;
      }
      progress[d] = keep;
      if (from && counted(from, d)) results[d] = from.results[d];
    });
    var played = 0, wins = 0, ap = 0, aw = 0;
    Object.keys(results).forEach(function (d) { played++; if (progress[d] ? progress[d].won : false) wins++; });
    Object.keys(progress).forEach(function (d) {
      var p = progress[d];
      if (p.done && results[d] === undefined) { ap++; if (p.won) aw++; }
    });
    var streak = 0, acc = 0, last = null, bestS = 0, bestA = 0;
    Object.keys(results).sort().forEach(function (d) {
      if (last && C.dayNumber(d) === C.dayNumber(last) + 1) { streak++; acc += results[d]; } else { streak = 1; acc = results[d]; }
      last = d; bestS = Math.max(bestS, streak); bestA = Math.max(bestA, acc);
    });
    out.progress = progress; out.results = results;
    out.played = played; out.wins = wins; out.archivePlayed = ap; out.archiveWins = aw;
    out.streak = streak; out.accumulator = acc; out.lastStreakDate = last;
    out.bestStreak = Math.max(bestS, here.bestStreak || 0, there.bestStreak || 0);
    out.bestAccumulator = Math.max(bestA, here.bestAccumulator || 0, there.bestAccumulator || 0);
    return out;
  }

  // Merges each game in the backup into what is stored here. Games not in the backup are left alone.
  // Same safety as restore: if any write fails, everything is put back.
  function merge(storage, backup) {
    var here = collect(storage), merged = {};
    Object.keys(backup.games).forEach(function (g) { merged[g] = here[g] ? mergeStats(here[g], backup.games[g]) : backup.games[g]; });
    restore(storage, { games: merged });
  }

  return { merge: merge, mergeStats: mergeStats, collect: collect, create: create, read: read, puzzles: puzzles, restore: restore };
});
