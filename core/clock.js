// word5 clock: everything is UTC ("GMT"). A puzzle's day starts at 00:00 UTC.
// The device clock may be wrong (or changed to peek at tomorrow's puzzle), so
// after one network fetch we correct it using the server's HTTP Date header.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W5Clock = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var offsetMs = 0; // server time minus device time

  function utcDate(ms) { return new Date(ms).toISOString().slice(0, 10); } // "YYYY-MM-DD"
  function dayNumber(dateISO) { // whole days since 1970-01-01 for a "YYYY-MM-DD" string
    var p = dateISO.split('-');
    return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
  }
  function addDays(dateISO, n) { return new Date((dayNumber(dateISO) + n) * 86400000).toISOString().slice(0, 10); }
  function now() { return Date.now() + offsetMs; }
  function today() { return utcDate(now()); }
  // A puzzle for dateISO may be shown once its UTC day has begun.
  function isRevealed(dateISO, nowMs) { return dayNumber(dateISO) * 86400000 <= (nowMs == null ? now() : nowMs); }
  function msUntilNextDay(nowMs) { var t = nowMs == null ? now() : nowMs; return (Math.floor(t / 86400000) + 1) * 86400000 - t; }

  // Learn the offset from the server's Date header (one small request). Games wait for this before they
  // start, so it must never hold them up: after SYNC_WAIT_MS they carry on with the device clock (a wifi
  // dead zone can leave a request hanging for a minute), and a late answer still corrects the offset.
  var SYNC_WAIT_MS = 1500;
  function sync(url) {
    var sent = Date.now();
    var asked = fetch(url || './', { method: 'HEAD', cache: 'no-store' }).then(function (r) {
      var d = r.headers.get('Date'); if (!d) return offsetMs;
      var server = Date.parse(d), mid = (sent + Date.now()) / 2;
      if (!isNaN(server)) offsetMs = server - mid; // header has 1 s resolution: good enough for a day boundary
      return offsetMs;
    }).catch(function () { return offsetMs; }); // offline: trust the device clock
    var patience = new Promise(function (resolve) { setTimeout(function () { resolve(offsetMs); }, SYNC_WAIT_MS); });
    return Promise.race([asked, patience]);
  }
  return { utcDate: utcDate, dayNumber: dayNumber, addDays: addDays, now: now, today: today,
           isRevealed: isRevealed, msUntilNextDay: msUntilNextDay, sync: sync,
           _setOffset: function (o) { offsetMs = o; } };
});
