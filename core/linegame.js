// Game screen for line5. The whole game (start grid and every refill) is prebuilt; the browser
// finds the one word on the grid, times the player and animates the refills.
(function () {
  'use strict';
  var GAME = 'line5';
  var ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, words, stats, prog, ticker;
  var grid, current; // the grid now, and the one word on it { word, cells }
  var boardEl, boxEl, wordEl, statsEl, timeEl, actionEl;
  var runFrom = null, savedAt = 0, busy = false; // runFrom: when the clock last ran, null while paused
  var todayMode = !new URLSearchParams(location.search).get('d');

  W5Shell.init({ game: GAME, title: GAME, onHelp: helpBody, onArchive: archiveBody, onShare: shareFromMenu });

  // ---------- start-up ----------
  W5Clock.sync(ROOT + 'games.json').then(function () {
    return fetch(PZ + 'index.json').then(function (r) { return r.json(); });
  }).then(function (m) {
    meta = m; stats = W5Stats.load(GAME);
    var today = W5Clock.today();
    date = new URLSearchParams(location.search).get('d') || today;
    if (todayMode) { var open = unfinishedBefore(today); if (open) date = open; } // never replace a game in progress
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < meta.start || date > meta.through) return say('there is no puzzle for that date.');
    if (!W5Clock.isRevealed(date)) return say('that puzzle is not available yet.');
    return fetch(PZ + date.slice(0, 7) + '.json').then(function (r) { return r.json(); }).then(function (month) {
      puzzle = month.days[date];
      return W5Shell.loadAllowed('v' + month.list.slice(1));
    }).then(function (set) {
      words = set;
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, step: 0, elapsed: 0, hints: 0, times: [], words: [], done: false, score: 0 };
      replay(); render(); watchRollover(); prefetchNextMonth(today);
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
        if (prog.done || !prog.startedDate) { location.reload(); return; }
        if (!document.querySelector('.c5-banner')) banner();
      }
      schedule();
    };
    var schedule = function () { setTimeout(check, Math.min(W5Clock.msUntilNextDay() + 500, 3600000)); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    schedule();
  }

  // Rebuild the grid as it stands after the words already found.
  function replay() {
    grid = W5Marks.rot13(puzzle.g);
    current = W5Line.only(grid, words);
    for (var i = 0; i < prog.step && i < puzzle.s.length; i++) {
      grid = W5Line.refill(grid, current.cells, puzzle.s[i][0], W5Marks.rot13(puzzle.s[i][1])).grid;
      current = W5Line.only(grid, words);
    }
  }

  // ---------- time ----------
  // The clock starts when the first word is found and stops while the app is out of sight; the grid
  // is covered until the player resumes. It is saved as it goes, so closing the app loses nothing.
  function running() { return prog && prog.startedDate && !prog.done; }
  function collect() {
    if (runFrom === null) return;
    var now = W5Clock.now();
    prog.elapsed += Math.max(0, now - runFrom); runFrom = now;
  }
  function pause() {
    if (!running() || runFrom === null) return;
    collect(); runFrom = null; save(); clearInterval(ticker); cover();
  }
  function start() {
    runFrom = W5Clock.now(); clearInterval(ticker); ticker = setInterval(tick, 100); tick();
  }
  function tick() {
    if (!running() || runFrom === null) return;
    collect();
    if (runFrom - savedAt > 1000) { savedAt = runFrom; save(); }
    drawTimes();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);

  function total() {
    var t = prog.times.reduce(function (a, b) { return a + b; }, 0);
    if (running()) t += W5Line.seconds(prog.elapsed) + prog.hints * W5Line.HINT_SECONDS;
    return t;
  }
  function clockText(s) { var m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); }
  function drawTimes() {
    if (timeEl) timeEl.textContent = prog.done ? 'finished ' + clockText(total()) : prog.startedDate ? clockText(total()) : 'clock starts at your first word';
  }
  function save() { stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats); }

  // ---------- rendering ----------
  function render() {
    app.textContent = ''; runFrom = null; clearInterval(ticker);
    timeEl = el('span');
    app.appendChild(el('div', { 'class': 'c5-meta' }, [el('span', { text: GAME + ' #' + puzzle.n }), timeEl]));
    statsEl = el('div', { 'class': 'gr-stats', 'aria-live': 'polite' });
    wordEl = el('div', { 'class': 'gr-word', 'aria-live': 'polite' });
    boardEl = el('div', { 'class': 'gr-board ln-board', 'aria-label': 'letter grid' });
    boxEl = el('div', { 'class': 'c5-boardbox gr-box' }, [boardEl]);
    actionEl = el('div', { 'class': 'gr-actions' });
    [statsEl, wordEl, boxEl, actionEl].forEach(function (e) { app.appendChild(e); });
    drawBoard(); drawStatus(); listen();
    if (todayMode && date < W5Clock.today()) banner();
    if (running()) cover(); // come back to a covered grid: the clock waits for "resume"
  }
  function banner() {
    if (todayDone()) return;
    var today = W5Clock.today(), b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
    var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + GAME + '/?d=' + today, today); };
    b.appendChild(go); app.insertBefore(b, app.firstChild);
  }
  function cover() {
    if (boxEl.querySelector('.ln-cover')) return;
    var go = el('button', { type: 'button', 'class': 'w5-btn', text: 'resume' });
    var c = el('div', { 'class': 'ln-cover' }, [el('p', { text: 'paused' }), go]);
    go.onclick = function () { c.remove(); boardEl.style.visibility = ''; start(); };
    boardEl.style.visibility = 'hidden'; boxEl.appendChild(c);
  }
  function drawBoard() {
    boardEl.textContent = '';
    for (var i = 0; i < grid.length; i++)
      boardEl.appendChild(el('button', { type: 'button', 'class': 'gr-tile', 'data-i': String(i), text: grid[i],
        'aria-label': grid[i] + ', row ' + (Math.floor(i / 5) + 1) + ' column ' + (i % 5 + 1) }));
  }
  function drawStatus() {
    var n = prog.times.length;
    statsEl.textContent = prog.done ? 'all ' + W5Line.ROUNDS + ' found \u00b7 score ' + prog.score : 'word ' + (n + 1) + ' of ' + W5Line.ROUNDS + (prog.hints ? ' \u00b7 hints ' + prog.hints : '');
    actionEl.textContent = '';
    if (prog.done) button('result', showResult);
    else button('hint +' + W5Line.HINT_SECONDS + ' s', hint);
    drawTimes();
  }
  function button(label, fn) { var b = el('button', { type: 'button', 'class': 'w5-btn', text: label }); b.onclick = fn; actionEl.appendChild(b); return b; }
  function note(t) { if (wordEl) wordEl.textContent = t; }
  function classOn(cells, name, ms) {
    var tiles = cells.map(function (c) { return boardEl.children[c]; });
    tiles.forEach(function (t) { t.classList.add(name); });
    setTimeout(function () { tiles.forEach(function (t) { t.classList.remove(name); }); }, ms);
  }
  // Flashes the word's tiles all together, so which end it reads from is still to be worked out.
  function hint() {
    // before the first word the clock is not running, but a hint still costs its seconds
    if (prog.done || busy || (prog.startedDate && runFrom === null)) return;
    prog.hints++; save(); classOn(current.cells, 'found', 900); drawStatus();
  }

  // ---------- input ----------
  // Swipe a line: press on a tile at one end, drag at least to the middle one, lift.
  function listen() {
    var down = null, path = [];
    function tileAt(e, strict) {
      var hit = document.elementFromPoint(e.clientX, e.clientY);
      hit = hit && hit.closest('.gr-tile');
      if (!hit || !boardEl.contains(hit)) return null;
      if (strict) { // only the middle of a tile counts, so diagonals don't clip corners
        var r = hit.getBoundingClientRect(), dx = e.clientX - r.x - r.width / 2, dy = e.clientY - r.y - r.height / 2;
        if (dx * dx + dy * dy > r.width * r.width * 0.16) return null;
      }
      return Number(hit.getAttribute('data-i'));
    }
    function mark() { Array.prototype.forEach.call(boardEl.children, function (t, i) { t.classList.toggle('on', path.indexOf(i) >= 0); }); }
    function spell() { return path.map(function (i) { return grid[i]; }).join(''); }

    boardEl.onpointerdown = function (e) {
      var i = tileAt(e, false);
      if (i === null || e.button || prog.done || busy) return;
      e.preventDefault(); boardEl.setPointerCapture(e.pointerId);
      down = i; path = [i]; mark(); note(spell());
    };
    boardEl.onpointermove = function (e) {
      if (down === null) return;
      var i = tileAt(e, true);
      if (i === null) return;
      var p = i === down ? [i] : W5Line.swipe(down, i);
      if (p) { path = W5Line.whole(p); mark(); note(spell()); } // the whole line lights up from the third tile
    };
    boardEl.onpointerup = function () {
      if (down === null) return;
      down = null;
      var cells = path, w = spell(); path = []; mark();
      if (cells.length < W5Line.SIZE) return note('');
      if (w === current.word) return found(cells);
      note(w + ' \u00b7 not it'); classOn(cells, 'wrong', 400);
    };
    boardEl.onpointercancel = function () { down = null; path = []; mark(); note(''); };
  }

  function found(cells) {
    var word = current.word, step = prog.step, last = prog.times.length === W5Line.ROUNDS - 1;
    collect();
    if (!prog.startedDate) { // the first word is free: the clock starts now
      prog.startedDate = W5Clock.today(); prog.times.push(prog.hints * W5Line.HINT_SECONDS); start();
    } else prog.times.push(W5Line.seconds(prog.elapsed) + prog.hints * W5Line.HINT_SECONDS);
    prog.playedDate = W5Clock.today(); prog.words.push(word); prog.elapsed = 0; prog.hints = 0;
    note(word + ' \u2713');

    var next = null;
    if (last) {
      prog.done = true; runFrom = null; clearInterval(ticker);
      prog.score = W5Line.score(prog.times.reduce(function (a, b) { return a + b; }, 0));
      stats = W5Stats.withProgress(stats, date, prog);
      stats = W5Stats.recordResult(stats, { puzzleDate: date, startedDate: prog.abandoned ? 'abandoned' : prog.startedDate, won: prog.score >= W5Line.WIN, score: prog.score });
      W5Stats.save(GAME, stats);
    } else {
      next = W5Line.refill(grid, current.cells, puzzle.s[step][0], W5Marks.rot13(puzzle.s[step][1]));
      prog.step++; save(); // saved before the animation, so closing mid-way loses nothing
    }
    animate(cells, next, puzzle.s[step] && puzzle.s[step][0]);
  }

  // The word turns teal and vanishes, then the other tiles and the new letters slide into place.
  function animate(cells, next, from) {
    busy = true;
    var tiles = cells.map(function (c) { return boardEl.children[c]; });
    tiles.forEach(function (t) { t.classList.add('found'); });
    setTimeout(function () { tiles.forEach(function (t) { t.classList.add('gone'); }); }, 140);
    setTimeout(function () {
      if (!next) { busy = false; drawStatus(); showResult(); return; }
      var a = boardEl.children[0].getBoundingClientRect(), b = boardEl.children[6].getBoundingClientRect(), pitch = b.x - a.x;
      grid = next.grid; current = W5Line.only(grid, words);
      drawBoard(); drawStatus();
      var dx = from === 'l' ? -1 : from === 'r' ? 1 : 0, dy = from === 't' ? -1 : from === 'b' ? 1 : 0;
      var sliding = Array.prototype.filter.call(boardEl.children, function (t, i) {
        if (!next.moved[i]) return false;
        t.style.transform = 'translate(' + dx * next.moved[i] * pitch + 'px,' + dy * next.moved[i] * pitch + 'px)';
        return true;
      });
      void boardEl.offsetWidth; // the start positions must be laid out before they can be animated
      sliding.forEach(function (t) { t.style.transition = 'transform .25s ease-out'; t.style.transform = ''; });
      setTimeout(function () { busy = false; }, 260);
    }, 240);
  }

  // ---------- result and sharing ----------
  var resultPanel;
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function shareText() {
    return [GAME + ' #' + puzzle.n + '  ' + plural(prog.score, 'point'), 'total ' + total() + ' s']
      .concat(prog.times.map(function (t, i) { return (i + 1) + '. \u25a0\u25a0\u25a0\u25a0\u25a0 ' + t + ' s'; }))
      .concat('https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date).join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today());
    b.textContent = '';
    var t = el('table', { 'class': 'ln-times' });
    prog.words.forEach(function (w, i) {
      t.appendChild(el('tr', {}, [el('td', { text: String(i + 1) }), el('td', { text: w }), el('td', { text: prog.times[i] + ' s' })]));
    });
    b.appendChild(t);
    b.appendChild(el('p', { text: 'total ' + total() + ' s' }));
    var why = prog.abandoned ? 'you left this puzzle part-way, so it cannot contribute to your streak.'
      : prog.startedDate !== date ? 'archive game: archive games cannot contribute to a streak.' : '';
    b.appendChild(el('p', { text: why ? 'score ' + prog.score + ' \u00b7 ' + why : 'score ' + prog.score + ' \u00b7 streak ' + now.streak + ' \u00b7 accumulator ' + now.accumulator }));
    var btn = el('button', { type: 'button', 'class': 'w5-btn w5-block', text: 'copy to share' });
    btn.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(shareText()) : Promise.reject()).then(function () { btn.textContent = 'copied'; }, function () { window.prompt('copy this result:', shareText()); });
    };
    b.appendChild(btn); W5Archive.offerNext(b, { start: meta.start, today: W5Clock.today(), current: date, progress: stats.progress, onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); } });
    b.appendChild(el('pre', { text: shareText() }));
    resultPanel.open();
  }
  function shareFromMenu() {
    if (prog && prog.done) return showResult();
    note('finish first to share');
  }

  // ---------- leaving, archive, help ----------
  var archivePanelClose = null;
  // Has today's puzzle been finished? Then there is no "new puzzle" to announce while an earlier one is open.
  function todayDone() { var t = (W5Stats.load(GAME).progress || {})[W5Clock.today()]; return !!(t && t.done); }
  function leave(url, target) {
    if (target === date) { if (archivePanelClose) archivePanelClose(); return; }
    if (running()) {
      if (!window.confirm('Leave this puzzle? It is saved and its clock stops' + (W5Clock.today() === date ? ', but it will no longer count towards your streak.' : '.'))) return;
      collect(); runFrom = null; prog.abandoned = true; save();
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
        if (!p || !p.startedDate) return { text: '', done: false };
        return { text: p.done ? p.score + ' pts' : 'in progress', done: p.done };
      },
      onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); }
    });
  }
  function helpBody(body) {
    W5Shell.helpDoc(body, {
      objective: 'Find ' + W5Line.ROUNDS + ' hidden words as quickly as possible.',
      gameplay: [
        'There is exactly one five-letter word on the grid. It lies in a straight line: a row, a column or a corner-to-corner diagonal, reading in either direction. Start on its first letter and swipe at least as far as the third: the rest of the line is filled in for you.',
        'Its tiles vanish, the grid closes up and new letters come in, leaving one new word. Find ' + W5Line.ROUNDS + ' words. The words are everyday words, and everyone gets the same ones.',
        'The first word is untimed: the clock starts when you find it, though a hint on it still counts. It stops if you leave the app, and the grid is covered until you resume.',
        'A wrong line costs nothing but time. A hint flashes the word\u2019s tiles, not which way it reads, and adds ' + W5Line.HINT_SECONDS + ' seconds.'],
      scoring: [
        'Score: under 1 minute 5 points, under 2 minutes 4, under 3 minutes 3, and so on. ' + W5Line.WIN + ' points or more counts as a win.',
        'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day; archive puzzles never count.']
    });
  }
})();
