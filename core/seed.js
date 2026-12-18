// word5 shared seeded randomness.
//
// RULES (see CLAUDE.md): generators use ONLY this module for randomness, never
// Math.random. Everything here is pure 32-bit integer maths (Math.imul, >>> 0)
// so results are identical in every JS engine, and can be matched exactly in
// PHP if that is ever needed (mask every step to 32 bits there).
//
// The only division is by 2^32, which is exact in floating point, so the
// float output of next() is also identical everywhere.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Seed = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Seed string for one game/date, e.g. "word5|clue5|L1|G1|2027-01-01".
  // listVersion and genVersion are strings like "L1" and "G1".
  function seedString(game, listVersion, genVersion, dateISO) {
    return ['word5', game, listVersion, genVersion, dateISO].join('|');
  }

  // FNV-1a, 32 bit, over the UTF-8 bytes of the string.
  function fnv1a(str) {
    var bytes = utf8(str);
    var h = 0x811c9dc5;
    for (var i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193); // FNV prime; imul keeps the low 32 bits
    }
    return h >>> 0;
  }

  // Minimal UTF-8 encoder so we do not depend on TextEncoder being present.
  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) { // surrogate pair
        c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  // mulberry32: tiny fast PRNG with a 32-bit state.
  // Returns an object so callers can draw raw 32-bit values, bounded ints,
  // floats in [0,1) and shuffles, all from the one stream.
  function mulberry32(seed) {
    var a = seed >>> 0;
    function u32() {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    }
    return {
      u32: u32,
      next: function () { return u32() / 4294967296; },
      // Integer in [0, n). u32 * n stays below 2^53 for n < 2^21, so the
      // multiply is exact and the divide by 2^32 is exact: no rounding.
      int: function (n) {
        if (!(n >= 1 && n <= 2097152)) throw new RangeError('int(n): n must be 1..2097152');
        return Math.floor(u32() * n / 4294967296);
      },
      // In-place Fisher-Yates shuffle (fixed algorithm, so it is reproducible).
      shuffle: function (arr) {
        for (var i = arr.length - 1; i > 0; i--) {
          var j = this.int(i + 1);
          var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
      }
    };
  }

  // Convenience: RNG for one game/date/version.
  function rngFor(game, listVersion, genVersion, dateISO) {
    return mulberry32(fnv1a(seedString(game, listVersion, genVersion, dateISO)));
  }

  return { seedString: seedString, fnv1a: fnv1a, mulberry32: mulberry32, rngFor: rngFor };
});
