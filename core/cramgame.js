// Game screen for cram5. The words are on show from the start, the board only after "start".
// Words are dragged into their spaces; one that disagrees with what is there is refused, so the
// board is always consistent. A saved game is where each word is, the hinted squares and the time.
(function () {
  'use strict';
  var GAME = 'cram5';
  var ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, spaces, words, solution, stats, prog, ticker;
  var boardEl, boxEl, listEl, statsEl, timeEl, actionEl, floatEl, cursorEl;
  var runFrom = null, savedAt = 0; // runFrom: when the clock last ran, null while stopped
  var past = [], sel = -1, aim = -1, cross = -1, pend = null, drag = null, lifted = false;
  var dwell = 0, lock = null, rest = null, bad = null, badTimer = 0;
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
      spaces = puzzle.s.map(W5Cram.unpack);
      solution = W5Marks.rot13(puzzle.w).split(' '); // the word belonging in each space
      words = solution.slice().sort();
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, at: words.map(function () { return -1; }), given: [], elapsed: 0, over: false, done: false, score: 0 };
      render(); watchRollover(); prefetchNextMonth(today);
    });
  }).catch(function () { say('could not load the puzzle. check your connection and try again.'); });

  function say(t) { app.textContent = ''; app.appendChild(el('p', { text: t })); }
  function unfinishedBefore(today) {
    var best = null, p = stats.progress || {};
    Object.keys(p).forEach(function (d) { if (d < today && p[d].startedDate && !p[d].done && !p[d].over && (!best || d > best)) best = d; });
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

  // ---------- the board's contents ----------
  function solved() { var g = {}; spaces.forEach(function (s, i) { W5Cram.cells(s).forEach(function (c, k) { g[c] = solution[i][k]; }); }); return g; }
  // letters on the board: the words placed (but one, if asked) and the hinted squares
  function letters(without) {
    var g = {};
    prog.at.forEach(function (s, w) { if (s >= 0 && w !== without) W5Cram.cells(spaces[s]).forEach(function (c, k) { g[c] = words[w][k]; }); });
    var right = prog.given.length ? solved() : null;
    prog.given.forEach(function (c) { g[c] = right[c]; });
    return g;
  }
  function correct() { return prog.at.filter(function (s, w) { return s >= 0 && solution[s] === words[w]; }).length; }
  function placed() { return prog.at.filter(function (s) { return s >= 0; }).length; }

  // ---------- time ----------
  // The clock starts with "start", stops while the app is out of sight (the board is covered until
  // the player resumes) and is saved as it goes. Hints add their seconds to it.
  function running() { return prog && prog.startedDate && !prog.done; }
  function playing() { return running() && runFrom !== null; }
  function seconds() { return Math.floor(prog.elapsed / 1000) + prog.given.length * W5Cram.HINT_SECONDS; }
  function collect() {
    if (runFrom === null) return;
    var now = W5Clock.now();
    prog.elapsed += Math.max(0, now - runFrom); runFrom = now;
  }
  function stop() { collect(); runFrom = null; clearInterval(ticker); cancelDrag(); }
  function pause() {
    if (!playing()) return;
    stop(); save(); draw(); cover('paused', [['resume', start]]);
  }
  function start() {
    runFrom = W5Clock.now(); clearInterval(ticker); ticker = setInterval(tick, 200); draw(); tick();
  }
  function tick() {
    if (!playing()) return;
    collect();
    if (!prog.over && seconds() >= W5Cram.limit(words.length)) return timeUp();
    if (runFrom - savedAt > 1000) { savedAt = runFrom; save(); }
    drawTimes();
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);
  function clockText(s) { var m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }
  function drawTimes() {
    var par = 'par ' + clockText(W5Cram.par(words.length));
    timeEl.textContent = !prog.startedDate ? par : (prog.done ? 'finished ' : '') + clockText(seconds()) + ' \u00b7 ' + (prog.over && !prog.done ? "time's up" : par);
  }
  function save() { stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats); }
  // the day's result is settled once: on finishing in time, or when the time runs out
  function record(won) {
    stats = W5Stats.withProgress(stats, date, prog);
    stats = W5Stats.recordResult(stats, { puzzleDate: date, startedDate: prog.abandoned ? 'abandoned' : prog.startedDate, won: won, score: prog.score });
    W5Stats.save(GAME, stats);
  }
  function timeUp() {
    stop(); prog.over = true; prog.score = correct(); prog.inTime = prog.score; prog.atTime = prog.at.slice(); record(false);
    draw(); askToGoOn();
  }
  function askToGoOn() {
    cover("time's up! continue?", [['keep going', function () { prog.goingOn = true; save(); start(); }], ['stop here', giveUp]]);
  }
  function giveUp() { prog.done = true; prog.gaveUp = true; save(); draw(); showResult(); }
  function finish() {
    stop(); prog.done = true; prog.playedDate = W5Clock.today();
    if (prog.over) save();
    else {
      prog.score = W5Cram.score(words.length, words.length, seconds()); prog.inTime = words.length;
      record(true);
    }
    draw(); showResult();
  }

  // ---------- rendering ----------
  function render() {
    app.textContent = ''; runFrom = null; past = []; sel = -1; pend = null; cross = -1; clearInterval(ticker);
    timeEl = el('span');
    app.appendChild(el('div', { 'class': 'c5-meta' }, [el('span', { text: GAME + ' #' + puzzle.n }), timeEl]));
    statsEl = el('div', { 'class': 'gr-stats', 'aria-live': 'polite' });
    boardEl = el('div', { 'class': 'cr-board', 'aria-label': 'crossword board' });
    for (var c = 0; c < W5Cram.N * W5Cram.N; c++) boardEl.appendChild(cellButton(c));
    boxEl = el('div', { 'class': 'c5-boardbox cr-box' }, [boardEl]);
    listEl = el('div', { 'class': 'cr-words', 'aria-label': 'words to place' });
    words.forEach(function (w, i) { listEl.appendChild(wordButton(w, i)); });
    actionEl = el('div', { 'class': 'gr-actions' });
    [statsEl, boxEl, listEl, actionEl].forEach(function (e) { app.appendChild(e); });
    if (!floatEl) {
      floatEl = el('div', { 'class': 'cr-word cr-float' }); cursorEl = el('div', { 'class': 'cr-cursor', 'aria-hidden': 'true' });
      document.body.appendChild(floatEl); document.body.appendChild(cursorEl);
    }
    draw();
    if (todayMode && date < W5Clock.today()) banner();
    if (!prog.startedDate) cover('', [['start', function () { prog.startedDate = prog.playedDate = W5Clock.today(); save(); start(); }]]);
    else if (!prog.done && prog.over && !prog.goingOn) askToGoOn();
    else if (running()) cover('paused', [['resume', start]]);
  }
  function banner() {
    if (todayDone()) return;
    var today = W5Clock.today(), b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
    var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + GAME + '/?d=' + today, today); };
    b.appendChild(go); app.insertBefore(b, app.firstChild);
  }
  // hides the board behind a message and one or two buttons
  function cover(message, choices) {
    var old = boxEl.querySelector('.cr-cover'); if (old) old.remove();
    var c = el('div', { 'class': 'cr-cover' }, message ? [el('p', { text: message })] : []);
    choices.forEach(function (choice) {
      var b = el('button', { type: 'button', 'class': 'w5-btn', text: choice[0] });
      b.onclick = function () { c.remove(); boardEl.classList.remove('hidden'); choice[1](); };
      c.appendChild(b);
    });
    boardEl.classList.add('hidden'); boxEl.appendChild(c);
  }
  function cellButton(c) {
    var b = el('button', { type: 'button', 'class': 'cr-cell', 'data-c': String(c), tabindex: '-1' });
    b.onclick = function (e) { if (!e.detail && playing()) tapSquare(c, 0, 0); }; // keyboard; touch is below
    return b;
  }
  function wordButton(w, i) {
    var b = el('button', { type: 'button', 'class': 'cr-word', 'data-w': String(i), text: w });
    b.onclick = function (e) { if (!e.detail && playing()) tapWord(i); };
    return b;
  }
  function draw() {
    var gaveUp = prog.done && prog.gaveUp, g = gaveUp ? solved() : letters(), marks = {}, open = {};
    spaces.forEach(function (s) { W5Cram.cells(s).forEach(function (c) { open[c] = true; }); });
    if (prog.done) prog.at.forEach(function (s, w) {
      if (s >= 0 && solution[s] === words[w]) W5Cram.cells(spaces[s]).forEach(function (c) { marks[c] = 'right'; });
    });
    var inAim = aim >= 0 ? W5Cram.cells(spaces[aim]) : [], both = [];
    if (cross >= 0 && aim < 0) at_(cross).forEach(function (i) { both = both.concat(W5Cram.cells(spaces[i])); });
    Array.prototype.forEach.call(boardEl.children, function (d, c) {
      var k = inAim.indexOf(c), w = drag ? drag.w : -1, cls = 'cr-cell', text = g[c] || '';
      if (open[c]) cls += ' open';
      if (g[c]) cls += ' full';
      if (marks[c]) cls += ' ' + marks[c];
      if (!prog.done && prog.given.indexOf(c) >= 0) cls += ' given';
      if (k >= 0) { cls += ' aim'; if (w >= 0) text = words[w][k]; }
      if (c === cross) cls += ' cross'; else if (both.indexOf(c) >= 0) cls += ' opt';
      if (bad && bad[c]) { cls += ' wrong'; text = bad[c]; }
      d.className = cls; d.textContent = text;
    });
    Array.prototype.forEach.call(listEl.children, function (d, i) {
      d.className = 'cr-word' + (prog.at[i] >= 0 ? ' used' : '') + (sel === i ? ' sel' : '');
    });
    drawStatus();
  }
  function drawStatus(message) {
    statsEl.textContent = message || (prog.done ? prog.inTime + ' of ' + words.length + ' words \u00b7 score ' + prog.score
      : !prog.startedDate ? words.length + ' words to fit' : placed() + ' of ' + words.length + ' placed');
    actionEl.textContent = '';
    if (prog.done) button('result', showResult);
    else {
      button('undo', undo).disabled = !past.length || !playing();
      button('hint +' + W5Cram.HINT_SECONDS + ' s', hint).disabled = !playing();
    }
    drawTimes();
  }
  function button(label, fn) { var b = el('button', { type: 'button', 'class': 'w5-btn', text: label }); b.onclick = fn; actionEl.appendChild(b); return b; }
  function flash(t) { drawStatus(t); setTimeout(function () { if (statsEl.textContent === t) drawStatus(); }, 1600); }

  // ---------- play ----------
  function snap() { past.push(prog.at.slice()); }
  function place(w, s) {
    var mine = W5Cram.cells(spaces[s]), g = letters(w);
    pend = null; cross = -1; sel = -1;
    // a word that disagrees with anything on the board is refused: it flashes and nothing moves
    if (mine.some(function (c, k) { return g[c] && g[c] !== words[w][k]; }) || prog.at.some(function (t, o) { return t === s && o !== w; })) {
      if (lifted) prog.at = past.pop();
      lifted = false; clearTimeout(badTimer); bad = {};
      mine.forEach(function (c, k) { bad[c] = words[w][k]; });
      badTimer = setTimeout(function () { bad = null; draw(); }, 600);
      return draw();
    }
    if (!lifted) snap();
    lifted = false; prog.at[w] = s; prog.playedDate = W5Clock.today();
    if (placed() === words.length) return finish();
    save(); draw();
  }
  function takeBack(w) { snap(); prog.at[w] = -1; save(); }
  function undo() {
    if (!playing() || !past.length) return;
    prog.at = past.pop(); sel = -1; pend = null; cross = -1;
    var g = letters(); // a hint since then may rule out what was there
    prog.at.forEach(function (s, w) { if (s >= 0 && W5Cram.cells(spaces[s]).some(function (c, k) { return g[c] !== words[w][k]; })) prog.at[w] = -1; });
    save(); draw();
  }
  // Fills one square: crossing squares first, as they say the most.
  function hint() {
    if (!playing()) return;
    var right = solved(), uses = {}, now = letters();
    spaces.forEach(function (s) { W5Cram.cells(s).forEach(function (c) { uses[c] = (uses[c] || 0) + 1; }); });
    var open = Object.keys(right).map(Number).filter(function (c) { return prog.given.indexOf(c) < 0 && now[c] !== right[c]; })
      .sort(function (a, b) { return uses[b] - uses[a] || (a * 37) % 101 - (b * 37) % 101; });
    if (!open.length) return;
    var c = open[0];
    prog.given.push(c);
    prog.at.forEach(function (s, w) { var k = s < 0 ? -1 : W5Cram.cells(spaces[s]).indexOf(c); if (k >= 0 && words[w][k] !== right[c]) prog.at[w] = -1; });
    save(); draw(); tick();
  }

  // ---------- which way does a word go? the square decides; on a crossing, a swipe does ----------
  function at_(c) { var out = []; spaces.forEach(function (s, i) { if (W5Cram.cells(s).indexOf(c) >= 0) out.push(i); }); return out; }
  function suits(w, i) {
    var g = letters(w);
    return !prog.at.some(function (t, o) { return t === i && o !== w; }) && W5Cram.cells(spaces[i]).every(function (c, k) { return !g[c] || g[c] === words[w][k]; });
  }
  // the one space meant by this square, or -1 if a swipe is needed
  function only(w, c) {
    var here = at_(c);
    if (here.length < 2) return here.length ? here[0] : -1;
    var ok = here.filter(function (i) { return suits(w, i); });
    return ok.length === 1 ? ok[0] : -1;
  }
  function along(c, dx, dy) { var down = Math.abs(dy) > Math.abs(dx) ? 1 : 0; return at_(c).filter(function (i) { return spaces[i][2] === down; })[0]; }
  function geometry() { var r = boardEl.getBoundingClientRect(), pitch = (r.width - 6) / W5Cram.N; return { r: r, pitch: pitch, size: pitch - 2 }; }
  function squareAt(x, y) {
    var g = geometry(), cx = Math.floor((x - g.r.left - 4) / g.pitch), cy = Math.floor((y - g.r.top - 4) / g.pitch);
    return cx < 0 || cy < 0 || cx >= W5Cram.N || cy >= W5Cram.N ? -1 : cy * W5Cram.N + cx;
  }
  function wordAt(c) { // the word lifted from a square (at a crossing, either will do)
    var found = -1;
    prog.at.forEach(function (s, w) { if (s >= 0 && W5Cram.cells(spaces[s]).indexOf(c) >= 0) found = w; });
    return found;
  }
  // three rings round the spot that counts, which is a little above the finger so it can be seen
  function cursor(x, y) {
    var size = geometry().size;
    cursorEl.style.display = 'block'; cursorEl.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    cursorEl.textContent = '';
    [1, 1.5, 2].forEach(function (k) {
      var ring = el('span'), d = size * k;
      ring.style.width = ring.style.height = d + 'px'; ring.style.left = ring.style.top = -d / 2 + 'px';
      cursorEl.appendChild(ring);
    });
  }
  function show(a, x) { if (a !== aim || x !== cross) { aim = a; cross = x; draw(); } }
  function unlock() { clearTimeout(dwell); lock = null; rest = null; }
  function aimAt() {
    var size = geometry().size, x = drag.x, y = drag.y - size * 1.4;
    floatEl.textContent = words[drag.w]; floatEl.style.display = 'block';
    floatEl.style.left = Math.max(2, Math.min(window.innerWidth - 98, x - 48)) + 'px'; floatEl.style.top = (y - size - 34) + 'px';
    cursor(x, y);
    if (lock) {
      var dx = x - lock.x, dy = y - lock.y, far = Math.hypot(dx, dy);
      if (far <= size * 2.6) {
        if (far >= size * 0.45) { floatEl.style.display = 'none'; show(along(lock.c, dx, dy), lock.c); }
        return;
      }
      unlock();
    }
    var c = squareAt(x, y), here = c < 0 ? [] : at_(c);
    if (!here.length) { unlock(); return show(-1, -1); }
    var one = only(drag.w, c);
    if (one >= 0) { unlock(); floatEl.style.display = 'none'; return show(one, -1); }
    // a crossing where either way could work: rest on it, then swipe
    if (!rest || rest.c !== c || Math.hypot(x - rest.x, y - rest.y) > 8) {
      clearTimeout(dwell); rest = { c: c, x: x, y: y };
      dwell = setTimeout(function () {
        if (!drag || !rest) return;
        lock = { c: rest.c, x: rest.x, y: rest.y };
        if (navigator.vibrate) navigator.vibrate(15);
        show(-1, rest.c);
      }, 250);
    }
    show(-1, c);
  }
  // let go on a crossing without swiping: the word waits there for a swipe or a tap
  function wait(w, c) { pend = { w: w, c: c }; sel = w; aim = -1; cross = c; draw(); drawStatus('swipe across or down'); }
  function tapWord(i) {
    pend = null; cross = -1;
    if (prog.at[i] >= 0) takeBack(i);
    sel = sel === i ? -1 : i; draw();
  }
  function tapSquare(c, dx, dy) {
    if (pend) { // the swipe, or a tap further along one of the two ways, that settles it
      var s = Math.hypot(dx, dy) > geometry().size * 0.4 ? along(pend.c, dx, dy)
        : at_(pend.c).filter(function (i) { return c !== pend.c && W5Cram.cells(spaces[i]).indexOf(c) >= 0; })[0];
      if (s !== undefined) place(pend.w, s);
      return;
    }
    if (sel >= 0) {
      if (!at_(c).length) return;
      var one = only(sel, c);
      return one >= 0 ? place(sel, one) : wait(sel, c);
    }
    var w = wordAt(c);
    if (w >= 0) { takeBack(w); sel = w; draw(); }
  }
  function cancelDrag() {
    if (drag && lifted) prog.at = past.pop();
    drag = null; lifted = false; aim = -1; cross = -1; pend = null; unlock();
    if (floatEl) { floatEl.style.display = 'none'; cursorEl.style.display = 'none'; }
  }
  document.addEventListener('pointerdown', function (e) {
    if (e.button || !e.target.closest || !playing() || drag) return;
    var w = e.target.closest('button.cr-word'), c = e.target.closest('.cr-cell');
    if (!w && !c) return;
    e.preventDefault();
    var i = w ? +w.getAttribute('data-w') : pend ? -1 : wordAt(+c.getAttribute('data-c'));
    drag = { w: i, cell: c ? +c.getAttribute('data-c') : -1, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId };
  });
  document.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id || drag.w < 0) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moved) {
      if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 10) return;
      drag.moved = true; sel = drag.w; pend = null; unlock();
      if (prog.at[drag.w] >= 0) { snap(); lifted = true; prog.at[drag.w] = -1; }
      draw();
    }
    aimAt();
  });
  function end(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var d = drag;
    if (cancelled) { cancelDrag(); sel = -1; return draw(); }
    drag = null; floatEl.style.display = 'none'; cursorEl.style.display = 'none'; clearTimeout(dwell);
    if (d.moved) {
      var s = aim, x = cross; aim = -1; cross = -1; unlock();
      if (s >= 0) return place(d.w, s);
      lifted = false; // dropped off the spaces: a word taken off the board stays off (undo puts it back)
      if (x >= 0) return wait(d.w, x);
      sel = -1; save(); return draw();
    }
    if (d.cell < 0) return tapWord(d.w);
    tapSquare(d.cell, e.clientX - d.x0, e.clientY - d.y0);
  }
  document.addEventListener('pointerup', function (e) { end(e, false); });
  document.addEventListener('pointercancel', function (e) { end(e, true); });

  // ---------- result and sharing ----------
  var resultPanel;
  function lines() {
    var par = clockText(W5Cram.par(words.length));
    return prog.over ? [prog.inTime + ' of ' + words.length + ' words in ' + clockText(W5Cram.limit(words.length)) + ' (par ' + par + ')']
      : [words.length + ' words in ' + clockText(seconds()) + ' (par ' + par + ')' + (prog.given.length ? ' \u00b7 hints ' + prog.given.length : '')];
  }
  // The board with no letters: a word in its place, a hinted square, a square not solved, no square.
  // A game that ran out of time shows how it stood when the time ran out.
  function picture() {
    var at = prog.atTime || prog.at, mark = {};
    spaces.forEach(function (s) { W5Cram.cells(s).forEach(function (c) { mark[c] = '\u2b1b'; }); });
    at.forEach(function (s, w) { if (s >= 0 && solution[s] === words[w]) W5Cram.cells(spaces[s]).forEach(function (c) { mark[c] = W5Shell.right(); }); });
    prog.given.forEach(function (c) { mark[c] = '\ud83d\udfe7'; });
    var rows = [];
    for (var r = 0; r < W5Cram.N; r++) {
      var line = '';
      for (var k = 0; k < W5Cram.N; k++) line += mark[r * W5Cram.N + k] || '\u2b1c';
      rows.push(line);
    }
    return rows;
  }
  function shareText() {
    return [GAME + ' #' + puzzle.n + '  ' + prog.score + ' point' + (prog.score === 1 ? '' : 's')].concat(lines()).concat(picture())
      .concat('https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date).join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today());
    b.textContent = '';
    lines().forEach(function (t) { b.appendChild(el('p', { text: t })); });
    if (prog.over && prog.done && !prog.gaveUp) b.appendChild(el('p', { text: 'you finished it in ' + clockText(seconds()) + '.' }));
    if (!prog.over) b.appendChild(el('p', { text: words.length + ' for the words + ' + (prog.score - words.length) + ' for time under par' }));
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
    if (prog && (prog.done || prog.over)) return showResult();
    if (statsEl) flash('finish first to share');
  }

  // ---------- leaving, archive, help ----------
  var archivePanelClose = null;
  // Has today's puzzle been finished? Then there is no "new puzzle" to announce while an earlier one is open.
  function todayDone() { var t = (W5Stats.load(GAME).progress || {})[W5Clock.today()]; return !!(t && t.done); }
  function leave(url, target) {
    if (target === date) { if (archivePanelClose) archivePanelClose(); return; }
    if (running() && !prog.over) {
      if (!window.confirm('Leave this puzzle? It is saved and its clock stops' + (W5Clock.today() === date ? ', but it will no longer count towards your streak.' : '.'))) return;
      stop(); prog.abandoned = true; save();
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
        return { text: p.done || p.over ? p.score + ' pts' : 'in progress', done: p.done };
      },
      onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); }
    });
  }
  function helpBody(body) {
    W5Shell.helpDoc(body, {
      objective: 'Fit all the words into the board, crossword style, as quickly as possible.',
      gameplay: [
        'Every word reads left to right or top to bottom, and there is only one way to fit them all. There are 10 words on Monday, one more each day, and 16 on Sunday.',
        'Drag a word onto a space: the rings show the spot that counts, just above your finger. Where two spaces cross, rest there for a moment, then slide sideways for across or up and down for down. You can also tap a word, then tap a square.',
        'A word that disagrees with what is already there flashes and goes back. Tap a placed word, or drag it, to move it. \u201cundo\u201d steps back one move.',
        'The clock starts when you press start, and stops if you leave the app. A hint fills in one square and adds ' + W5Cram.HINT_SECONDS + ' seconds.'],
      scoring: [
        'Score: 1 point for each word, plus 1 for finishing under par, and 1 more for every full ' + W5Cram.POINT_SECONDS + ' seconds under it (par is 15 seconds a word). Time is up at twice par: you score the words in their right places, and may carry on to the end. Finishing in time is a win.',
        'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day; archive puzzles never count.']
    });
  }
})();
