// word5 word check: what the dictionary says about a word, and when the check is allowed.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5WordCheck = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TEXT = {
    answer: 'is in the dictionary and is an acceptable answer.',
    guess: 'is in the dictionary but is excluded from answers. you can still guess it.',
    excluded: 'is in the dictionary but is excluded. word5 does not accept it.',
    unknown: 'is not in the dictionary.'
  };
  // sets = { allowed, answers, excluded } (Sets of five-letter words)
  function verdict(w, sets) {
    return sets.excluded.has(w) ? 'excluded' : sets.answers.has(w) ? 'answer' : sets.allowed.has(w) ? 'guess' : 'unknown';
  }
  // Under way: started, not finished, and either it is today's challenge or it was played today
  // (an archive one). One left unfinished on an earlier day does not lock the word check for ever.
  function underWay(p, puzzleDate, today) {
    if (p && p.ends && Date.now() >= p.ends) return false; // a timed challenge whose clock has run out
    return !!(p && p.startedDate && !p.done && (puzzleDate === today || p.playedDate === today));
  }
  return { TEXT: TEXT, verdict: verdict, underWay: underWay };
});
