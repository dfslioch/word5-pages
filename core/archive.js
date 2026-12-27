// word5 archive list, shared by every game: one month at a time, with shortcuts above it.
// A game supplies its first puzzle date, today's date, the puzzle on screen, a status
// function and what to do when a date is chosen. Puzzle #1 is the first date.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./clock.js'));
  else root.W5Archive = factory(root.W5Clock);
})(typeof self !== 'undefined' ? self : this, function (Clock) {
  'use strict';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // Months are "YYYY-MM" strings, so they compare correctly as text.
  function shiftMonth(month, n) {
    var total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
    var m = total % 12 + 1;
    return Math.floor(total / 12) + '-' + (m < 10 ? '0' : '') + m;
  }
  function monthName(month) { return MONTHS[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4); }
  function number(start, date) { return Clock.dayNumber(date) - Clock.dayNumber(start) + 1; }

  // The playable dates of one month, newest first.
  function monthDates(month, start, today) {
    var out = [], d = shiftMonth(month, 1) + '-01';
    for (d = Clock.addDays(d, -1); d.slice(0, 7) === month; d = Clock.addDays(d, -1)) if (d >= start && d <= today) out.push(d);
    return out;
  }

  // isDone(date) -> true once that puzzle is finished (won or lost). "Unfinished" includes never opened.
  // latestOpen leaves out today, which has its own shortcut.
  function shortcuts(start, today, isDone) {
    var firstOpen = null, latestOpen = null, d;
    for (d = start; d <= today; d = Clock.addDays(d, 1)) {
      if (isDone(d)) continue;
      if (!firstOpen) firstOpen = d;
      if (d < today) latestOpen = d;
    }
    return { first: start, today: today, firstOpen: firstOpen, latestOpen: latestOpen };
  }

  // For a result pop-up: a button that goes to the oldest puzzle not yet finished, if there is one.
  // o = { start, today, current, progress: stats.progress, onOpen(date) }
  function offerNext(body, o) {
    var done = o.progress || {};
    var date = shortcuts(o.start, o.today, function (d) { return d === o.current || !!(done[d] && (done[d].done || done[d].over)); }).firstOpen;
    if (!date) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'w5-btn ' + (o.block ? 'w5-block' : 'w5-next');
    b.textContent = 'play from archive (#' + number(o.start, date) + ')';
    b.onclick = function () { o.onOpen(date); };
    body.appendChild(b);
  }

  // o = { start, today, current, status(date) -> { text, done }, onOpen(date) }
  function render(body, o) {
    function make(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
    function button(cls, text, fn) { var b = make('button', cls, text); b.type = 'button'; if (fn) b.onclick = fn; else b.disabled = true; return b; }

    var jump = shortcuts(o.start, o.today, function (d) { return o.status(d).done; });
    var short = make('div', 'w5-jumps');
    [['first', jump.first], ['today', jump.today], ['first unfinished', jump.firstOpen], ['latest unfinished', jump.latestOpen]].forEach(function (s) {
      short.appendChild(button('w5-jump', s[0] + (s[1] ? ' #' + number(o.start, s[1]) : ''), s[1] && function () { o.onOpen(s[1]); }));
    });

    var nav = make('div', 'w5-months'), list = make('div', 'w5-archive');
    var first = o.start.slice(0, 7), last = o.today.slice(0, 7);
    function show(month, focus) {
      nav.textContent = ''; list.textContent = '';
      var prev = button('w5-step', '<', month > first && function () { show(shiftMonth(month, -1), '<'); });
      var next = button('w5-step', '>', month < last && function () { show(shiftMonth(month, 1), '>'); });
      prev.setAttribute('aria-label', 'earlier month'); next.setAttribute('aria-label', 'later month');
      var title = make('strong', '', monthName(month)); title.setAttribute('aria-live', 'polite');
      nav.appendChild(prev); nav.appendChild(title); nav.appendChild(next);
      monthDates(month, o.start, o.today).forEach(function (d) {
        var row = button('w5-day' + (d === o.current ? ' current' : ''), '', function () { o.onOpen(d); });
        row.appendChild(make('span', '', '#' + number(o.start, d) + ' \u00b7 ' + d + (d === o.today ? ' (today)' : '')));
        row.appendChild(make('span', '', o.status(d).text));
        list.appendChild(row);
      });
      // keep keyboard focus on the arrow that was used (the buttons are rebuilt)
      if (focus) { var again = focus === '<' ? prev : next; if (!again.disabled) again.focus(); }
    }

    body.textContent = '';
    body.appendChild(short); body.appendChild(nav); body.appendChild(list);
    var open = (o.current || o.today).slice(0, 7); // open on the month of the puzzle being played
    show(open < first ? first : open > last ? last : open);
  }

  return { shiftMonth: shiftMonth, monthName: monthName, number: number, monthDates: monthDates, shortcuts: shortcuts, offerNext: offerNext, render: render };
});
