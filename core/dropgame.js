// Game screen for drop5. The opening board is prebuilt; new letters come from the date (core/drop.js).
// A saved game is just the paths of the words found: replaying them rebuilds the board.
(function () {
  'use strict';
  var GAME = 'drop5';
  var ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, listVersion, allowed, trie, everyday = null, stats, prog, ticker;
  var board, drawn, get, found; // the board now, letters each column has had, the supply, words so far
  var boardEl, wordEl, statsEl, listEl, clockEl, actionEl, path = [], busy = false;
  var todayMode = !new URLSearchParams(location.search).get('d');

  W5Shell.init({ game: GAME, title: GAME, onHelp: helpBody, onArchive: archiveBody, onShare: shareFromMenu });

  // ---------- start-up ----------
  W5Clock.sync(ROOT + 'games.json').then(function () {
    return fetch(PZ + 'index.json').then(function (r) { return r.json(); });
  }).then(function (m) {
    meta = m; finishExpired(); stats = W5Stats.load(GAME);
    var today = W5Clock.today();
    date = new URLSearchParams(location.search).get('d') || today;
    if (todayMode) { var open = unfinishedBefore(today); if (open) date = open; } // never replace a game in progress
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < meta.start || date > meta.through) return say('there is no puzzle for that date.');
    if (!W5Clock.isRevealed(date)) return say('that puzzle is not available yet.');
    return fetch(PZ + date.slice(0, 7) + '.json').then(function (r) { return r.json(); }).then(function (month) {
      puzzle = month.days[date];
      listVersion = 'v' + month.list.slice(1);
      return W5Shell.loadAllowed(listVersion);
    }).then(function (set) {
      allowed = set; trie = W5Grid.trie(Array.from(set));
      // the answer list tells which finds are obscure; the game works without it
      W5Shell.loadCheckLists(listVersion).then(function (l) { everyday = l.answers; }, function () {});
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, moves: [], ends: null, done: false, score: 0 };
      replay(); render(); watchRollover(); prefetchNextMonth(today);
      if (!prog.done && !W5Drop.find(board, trie, 1).length) finish();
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

  function replay() {
    board = W5Marks.rot13(puzzle.g); get = W5Drop.supply(date); found = [];
    drawn = [0, 0, 0, 0, 0, 0, 0, 0];
    // games begun before the 10-word steps keep the letters they were played with
    if (!prog.moves.length) prog.ramp = 2;
    prog.moves.forEach(function (m, k) {
      found.push(m.map(function (i) { return board[i]; }).join(''));
      board = W5Drop.drop(board, m, drawn, get, wordsBefore(k)).board;
    });
  }

  function wordsBefore(n) { return prog.ramp === 2 ? n : undefined; }

  // ---------- time ----------
  // As in grid5: the clock starts with the first word and keeps running while the app is closed.
  function finishExpired() {
    var s = W5Stats.load(GAME), changed = false;
    Object.keys(s.progress || {}).sort().forEach(function (d) {
      var p = s.progress[d];
      if (!p.done && p.ends && W5Clock.now() >= p.ends) { p.done = true; s = record(s, d, p); changed = true; }
    });
    if (changed) W5Stats.save(GAME, s);
  }
  function record(s, d, p) {
    s = W5Stats.withProgress(s, d, p);
    return W5Stats.recordResult(s, { puzzleDate: d, startedDate: p.abandoned ? 'abandoned' : p.startedDate, won: p.score >= W5Drop.WIN, score: p.score });
  }
  function save() { stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats); }
  function finish() {
    if (prog.done) return;
    prog.done = true; path = []; clearInterval(ticker);
    if (wordsPanel) wordsPanel.close();
    stats = record(stats, date, prog); W5Stats.save(GAME, stats);
    drawStatus(); showTime(); showResult();
  }
  function timeLeft() {
    var s = Math.max(0, Math.ceil((prog.ends - W5Clock.now()) / 1000)), two = function (n) { return (n < 10 ? '0' : '') + n; };
    return Math.floor(s / 3600) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
  }
  function showTime() {
    clockEl.textContent = prog.done ? 'finished' : prog.ends ? timeLeft() + ' left' : W5Drop.HOURS + ' hours from your first word';
  }
  function tick() {
    if (!prog || prog.done || !prog.ends) return;
    if (W5Clock.now() >= prog.ends) return finish();
    showTime();
  }

  // ---------- rendering ----------
  function render() {
    app.textContent = ''; path = []; clearInterval(ticker);
    clockEl = el('span');
    app.appendChild(el('div', { 'class': 'c5-meta' }, [el('span', { text: GAME + ' #' + puzzle.n }), clockEl]));
    statsEl = el('div', { 'class': 'gr-stats', 'aria-live': 'polite' });
    wordEl = el('div', { 'class': 'gr-word', 'aria-live': 'polite' });
    boardEl = el('div', { 'class': 'dr-board', 'aria-label': 'letter board' });
    actionEl = el('div', { 'class': 'gr-actions' });
    listEl = el('div', { 'class': 'gr-list', 'aria-label': 'words found' });
    [statsEl, wordEl, el('div', { 'class': 'c5-boardbox gr-box dr-box' }, [boardEl]), actionEl, listEl].forEach(function (e) { app.appendChild(e); });
    drawBoard(); drawStatus(); showTime(); listen();
    if (prog.ends && !prog.done) { tick(); ticker = setInterval(tick, 500); }
    if (todayMode && date < W5Clock.today()) banner();
  }
  function banner() {
    if (todayDone()) return;
    var today = W5Clock.today(), b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
    var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + GAME + '/?d=' + today, today); };
    b.appendChild(go); app.insertBefore(b, app.firstChild);
  }
  function drawBoard() {
    boardEl.textContent = '';
    for (var i = 0; i < board.length; i++)
      boardEl.appendChild(el('button', { type: 'button', 'class': 'gr-tile', 'data-i': String(i), text: board[i],
        'aria-label': board[i] + ', row ' + (Math.floor(i / W5Drop.WIDTH) + 1) + ' column ' + (i % W5Drop.WIDTH + 1) }));
  }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function drawStatus() {
    var n = found.length, pts = W5Drop.score(n);
    statsEl.textContent = [plural(n, 'word'), plural(pts, 'pt')].concat(prog.done ? [] : ['next ' + (pts + 1) * W5Drop.PER_POINT]).join(' \u00b7 ');
    actionEl.textContent = ''; listEl.textContent = '';
    if (prog.done) button('result', showResult);
    else if (n) button('finish', function () { if (window.confirm('Finish now and bank ' + plural(pts, 'point') + '? You cannot add more words afterwards.')) finish(); });
    drawFound();
  }
  var LATEST = 4, wordsPanel;
  function drawFound() {
    if (!found.length) return;
    var b = el('button', { type: 'button', 'class': 'gr-latest', 'aria-label': 'show all ' + found.length + ' words found' }, [
      el('span', { text: found.slice(-LATEST).reverse().join('  ') }), el('strong', { text: 'all ' + found.length + ' ' }, [W5Shell.icon('more')])]);
    b.onclick = function () {
      wordsPanel = wordsPanel || W5Shell.panel('words found');
      var list = el('div', { 'class': 'gr-all' });
      found.slice().sort().forEach(function (w) { list.appendChild(el('span', { text: w })); });
      wordsPanel.body.textContent = ''; wordsPanel.body.appendChild(list); wordsPanel.open();
    };
    listEl.appendChild(b);
  }
  var remarkTimer;
  function remark(text) {
    var old = document.querySelector('.gr-remark');
    if (old) old.remove();
    var r = el('div', { 'class': 'gr-remark', role: 'status', text: text });
    boardEl.parentNode.appendChild(r);
    clearTimeout(remarkTimer); remarkTimer = setTimeout(function () { r.remove(); }, 2500);
  }
  function button(label, fn) { var b = el('button', { type: 'button', 'class': 'w5-btn', text: label }); b.onclick = fn; actionEl.appendChild(b); }
  function note(t) { if (wordEl) wordEl.textContent = t; }

  // ---------- input ----------
  // Swipe: press on a tile, drag through its neighbours, lift. No backing up: slide off the board to give up.
  function listen() {
    var down = false, off = false;
    function tileAt(e, strict) {
      var hit = document.elementFromPoint(e.clientX, e.clientY);
      hit = hit && hit.closest('.gr-tile');
      if (!hit || !boardEl.contains(hit)) return null;
      if (strict) { // only the middle of a tile counts, so diagonals don't clip corners
        var r = hit.getBoundingClientRect(), dx = e.clientX - r.x - r.width / 2, dy = e.clientY - r.y - r.height / 2;
        if (dx * dx + dy * dy > r.width * r.width * 0.18) return null;
      }
      return Number(hit.getAttribute('data-i'));
    }
    function mark() { Array.prototype.forEach.call(boardEl.children, function (t, i) { t.classList.toggle('on', path.indexOf(i) >= 0); }); }
    function spell() { return path.map(function (i) { return board[i]; }).join(''); }

    boardEl.onpointerdown = function (e) {
      var i = tileAt(e, false);
      if (i === null || e.button || prog.done || busy) return;
      e.preventDefault(); boardEl.setPointerCapture(e.pointerId);
      down = true; off = false; path = [i]; note(spell()); mark();
    };
    boardEl.onpointermove = function (e) {
      if (!down) return;
      var box = boardEl.getBoundingClientRect(), pad = 24;
      off = e.clientX < box.left - pad || e.clientX > box.right + pad || e.clientY < box.top - pad || e.clientY > box.bottom + pad;
      var i = tileAt(e, true);
      if (i === null || path.length >= W5Drop.LENGTH || !W5Drop.canStep(path, i)) return;
      path.push(i); note(spell()); mark();
    };
    boardEl.onpointerup = function () {
      if (!down) return;
      down = false;
      var p = path, w = spell(); path = []; mark();
      if (off || p.length < 2) return note('');
      submit(w, p);
    };
    boardEl.onpointercancel = function () { down = false; path = []; mark(); note(''); };
  }

  function submit(w, p) {
    if (prog.ends && W5Clock.now() >= prog.ends) return finish();
    if (w.length < W5Drop.LENGTH) return note(w + ' \u00b7 five letters needed');
    if (!allowed.has(w)) return note(w + ' \u00b7 not accepted');
    if (!prog.startedDate) prog.startedDate = W5Clock.today(); // a streak day must be STARTED on its own day
    prog.playedDate = W5Clock.today();
    if (!prog.ends) { prog.ends = W5Clock.now() + W5Drop.HOURS * 3600000; ticker = setInterval(tick, 500); }
    var next = W5Drop.drop(board, p, drawn, get, wordsBefore(prog.moves.length));
    prog.moves.push(p); found.push(w); prog.score = W5Drop.score(found.length); save();
    note(w + ' \u2713'); showTime(); drawStatus();
    if (everyday && !everyday.has(w)) remark(W5Remarks.pick());
    animate(p, next);
  }

  // The word vanishes, then everything above it falls into place.
  function animate(p, next) {
    busy = true;
    var tiles = p.map(function (i) { return boardEl.children[i]; });
    tiles.forEach(function (t) { t.classList.add('found'); });
    setTimeout(function () { tiles.forEach(function (t) { t.classList.add('gone'); }); }, 120);
    setTimeout(function () {
      var a = boardEl.children[0].getBoundingClientRect(), b = boardEl.children[W5Drop.WIDTH].getBoundingClientRect(), pitch = b.y - a.y;
      board = next.board; drawBoard();
      var falling = Array.prototype.filter.call(boardEl.children, function (t, i) {
        if (!next.moved[i]) return false;
        t.style.transform = 'translateY(' + -next.moved[i] * pitch + 'px)';
        return true;
      });
      void boardEl.offsetWidth; // lay out the start positions before animating from them
      falling.forEach(function (t) { t.style.transition = 'transform .25s ease-in'; t.style.transform = ''; });
      setTimeout(function () {
        busy = false;
        if (!prog.done && !W5Drop.find(board, trie, 1).length) { note('no words left'); finish(); }
      }, 260);
    }, 220);
  }

  // ---------- result and sharing ----------
  var resultPanel;
  function shareText() {
    return [GAME + ' #' + puzzle.n + '  ' + plural(prog.score, 'point'), plural(found.length, 'word'),
      'https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date].join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today());
    b.textContent = '';
    b.appendChild(el('p', { text: 'you found ' + plural(found.length, 'word') + '.' }));
    var why = prog.abandoned ? 'you left this puzzle part-way, so it cannot contribute to your streak.'
      : prog.startedDate !== date ? 'archive game: archive games cannot contribute to a streak.' : '';
    b.appendChild(el('p', { text: why ? 'score ' + prog.score + ' \u00b7 ' + why : 'score ' + prog.score + ' \u00b7 streak ' + now.streak + ' \u00b7 accumulator ' + now.accumulator }));
    b.appendChild(el('pre', { text: shareText() }));
    var btn = el('button', { type: 'button', 'class': 'w5-btn w5-block', text: 'copy to share' });
    btn.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(shareText()) : Promise.reject()).then(function () { btn.textContent = 'copied'; }, function () { window.prompt('copy this result:', shareText()); });
    };
    b.appendChild(btn); W5Archive.offerNext(b, { start: meta.start, today: W5Clock.today(), current: date, progress: stats.progress, onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); } });
    if (found.length) {
      b.appendChild(el('p', { text: 'your words (everyday words are in bold):' }));
      var box = el('div', { 'class': 'gr-missed' });
      found.slice().sort().forEach(function (w) {
        box.appendChild(el(everyday && everyday.has(w) ? 'strong' : 'span', { text: w }));
        box.appendChild(document.createTextNode(' '));
      });
      b.appendChild(box);
    }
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
    if (prog && prog.startedDate && !prog.done) {
      if (!window.confirm('Leave this puzzle? It is saved and its clock keeps running' + (W5Clock.today() === date ? ', but it will no longer count towards your streak.' : '.'))) return;
      prog.abandoned = true; save();
    }
    location.href = url;
  }
  function archiveBody(body, close) {
    archivePanelClose = close;
    if (!meta) { body.textContent = 'loading\u2026'; return; }
    finishExpired();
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
      objective: 'Find as many words as you can before no words are left.',
      gameplay: [
        'Find five-letter words by swiping through touching tiles, in any of eight directions, using each tile once. Lift to enter the word. A wrong swipe costs nothing: slide off the board to give one up.',
        'The word\u2019s tiles vanish, the letters above fall and new ones drop in. There is no undo, so choose what to clear. Everyone gets the same new letters in each column, and the new letters get trickier every 10 words you find.',
        'Any word in the word5 dictionary counts, plurals included. Excluded words do not.',
        'You have ' + W5Drop.HOURS + ' hours from your first word. The clock keeps running while the app is closed. Finish early if you like. The game also ends if no words are left.'],
      scoring: [
        'Score: 1 point for every ' + W5Drop.PER_POINT + ' words. ' + W5Drop.WIN + ' points or more counts as a win.',
        'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day; archive puzzles never count.']
    });
  }
})();
