// What grid5 and plan5 say when you find an obscure word (accepted, but not in the answer list).
// Add lines freely: one string each, keep them short. They are picked at random for fun only;
// nothing about a puzzle or a score depends on which one appears.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Remarks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var LINES = [
    'nice',
    'very nice',
    'good find',
    'ooh, tidy',
    'sharp eyes',
    'that\u2019s a keeper',
    'not one you hear every day',
    'get you',
    'look who\u2019s been reading',
    'oh, you\u2019re a little bookworm aren\u2019t you',
    'did you just make that up? apparently not',
    'someone swallowed a dictionary',
    'show-off',
    'use it in a sentence. go on.',
    'your scrabble friends must love you',
    'i had to look that one up',
    'fancy',
    'now you\u2019re just showing off',
    'the librarian nods approvingly',
    'really? all right then'
  ];
  var last = -1;
  // a different line from last time
  function pick() {
    var i = Math.floor(Math.random() * (LINES.length - (last < 0 ? 0 : 1)));
    if (last >= 0 && i >= last) i++;
    last = i;
    return LINES[i];
  }
  return { LINES: LINES, pick: pick };
});
