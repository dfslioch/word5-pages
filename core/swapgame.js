// Game screen for Hash5 and Mesh5. The page says which one: <body data-game="hash5">.
// The browser only READS prebuilt puzzle files; nothing is generated here.
(function () {
  'use strict';
  var GAME = document.body.getAttribute('data-game');
  var sh = W5Swap.SHAPES[GAME], ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, solution, stats, prog, selected = null, boardEl, leftEl, actionEl;
  var todayMode = !new URLSearchParams(location.search).get('d');

  W5Shell.init({ game: GAME, title: GAME, onHelp: helpBody, onArchive: archiveBody, onShare: shareFromMenu });

  // ---------- start-up ----------
  W5Clock.sync(ROOT + 'games.json').then(function () {
    return fetch(PZ + 'index.json').then(function (r) { return r.json(); });
  }).then(function (m) {
    meta = m; stats = W5Stats.load(GAME);
    var today = W5Clock.today();
    date = new URLSearchParams(location.search).get('d') || today;
    // never replace a game in progress
    if (todayMode) { var open = unfinishedBefore(today); if (open) date = open; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < meta.start || date > meta.through) return say('there is no puzzle for that date.');
    if (!W5Clock.isRevealed(date)) return say('that puzzle is not available yet.');
    return fetch(PZ + date.slice(0, 7) + '.json').then(function (r) { return r.json(); }).then(function (month) {
      puzzle = month.days[date]; solution = W5Marks.rot13(puzzle.s);
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, cells: W5Marks.rot13(puzzle.t), used: 0, done: false, won: false, score: 0 };
      render(); watchRollover(); prefetchNextMonth(today);
    });
  }).catch(function () { say('could not load the puzzle. check your connection and try again.'); });

  function say(t) { app.textContent = ''; app.appendChild(el('p', { text: t })); }
  function unfinishedBefore(today) {
    var best = null, p = stats.progress || {};
    Object.keys(p).forEach(function (d) { if (d < today && p[d].startedDate && !p[d].done && (!best || d > best)) best = d; });
    return best;
  }
  function prefetchNextMonth(today) {
    var soon = W5Clock.addDays(today, 7).slice(0, 7);
    if (soon !== today.slice(0, 7)) fetch(PZ + soon + '.json').catch(function () {});
  }
  function watchRollover() {
    if (!todayMode) return;
    var check = function () {
      if (date < W5Clock.today()) {
        if (prog.done || !prog.used) { location.reload(); return; }
        if (!document.querySelector('.c5-banner') && !todayDone()) render();
      }
      schedule();
    };
    var schedule = function () { setTimeout(check, Math.min(W5Clock.msUntilNextDay() + 500, 3600000)); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    schedule();
  }

  function limit() { return puzzle.m + W5Swap.EXTRA; }
  function left() { return limit() - prog.used; }

  // ---------- rendering ----------
  function render() {
    app.textContent = '';
    var today = W5Clock.today();
    if (todayMode && date < today && !todayDone()) {
      var b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
      var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + GAME + '/?d=' + today, today); };
      b.appendChild(go); app.appendChild(b);
    }
    app.appendChild(el('div', { 'class': 'c5-meta' }, [el('span', { text: GAME + ' #' + puzzle.n + ' \u00b7 ' + date }), el('span', { text: 'limit ' + limit() + ' swaps' })]));
    boardEl = el('div', { 'class': 'sw-board', 'aria-label': 'board' });
    leftEl = el('div', { 'class': 'sw-left', 'aria-live': 'polite' });
    actionEl = el('div');
    app.appendChild(el('div', { 'class': 'c5-boardbox sw-box' }, [boardEl])); app.appendChild(leftEl); app.appendChild(actionEl);
    draw();
  }

  var WORDING = { g: 'right place', y: 'in this word, elsewhere', x: 'not needed here' };
  function draw() {
    var m = W5Swap.marks(sh, prog.cells, solution);
    boardEl.textContent = '';
    sh.cells.forEach(function (cell, i) {
      var locked = prog.done || m[i] === 'g';
      var t = el('button', { type: 'button', 'class': 'sw-tile' + (selected === i ? ' selected' : ''), 'data-m': m[i], 'data-i': String(i),
        text: prog.cells[i], 'aria-label': prog.cells[i] + ', row ' + (Math.floor(cell / 5) + 1) + ' column ' + (cell % 5 + 1) + ', ' + WORDING[m[i]] });
      t.style.gridRow = String(Math.floor(cell / 5) + 1); t.style.gridColumn = String(cell % 5 + 1);
      if (locked) t.setAttribute('aria-disabled', 'true'); else listen(t, i);
      boardEl.appendChild(t);
    });
    leftEl.textContent = prog.done ? (prog.won ? 'solved with ' + prog.score + ' swap' + (prog.score === 1 ? '' : 's') + ' to spare' : 'out of swaps') : 'swaps left: ' + left();
    actionEl.textContent = '';
    if (prog.done) { var rb = el('button', { type: 'button', 'class': 'w5-btn', text: 'result' }); rb.onclick = showResult; actionEl.appendChild(rb); } // brings the result back, as in the other games
  }

  // ---------- input: drag one tile onto another, or tap one and then the other ----------
  function listen(t, i) {
    var from = null, dragging = false;
    function reset() { from = null; dragging = false; t.style.transform = ''; t.classList.remove('dragging'); }
    t.onpointerdown = function (e) { if (e.button) return; from = [e.clientX, e.clientY]; dragging = false; t.setPointerCapture(e.pointerId); };
    t.onpointermove = function (e) {
      if (!from) return;
      var dx = e.clientX - from[0], dy = e.clientY - from[1];
      if (!dragging && dx * dx + dy * dy < 64) return; // a small wobble is still a tap
      dragging = true; t.classList.add('dragging'); t.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    };
    t.onpointerup = function (e) {
      if (!from) return;
      var wasDrag = dragging; reset();
      if (!wasDrag) return tap(i);
      var over = document.elementFromPoint(e.clientX, e.clientY);
      over = over && over.closest('.sw-tile');
      if (over && over.getAttribute('aria-disabled') !== 'true') doSwap(i, Number(over.getAttribute('data-i')));
    };
    t.onpointercancel = reset;
    t.onclick = function (e) { if (e.detail === 0) { tap(i); var again = boardEl.querySelector('[data-i="' + i + '"]'); if (again) again.focus(); } }; // keyboard
  }
  function tap(i) {
    if (selected === null) selected = i;
    else if (selected === i) selected = null;
    else return doSwap(selected, i);
    draw();
  }
  function doSwap(a, b) {
    selected = null;
    if (prog.done || a === b || prog.cells[a] === prog.cells[b]) return draw(); // swapping equal letters costs nothing
    if (!prog.startedDate) prog.startedDate = W5Clock.today(); // a streak day must be STARTED on its own day
    prog.playedDate = W5Clock.today();
    prog.cells = W5Swap.swap(prog.cells, a, b); prog.used++;
    var won = prog.cells === solution;
    if (won || left() <= 0) { prog.done = true; prog.won = won; prog.score = won ? left() : 0; }
    stats = W5Stats.withProgress(stats, date, prog);
    if (prog.done) stats = W5Stats.recordResult(stats, { puzzleDate: date, startedDate: prog.abandoned ? 'abandoned' : prog.startedDate, won: won, score: prog.score });
    W5Stats.save(GAME, stats);
    draw();
    if (prog.done) setTimeout(showResult, 600);
  }

  // ---------- result and sharing ----------
  var resultPanel;
  function shareText() {
    var m = W5Swap.marks(sh, prog.cells, solution), square = { get g() { return W5Shell.right(); }, y: '\ud83d\udfe7', x: '\u2b1b' }, rows = [];
    for (var r = 0; r < 5; r++) {
      var line = '';
      for (var c = 0; c < 5; c++) { var i = sh.cells.indexOf(r * 5 + c); line += i < 0 ? '\u2b1c' : square[m[i]]; }
      rows.push(line);
    }
    while (rows.length && rows[0] === '\u2b1c\u2b1c\u2b1c\u2b1c\u2b1c') rows.shift();
    var head = GAME + ' #' + puzzle.n + '  ' + (prog.won ? prog.score + ' swap' + (prog.score === 1 ? '' : 's') + ' to spare' : 'not solved');
    return [head].concat(rows, ['https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date]).join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today());
    b.textContent = '';
    b.appendChild(el('p', { text: prog.won ? 'solved in ' + prog.used + ' swaps (fewest possible: ' + puzzle.m + ').' : 'the words were ' + W5Swap.wordsOf(sh, solution).join(', ') + '.' }));
    var note = prog.abandoned ? 'you left this puzzle part-way, so it cannot contribute to your streak.'
      : prog.startedDate !== date ? 'archive game: archive games cannot contribute to a streak.' : '';
    b.appendChild(el('p', { text: note ? 'score ' + prog.score + ' \u00b7 ' + note : 'score ' + prog.score + ' \u00b7 streak ' + now.streak + ' \u00b7 accumulator ' + now.accumulator }));
    b.appendChild(el('pre', { text: shareText() }));
    var btn = el('button', { type: 'button', 'class': 'w5-btn w5-block', text: 'copy to share' });
    btn.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(shareText()) : Promise.reject()).then(function () { btn.textContent = 'copied'; }, function () { window.prompt('copy this result:', shareText()); });
    };
    b.appendChild(btn); W5Archive.offerNext(b, { start: meta.start, today: W5Clock.today(), current: date, progress: stats.progress, onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); } }); resultPanel.open();
  }
  function shareFromMenu() {
    if (prog && prog.done) return showResult();
    if (actionEl) actionEl.textContent = 'finish the puzzle to share it';
  }

  // ---------- leaving, archive, help ----------
  var archivePanelClose = null;
  // Has today's puzzle been finished? Then there is no "new puzzle" to announce while an earlier one is open.
  function todayDone() { var t = (W5Stats.load(GAME).progress || {})[W5Clock.today()]; return !!(t && t.done); }
  function leave(url, target) {
    if (target === date) { if (archivePanelClose) archivePanelClose(); return; }
    if (prog && prog.startedDate && !prog.done) {
      if (!window.confirm('Leave this puzzle? It is saved' + (W5Clock.today() === date ? ', but it will no longer count towards your streak.' : '.'))) return;
      prog.abandoned = true; stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats);
    }
    location.href = url;
  }
  function archiveBody(body, close) {
    archivePanelClose = close;
    if (!meta) { body.textContent = 'loading\u2026'; return; }
    var s = W5Stats.load(GAME);
    W5Archive.render(body, {
      start: meta.start, today: W5Clock.today(), current: date,
      status: function (d) {
        var p = W5Stats.getProgress(s, d);
        if (!p || !p.used) return { text: '', done: false };
        return { text: p.done ? (p.won ? p.score + ' spare' : 'X') : 'in progress', done: p.done };
      },
      onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); }
    });
  }
  function helpBody(body) {
    var n = sh.words.length / 2;
    W5Shell.helpDoc(body, {
      objective: 'Rearrange the tiles so that all the words read correctly (' + n + ' across and ' + n + ' down), in as few swaps as possible.',
      gameplay: [
        'Drag one tile onto another, or tap one and then the other. Each swap counts.',
        '\u2713 teal = right place (it locks). ~ orange = in the word, but elsewhere; a crossing tile may be orange for either of its words. Grey = in neither.'],
      scoring: [
        'You get ' + W5Swap.EXTRA + ' more swaps than the fewest possible. Your score is the number of swaps left over.',
        'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day and finished; archive puzzles never count.']
    });
  }
})();
