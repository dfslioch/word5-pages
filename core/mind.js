// mind5 engine: Mastermind-style marking of a five-letter guess, and the score.
//   counts(guess, hidden) -> { g, o }   g = letters right and in the right place, o = right letter, wrong place.
// Counted exactly as clue5 marks a guess (W5Marks.feedback: each hidden letter is used at most once, greens first),
// but only the NUMBERS are shown, never which letters they refer to.
//   score(guesses) -> 5 points at par (10 guesses), +1 per guess under, -1 per guess over, never below 0.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./marks.js'));
  else root.W5Mind = factory(root.W5Marks);
})(typeof self !== 'undefined' ? self : this, function (Marks) {
  'use strict';
  var LENGTH = 5, PAR = 10, BASE = 5;
  function counts(guess, hidden) {
    var fb = Marks.feedback(guess, hidden), g = 0, o = 0;
    for (var i = 0; i < fb.length; i++) { if (fb[i] === 'g') g++; else if (fb[i] === 'y') o++; }
    return { g: g, o: o };
  }
  function score(guesses) { return Math.max(0, BASE + PAR - guesses); }
  return { LENGTH: LENGTH, PAR: PAR, BASE: BASE, counts: counts, score: score };
});
