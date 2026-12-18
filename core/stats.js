// word5 stats: one localStorage key per game, e.g. "word5.stats.clue5".
// Pure functions (blank, recordResult, currentStreak) plus a thin storage wrapper.
//
// Rules (CLAUDE.md, 2026-12-17):
//  - A streak day needs the puzzle STARTED on its own UTC day and COMPLETED
//    (a 0-point finish still counts; a loss scores 0 and does not break the streak).
//  - Archive plays (started on any other day) never touch streak or accumulator.
//  - Accumulator = sum of daily scores across the current streak; resets when the streak breaks.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./clock.js'));
  else root.W5Stats = factory(root.W5Clock);
})(typeof self !== 'undefined' ? self : this, function (Clock) {
  'use strict';

  function blank() {
    return { v: 1, played: 0, wins: 0, archivePlayed: 0, archiveWins: 0,
             streak: 0, bestStreak: 0, accumulator: 0, bestAccumulator: 0,
             lastStreakDate: null, results: {} /* puzzleDate -> score, own-day plays only */,
             progress: {} /* puzzleDate -> { startedDate, guesses: [...], done, won, score } so a refresh restores the game */ };
  }

  // r = { puzzleDate, startedDate, won, score }  (all dates "YYYY-MM-DD", UTC)
  // Returns a new stats object; never mutates the input.
  function recordResult(stats, r) {
    var s = JSON.parse(JSON.stringify(stats || blank()));
    var ownDay = r.startedDate === r.puzzleDate;
    if (!ownDay) { s.archivePlayed++; if (r.won) s.archiveWins++; return s; }
    if (s.results[r.puzzleDate] !== undefined) return s; // each puzzle counts once
    s.played++; if (r.won) s.wins++;
    s.results[r.puzzleDate] = r.score;
    var prev = s.lastStreakDate;
    if (prev && Clock.dayNumber(r.puzzleDate) === Clock.dayNumber(prev) + 1) { s.streak++; s.accumulator += r.score; }
    else if (!prev || Clock.dayNumber(r.puzzleDate) > Clock.dayNumber(prev)) { s.streak = 1; s.accumulator = r.score; }
    else return s; // an older day completed late: counted in played/results, no streak change
    s.lastStreakDate = r.puzzleDate;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    s.bestAccumulator = Math.max(s.bestAccumulator, s.accumulator);
    return s;
  }

  // What to DISPLAY today: a streak whose last day is before yesterday has already broken.
  function currentStreak(stats, todayISO) {
    if (!stats.lastStreakDate) return { streak: 0, accumulator: 0 };
    var gap = Clock.dayNumber(todayISO) - Clock.dayNumber(stats.lastStreakDate);
    return gap <= 1 ? { streak: stats.streak, accumulator: stats.accumulator } : { streak: 0, accumulator: 0 };
  }

  // Today's challenge in one game, for the entry page: state is 'new', 'started' or 'done'.
  // streak is 0 if there is none to keep; safe means today's finish has already counted.
  function todayStatus(stats, todayISO) {
    var p = (stats.progress || {})[todayISO];
    var state = p && p.done ? 'done' : p && (p.startedDate || p.swaps) ? 'started' : 'new';
    var streak = currentStreak(stats, todayISO).streak, safe = stats.lastStreakDate === todayISO;
    // finished or left part-way without counting: today can no longer extend the streak
    if (!safe && p && (p.done || p.abandoned)) streak = 0;
    return { state: state, streak: streak, safe: safe };
  }

  // Per-puzzle progress lives in the same localStorage object as the stats.
  // Every finished game, whether played on its own day or from the archive. Streaks stay own-day only.
  function totals(stats) {
    return { played: (stats.played || 0) + (stats.archivePlayed || 0), wins: (stats.wins || 0) + (stats.archiveWins || 0) };
  }

  function getProgress(stats, puzzleDate) { return (stats.progress || {})[puzzleDate] || null; }
  function withProgress(stats, puzzleDate, p) { var s = JSON.parse(JSON.stringify(stats)); s.progress = s.progress || {}; s.progress[puzzleDate] = p; return s; }

  function key(game) { return 'word5.stats.' + game; }
  function load(game) {
    try { var t = localStorage.getItem(key(game)); return t ? Object.assign(blank(), JSON.parse(t)) : blank(); }
    catch (e) { return blank(); }
  }
  function save(game, stats) { try { localStorage.setItem(key(game), JSON.stringify(stats)); } catch (e) {} }

  return { blank: blank, recordResult: recordResult, currentStreak: currentStreak, todayStatus: todayStatus, totals: totals, getProgress: getProgress, withProgress: withProgress, load: load, save: save };
});
