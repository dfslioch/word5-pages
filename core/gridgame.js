// Game screen for grid5 and plan5. The page says which one: <body data-game="grid5">.
// Grids and targets are prebuilt files; the browser only finds the words in them.
(function () {
  'use strict';
  var GAME = document.body.getAttribute('data-game'), PLAN = GAME === 'plan5';
  var ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/', RULES = W5Grid.RULES[GAME];
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, listVersion, allowed, everyday = null, words, stats, prog, ticker;
  var boardEl, wordEl, statsEl, infoEl, listEl, clockEl, actionEl, path = [], picked = null;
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
      allowed = set; words = W5Grid.trie(Array.from(set));
      // the answer list tells which finds are obscure; the game works without it
      W5Shell.loadCheckLists(listVersion).then(function (l) { everyday = l.answers; }, function () {});
      prog = W5Stats.getProgress(stats, date);
      // an unfinished board of the old size (plan5 was 5x5 during the beta) starts again
      if (prog && !prog.done && prog.cells.length !== puzzle.g.length) prog = null;
      prog = prog || { startedDate: null, cells: W5Marks.rot13(puzzle.g), swaps: 0, ready: !PLAN, found: [], ends: null, done: false, score: 0 };
      if (!prog.startedDate) prog.reuse = RULES.reuse;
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
        if (prog.done || !prog.startedDate) { location.reload(); return; }
        if (!document.querySelector('.c5-banner') && !todayDone()) render();
      }
      schedule();
    };
    var schedule = function () { setTimeout(check, Math.min(W5Clock.msUntilNextDay() + 500, 3600000)); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    schedule();
  }

  // ---------- time ----------
  // The clock starts with the first word and keeps running while the app is closed. Any challenge
  // whose time has run out is banked here, oldest first, so streaks are counted in order.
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
    return W5Stats.recordResult(s, { puzzleDate: d, startedDate: p.abandoned ? 'abandoned' : p.startedDate, won: (p.wordPts !== undefined ? p.wordPts : p.score) >= W5Grid.WIN, score: p.score });
  }
  // Both goals come from the board AS DEALT and never move during play, so a plan5 player does not
  // learn what their swaps did until the end. par = everyday words (10 points); target = all words.
  function par() { return puzzle.t[prog.reuse ? 1 : 0]; }
  var dealtCount = {};
  function target() {
    var k = prog.reuse ? 1 : 0;
    if (dealtCount[k] === undefined) dealtCount[k] = W5Grid.find(W5Marks.rot13(puzzle.g), words, prog.reuse).length;
    return dealtCount[k];
  }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function save() { stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats); }
  function finish() {
    if (prog.done) return;
    prog.done = true; path = []; clearInterval(ticker);
    if (wordsPanel) wordsPanel.close();
    stats = record(stats, date, prog); W5Stats.save(GAME, stats);
    render(); showResult();
  }
  function timeLeft() {
    var s = Math.max(0, Math.ceil((prog.ends - W5Clock.now()) / 1000)), two = function (n) { return (n < 10 ? '0' : '') + n; };
    return Math.floor(s / 3600) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
  }
  function tick() {
    if (!prog || prog.done || !prog.ends) return;
    if (W5Clock.now() >= prog.ends) return finish();
    if (clockEl) clockEl.textContent = timeLeft() + ' left';
  }

  // ---------- rendering ----------
  function render() {
    app.textContent = ''; path = []; picked = null; clearInterval(ticker);
    var today = W5Clock.today();
    if (todayMode && date < today && !todayDone()) {
      var b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
      var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + GAME + '/?d=' + today, today); };
      b.appendChild(go); app.appendChild(b);
    }
    clockEl = el('span');
    app.appendChild(el('div', { 'class': 'c5-meta' }, [el('span', { text: GAME + ' #' + puzzle.n }), clockEl]));
    statsEl = el('div', { 'class': 'gr-stats', 'aria-live': 'polite' });
    app.appendChild(statsEl);
    wordEl = el('div', { 'class': 'gr-word', 'aria-live': 'polite' });
    boardEl = el('div', { 'class': 'gr-board', 'aria-label': 'letter grid' });
    infoEl = el('div', { 'class': 'gr-info', 'aria-live': 'polite' });
    actionEl = el('div', { 'class': 'gr-actions' });
    listEl = el('div', { 'class': 'gr-list', 'aria-label': 'words found' });
    [wordEl, el('div', { 'class': 'c5-boardbox gr-box' }, [boardEl]), infoEl, actionEl, listEl].forEach(function (e) { app.appendChild(e); });
    drawBoard(); drawStatus(); listen();
    if (prog.ends && !prog.done) { tick(); ticker = setInterval(tick, 500); }
    else clockEl.textContent = prog.done ? 'finished' : W5Grid.HOURS + ' hours from your first word';
  }
  // Rotating is a change of view only: each tile keeps its number, so words and saved progress are unaffected.
  // The board is cols wide and rows tall; a quarter turn swaps the two.
  function shape(turn) {
    var d = W5Grid.dims(prog.cells.length);
    return (turn || 0) % 2 ? { cols: d.rows, rows: d.cols } : d;
  }
  function place(i, turn) {
    var d = W5Grid.dims(prog.cells.length), R = d.rows, C = d.cols, r = Math.floor(i / C), c = i % C, t;
    while (turn-- > 0) { t = r; r = c; c = R - 1 - t; t = R; R = C; C = t; } // 90 degrees clockwise
    return [r, c];
  }
  function rotate() {
    prog.turn = ((prog.turn || 0) + 1) % 4;
    if (prog.startedDate) save(); // remembered for this challenge
    drawBoard();
  }
  function drawBoard() {
    boardEl.textContent = ''; var sh = shape(prog.turn); boardEl.style.setProperty('--cols', sh.cols); boardEl.style.setProperty('--rows', sh.rows);
    for (var i = 0; i < prog.cells.length; i++) {
      var on = path.indexOf(i) >= 0 || picked === i, at = place(i, prog.turn || 0);
      var tile = el('button', { type: 'button', 'class': 'gr-tile' + (on ? ' on' : ''), 'data-i': String(i), text: prog.cells[i],
        'aria-label': prog.cells[i] + ', row ' + (at[0] + 1) + ' column ' + (at[1] + 1) });
      tile.style.gridRow = String(at[0] + 1); tile.style.gridColumn = String(at[1] + 1);
      boardEl.appendChild(tile);
    }
  }
  // plan5: one point for each everyday word the swaps add to par (never negative). Worked out once the swaps are
  // confirmed, kept out of sight until the result, and added to the score; it does not count towards a win.
  function swapBonus() {
    var cells = prog.cells, reuse = prog.reuse;
    W5Shell.loadCheckLists(listVersion).then(function (sets) {
      var mine = W5Grid.find(cells, W5Grid.trie(Array.from(sets.answers)), reuse).length;
      prog.swapPts = Math.max(0, mine - par()); prog.score = (prog.wordPts || 0) + prog.swapPts; save();
    }, function () {});
  }
  function allWords() { return W5Grid.find(prog.cells, words, prog.reuse); }
  var total = null;
  function drawStatus() {
    actionEl.textContent = ''; listEl.textContent = '';
    button('rotate ', rotate).appendChild(W5Shell.icon('rotate'));
    infoEl.textContent = '';
    statsEl.textContent = 'par ' + par() + ' \u00b7 target ' + target();
    if (!prog.ready) { // plan5 before play: make your swaps
      var left = puzzle.s - prog.swaps;
      infoEl.textContent = 'plan first: ' + puzzle.s + (puzzle.s === 1 ? ' swap' : ' swaps') + ' today, ' + left + ' left. drag or tap two tiles.';
      button('confirm', function () { prog.ready = true; prog.startedDate = prog.playedDate = W5Clock.today(); total = null; save(); render(); swapBonus(); });
      // always drawn, so the buttons never shift; only usable once there is a swap to undo
      button('undo swap', undoSwap).disabled = !prog.swaps;
      return;
    }
    if (total === null || total.cells !== prog.cells || total.reuse !== prog.reuse) total = { cells: prog.cells, reuse: prog.reuse, list: allWords() };
    var n = prog.found.length, pts = W5Grid.score(n, par());
    statsEl.textContent = [plural(n, 'word'), 'par ' + par(), 'target ' + target(), plural(pts, 'pt')].concat(prog.done ? [] : ['next ' + W5Grid.nextAt(n, par())]).join(' \u00b7 ');
    if (prog.done) button('result', showResult);
    else if (n) button('finish', function () { if (window.confirm('Finish now and bank ' + pts + ' point' + (pts === 1 ? '' : 's') + '? You cannot add more words afterwards.')) finish(); });
    drawFound();
  }
  // The play screen shows only the latest few finds; tapping them lists them all, in order.
  var LATEST = 4, wordsPanel;
  function drawFound() {
    if (!prog.found.length) return;
    var latest = prog.found.slice(-LATEST).reverse();
    var b = el('button', { type: 'button', 'class': 'gr-latest', 'aria-label': 'show all ' + prog.found.length + ' words found' }, [
      el('span', { text: latest.join('  ') }), el('strong', { text: 'all ' + prog.found.length + ' ' }, [W5Shell.icon('more')])]);
    b.onclick = function () {
      wordsPanel = wordsPanel || W5Shell.panel('words found');
      var list = el('div', { 'class': 'gr-all' });
      prog.found.slice().sort().forEach(function (w) { list.appendChild(el('span', { text: w })); });
      wordsPanel.body.textContent = ''; wordsPanel.body.appendChild(list); wordsPanel.open();
    };
    listEl.appendChild(b);
  }
  // a remark floats over the board for a moment; it never moves anything or blocks a swipe
  var remarkTimer;
  function remark(text) {
    var old = document.querySelector('.gr-remark');
    if (old) old.remove();
    var r = el('div', { 'class': 'gr-remark', role: 'status', text: text });
    boardEl.parentNode.appendChild(r);
    clearTimeout(remarkTimer); remarkTimer = setTimeout(function () { r.remove(); }, 2500);
  }
  function button(label, fn) { var b = el('button', { type: 'button', 'class': 'w5-btn', text: label }); b.onclick = fn; actionEl.appendChild(b); return b; }
  function note(t) { if (wordEl) wordEl.textContent = t; }

  // ---------- input ----------
  // Swipe: press on a tile, drag through its neighbours, lift. There is no backing up: with reuse on,
  // going back to the last-but-one tile adds it again. To give up, slide off the board and lift.
  function listen() {
    var down = null, moved = false, off = false;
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
    function spell() { return path.map(function (i) { return prog.cells[i]; }).join(''); }
    // With reuse on, each step of a swipe is a darker shade (a reused tile takes that of its latest
    // step). With reuse off every selected tile is the same teal, so the look tells the two apart.
    function mark() {
      Array.prototype.forEach.call(boardEl.children, function (t, i) {
        var step = path.lastIndexOf(i) + 1;
        t.classList.toggle('on', step > 0 || picked === i);
        for (var s = 1; s <= W5Grid.LENGTH; s++) t.classList.toggle('s' + s, prog.reuse && s === step);
      });
    }

    boardEl.onpointerdown = function (e) {
      var i = tileAt(e, false);
      if (i === null || e.button || prog.done) return;
      e.preventDefault(); boardEl.setPointerCapture(e.pointerId);
      down = i; moved = false; off = false;
      if (prog.ready) { path = [i]; note(spell()); mark(); }
    };
    boardEl.onpointermove = function (e) {
      if (down === null) return;
      var box = boardEl.getBoundingClientRect(), pad = 24;
      off = e.clientX < box.left - pad || e.clientX > box.right + pad || e.clientY < box.top - pad || e.clientY > box.bottom + pad;
      var i = tileAt(e, true);
      if (i !== null && i !== down) moved = true;
      if (!prog.ready || i === null || path.length >= W5Grid.LENGTH) return;
      if (W5Grid.canStep(path, i, prog.reuse, prog.cells.length) && path[path.length - 1] !== i) { path.push(i); note(spell()); mark(); }
    };
    boardEl.onpointerup = function (e) {
      if (down === null) return;
      var from = down; down = null;
      if (!prog.ready) return planTouch(from, moved ? tileAt(e, false) : null);
      var w = spell(), n = path.length; path = []; mark();
      if (off || n < 2) return note('');
      submit(w);
    };
    boardEl.onpointercancel = function () { down = null; path = []; mark(); note(''); };
  }
  // plan5: drag one tile onto another, or tap one and then the other
  function planTouch(from, to) {
    var a = from, b = to;
    if (b === null) {
      if (picked === null) { picked = a; return drawBoard(); }
      if (picked === a) { picked = null; return drawBoard(); }
      b = a; a = picked;
    }
    picked = null;
    if (a === b || prog.cells[a] === prog.cells[b]) return drawBoard();
    if (prog.swaps >= puzzle.s) { drawBoard(); return note('no swaps left'); }
    var t = prog.cells.split(''), x = t[a]; t[a] = t[b]; t[b] = x;
    prog.cells = t.join(''); prog.swaps++; (prog.history = prog.history || []).push([a, b]); save(); drawBoard(); drawStatus(); note('');
  }
  // one step at a time: swap the last pair back
  function undoSwap() {
    var last = (prog.history || []).pop();
    if (last) {
      var t = prog.cells.split(''), x = t[last[0]]; t[last[0]] = t[last[1]]; t[last[1]] = x;
      prog.cells = t.join(''); prog.swaps--;
    } else { prog.cells = W5Marks.rot13(puzzle.g); prog.swaps = 0; } // swaps saved before steps were kept
    save(); render();
  }
  function submit(w) {
    if (prog.ends && W5Clock.now() >= prog.ends) return finish();
    if (w.length < W5Grid.LENGTH) return note(w + ' \u00b7 five letters needed');
    if (!allowed.has(w)) return note(w + ' \u00b7 not accepted');
    if (prog.found.indexOf(w) >= 0) return note(w + ' \u00b7 already found');
    if (!prog.startedDate) prog.startedDate = W5Clock.today(); // a streak day must be STARTED on its own day
    prog.playedDate = W5Clock.today();
    var first = !prog.ends;
    if (first) prog.ends = W5Clock.now() + W5Grid.HOURS * 3600000;
    prog.found.push(w); prog.wordPts = W5Grid.score(prog.found.length, par()); prog.score = prog.wordPts + (prog.swapPts || 0); save();
    if (first) { render(); } else drawStatus();
    note(w + ' \u2713');
    if (everyday && !everyday.has(w)) remark(W5Remarks.pick());
    if (prog.found.length === total.list.length) finish(); // every word found
  }

  // ---------- result and sharing ----------
  var resultPanel, yourPar = null; // plan5: par of the board after your swaps, once worked out
  function shareText() {
    var yours = PLAN && yourPar !== null;
    return [GAME + ' #' + puzzle.n + '  ' + prog.score + ' point' + (prog.score === 1 ? '' : 's') + (PLAN && prog.swapPts ? ' (swap +' + prog.swapPts + ')' : ''),
      plural(prog.found.length, 'word') + ' \u00b7 par ' + par() + (yours ? ' (' + yourPar + ')' : '') + ' \u00b7 target ' + target() + (yours ? ' (' + total.list.length + ')' : ''),
      'https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date].join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today()), list = total.list;
    b.textContent = ''; yourPar = null;
    var share = el('pre');
    function row(name, p, t) { return name + ' board: par ' + p + ', target ' + t; }
    b.appendChild(el('p', { text: 'you found ' + plural(prog.found.length, 'word') + ' from a possible ' + list.length + '.' }));
    var rows = el('div', { 'class': 'gr-boards' });
    b.appendChild(rows);
    rows.appendChild(el('div', { text: PLAN ? row('dealt', par(), target()) : 'board: par ' + par() + ', target ' + target() }));
    if (PLAN) { // your board and the best one: par (everyday words) and target (every word)
      var reuse = prog.reuse, cells = prog.cells, yourRow = el('div'), bestRow = el('div');
      rows.appendChild(yourRow); rows.appendChild(bestRow);
      var boards = el('div', { 'class': 'gr-compare' });
      b.appendChild(boards);
      W5Shell.loadCheckLists(listVersion).then(function (sets) {
        var common = W5Grid.trie(Array.from(sets.answers)), mine = W5Grid.find(cells, common, reuse).length;
        yourPar = mine; share.textContent = shareText();
        yourRow.textContent = row('your', mine, list.length);
        compare(boards, cells, mine, common, reuse, function (p, layout) {
          bestRow.textContent = row('best', p, W5Grid.find(layout, words, reuse).length);
        });
      }, function () {});
    }
    var why = prog.abandoned ? 'you left this puzzle part-way, so it cannot contribute to your streak.'
      : prog.startedDate !== date ? 'archive games cannot contribute to a streak.' : '';
    if (PLAN) b.appendChild(el('p', { text: 'swap +' + (prog.swapPts || 0) + ' (one point for each everyday word your swaps added to par) \u00b7 words ' + (prog.wordPts !== undefined ? prog.wordPts : prog.score) }));
    b.appendChild(el('p', { text: why ? 'score ' + prog.score + ' \u00b7 ' + why : 'score ' + prog.score + ' \u00b7 streak ' + now.streak + ' \u00b7 accumulator ' + now.accumulator }));
    share.textContent = shareText();
    b.appendChild(share);
    var btn = el('button', { type: 'button', 'class': 'w5-btn w5-block', text: 'copy to share' });
    btn.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(shareText()) : Promise.reject()).then(function () { btn.textContent = 'copied'; }, function () { window.prompt('copy this result:', shareText()); });
    };
    b.appendChild(btn); W5Archive.offerNext(b, { start: meta.start, today: W5Clock.today(), current: date, progress: stats.progress, onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); } });
    var missed = list.filter(function (w) { return prog.found.indexOf(w) < 0; });
    if (missed.length) {
      b.appendChild(el('p', { text: 'words you missed from your board (everyday words, which make up par, are in bold):' }));
      var box = el('div', { 'class': 'gr-missed', text: missed.join(' ') });
      b.appendChild(box);
      // the plain list stays if the everyday list cannot be loaded
      W5Shell.loadCheckLists(listVersion).then(function (sets) {
        box.textContent = '';
        missed.forEach(function (w) {
          box.appendChild(el(sets.answers.has(w) ? 'strong' : 'span', { text: w }));
          box.appendChild(document.createTextNode(' '));
        });
      }, function () {});
    }
    resultPanel.open();
  }
  // plan5 result: your layout beside the best one, moved letters highlighted, both turned as you
  // played. "Best" means the most everyday words (par), which is what scoring rests on.
  function compare(box, cells, mine, common, reuse, onBest) {
    var dealt = W5Marks.rot13(puzzle.g);
    if (cells.length !== dealt.length) return; // a result saved on the old 5x5 board
    box.textContent = 'working out the best swap\u2026';
    setTimeout(function () { // let the panel appear first
      var best = W5Grid.bestSwaps(dealt, common, reuse, puzzle.s), top = mine >= best.count;
      var others = best.grids.length - 1;
      box.textContent = '';
      box.appendChild(miniBoard('yours \u00b7 par ' + mine, cells, dealt));
      var layout = top ? cells : best.grids[0];
      box.appendChild(miniBoard('best \u00b7 par ' + best.count, layout, dealt));
      onBest(best.count, layout);
      var note = (top ? 'yours is a best possible layout. ' : '') + (others ? plural(others, 'other layout') + ' ' + (others === 1 ? 'does' : 'do') + ' as well.' : '');
      if (note) box.appendChild(el('p', { text: note }));
    }, 50);
  }
  function miniBoard(title, layout, dealt) {
    var grid = el('div', { 'class': 'gr-mini' }), turn = prog.turn || 0;
    grid.style.setProperty('--n', shape(turn).cols);
    // each swapped pair has its own colour; a tile used by both swaps shows both
    var pairs = W5Grid.swapPairs(dealt, layout, puzzle.s) || [];
    for (var i = 0; i < layout.length; i++) {
      var colours = pairs.map(function (p, k) { return p.indexOf(i) >= 0 ? 'swap' + (k + 1) : ''; }).filter(Boolean);
      var tile = el('span', { 'class': colours.join(' '), text: layout[i] }), at = place(i, turn);
      tile.style.gridRow = String(at[0] + 1); tile.style.gridColumn = String(at[1] + 1);
      grid.appendChild(tile);
    }
    return el('figure', {}, [el('figcaption', { text: title }), grid]);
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
    var swipe = 'Find five-letter words by swiping through touching tiles, in any of eight directions. Lift to enter the word. A wrong swipe costs nothing: there is no backing up, just swipe again (slide off the board to give up a swipe).',
      words = 'Any word in the word5 dictionary counts, plurals included. Excluded words do not.',
      reuse = 'A tile can be used in as many different words as you like. ' + (RULES.reuse
        ? 'One word may also return to a tile, but never twice in a row: one E spells lever, not levee.'
        : 'Within one word each tile can be used only once.'),
      clock = 'You have ' + W5Grid.HOURS + ' hours from your first word. The clock keeps running while the app is closed. Finish early if you like.',
      par = 'Par is the number of everyday words in the grid as dealt, and target is the number of all words in it. Both are shown while you play.',
      score = 'Each puzzle has a fixed number of words per point, about a tenth of par (the screen shows how many words you need for the next point), so unusual words and plurals can take you past 10 points. ' + W5Grid.WIN + ' points from words or more counts as a win.',
      streak = 'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day; archive puzzles never count.';
    if (!PLAN) return W5Shell.helpDoc(body, { objective: 'Find as many words as you can on the board.', gameplay: [swipe, words, reuse, clock], scoring: [par, score, streak] });
    W5Shell.helpDoc(body, {
      objective: 'Find as many words as you can on your board, after planning swaps that make it richer.',
      gameplay: [
        { stage: 'Stage 1, plan your swaps.', text: 'Before you start, swap tiles to build a richer grid: one swap on odd-numbered days, two on even-numbered days. The words your swaps make are not shown, so plan ahead. \u201crotate\u201d turns your view, \u201cundo swap\u201d takes back your last swap, and \u201cconfirm\u201d starts the puzzle. After that the swaps cannot be changed.' },
        { stage: 'Stage 2, find words.', text: swipe },
        words, reuse, clock,
        { stage: 'Stage 3, the result.', text: 'When you finish, or time runs out, the result shows the board as dealt, your board after your swaps, and the best possible swap, with moved letters coloured. Missed everyday words are in bold.' }],
      scoring: [par, score,
        'Your swaps give your board its own par and target, which may be higher; they are shown at the end. Each everyday word your swaps add to par is worth a bonus point (never negative), added to your score at the end. The bonus does not count towards a win.', streak]
    });
  }
})();
