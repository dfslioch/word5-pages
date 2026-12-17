// Wordle-style marks, shared by the browser games and the build-time solver.
//   feedback(guess, answer) -> string of 5 chars: 'g' right place, 'y' in the word elsewhere, 'x' not in the word.
// Duplicates are counted per word: greens use up their letter first, then each
// remaining guess letter gets a yellow only while that letter is still unused
// in the answer (left to right). So one E in the answer gives one yellow even
// if the guess has two misplaced Es, and EVERY with two misplaced Es gives two.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Marks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function feedback(guess, answer) {
    var n = guess.length, out = [], left = {}, i;
    for (i = 0; i < n; i++) {
      if (guess[i] === answer[i]) out[i] = 'g';
      else { out[i] = 'x'; left[answer[i]] = (left[answer[i]] || 0) + 1; } // answer letters not matched by a green
    }
    for (i = 0; i < n; i++) {
      if (out[i] === 'x' && left[guess[i]] > 0) { out[i] = 'y'; left[guess[i]]--; }
    }
    return out.join('');
  }
  function count(word, ch) { var c = 0; for (var i = 0; i < word.length; i++) if (word[i] === ch) c++; return c; }
  function rot13(s) { return s.replace(/[a-z]/gi, function (c) { var b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b); }); }
  return { feedback: feedback, count: count, rot13: rot13 };
});
