// word5 backup and restore: every game's history in one file.
// It takes all "word5.stats.<game>" keys, so a new game is included without any change here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Backup = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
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

  return { collect: collect, create: create, read: read, puzzles: puzzles, restore: restore };
});
