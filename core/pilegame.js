// Game screen for pile5. The pile and its six words are prebuilt; tiles are picked one at a time
// and the player is timed. A saved game is the tiles used for each word found, and the times.
(function () {
  'use strict';
  var GAME = 'pile5';
  var ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, map, letters, words, stats, prog, ticker;
  var boardEl, boxEl, slotsEl, statsEl, doneEl, timeEl, actionEl;
  var picked = [], runFrom = null, savedAt = 0, busy = false; // runFrom: when the clock last ran, null while paused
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
      map = W5Pile.build(puzzle.t.map(function (i) { return W5Pile.SPOTS[i]; }));
      letters = W5Marks.rot13(puzzle.g);
      words = W5Marks.rot13(puzzle.w).split(' ');
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, used: [], times: [], hinted: [], elapsed: 0, done: false, score: 0 };
      // a game begun with the old start button, with no word found yet: word 1 is free for it too
      if (!prog.done && !prog.times.length && prog.startedDate) { prog.startedDate = null; prog.elapsed = 0; prog.hinted = []; }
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
        if (!document.querySelector('.c5-banner')) banner();
      }
      schedule();
    };
    var schedule = function () { setTimeout(check, Math.min(W5Clock.msUntilNextDay() + 500, 3600000)); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    schedule();
  }

  // The tiles still in the pile once the found words (and any picks in hand) are taken off.
  function pileNow() {
    var p = prog.used.reduce(function (a, m) { return a & ~m; }, W5Pile.full(map));
    return picked.reduce(function (a, i) { return a & ~(1 << i); }, p);
  }

  // ---------- time ----------
  // As in line5, the pile is on show from the start and the first word is free: the clock starts when
  // it is found. It stops while the app is out of sight, and the pile is covered until the player resumes. It is saved as it goes, so closing the app loses nothing.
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

  function hintSeconds(k) { return prog.hinted.indexOf(k) >= 0 ? W5Pile.HINT_SECONDS : 0; }
  function total() {
    var t = prog.times.reduce(function (a, b) { return a + b; }, 0);
    if (running()) t += W5Pile.seconds(prog.elapsed) + hintSeconds(prog.times.length);
    return t;
  }
  function clockText(s) { var m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); }
  function drawTimes() {
    if (timeEl) timeEl.textContent = prog.done ? 'finished ' + clockText(total()) : prog.startedDate ? clockText(total()) : 'clock starts at your first word';
  }
  function save() { stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats); }

  // ---------- rendering ----------
  function render() {
    app.textContent = ''; runFrom = null; picked = []; clearInterval(ticker);
    timeEl = el('span');
    app.appendChild(el('div', { 'class': 'c5-meta' }, [el('span', { text: GAME + ' #' + puzzle.n }), timeEl]));
    statsEl = el('div', { 'class': 'gr-stats', 'aria-live': 'polite' });
    slotsEl = el('div', { 'class': 'pl-slots', 'aria-live': 'polite' });
    boardEl = el('div', { 'class': 'pl-board', 'aria-label': 'pile of letter tiles' });
    boxEl = el('div', { 'class': 'c5-boardbox pl-box' }, [boardEl]);
    actionEl = el('div', { 'class': 'gr-actions' });
    doneEl = el('div', { 'class': 'pl-done' });
    [statsEl, slotsEl, boxEl, actionEl, doneEl].forEach(function (e) { app.appendChild(e); });
    drawBoard(); drawStatus();
    if (todayMode && date < W5Clock.today()) banner();
    if (running()) cover(); // come back to a covered pile: the clock waits for "resume"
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
  // The pyramid is drawn as terraces cut into a hillside, so a missing tile reads as ground and not as a
  // hole. Display only. Each level's ring of tiles encloses a terrace that runs up to the ring's inner
  // edges. Where a spot of the ring has no tile (blanked, or taken during play) the terrace carries on into
  // the spot, EXCEPT where that would hide a tile still in the pile on a lower level: there it stops at
  // that tile's edge.
  var TERRACE = [['#f0f6b8', '#a3c46f'], ['#dcec9f', '#8db863'], ['#c5df93', '#78a757'], ['#abd085', '#659549'], ['#8fc07c', '#527f3f']];
  function terraces() {
    var pile = pileNow(), present = map.tiles.filter(function (t, i) { return pile & (1 << i); }), at = {};
    present.forEach(function (t) { at[t.layer + ':' + t.x + ':' + t.y] = true; });
    var cells = [];
    for (var k = 0; k < 5; k++) {
      var g = new Array(100).fill(false), n = k + 1, off = 5 - n, x, y, dx, dy;
      for (y = off + 2; y < off + 2 * n - 2; y++) for (x = off + 2; x < off + 2 * n - 2; x++) g[y * 10 + x] = true; // inside the ring
      for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
        if (r && c && r < n - 1 && c < n - 1) continue; // not a ring spot
        x = off + 2 * c; y = off + 2 * r;
        if (at[k + ':' + x + ':' + y]) continue; // a tile stands here
        for (dy = 0; dy < 2; dy++) for (dx = 0; dx < 2; dx++) g[(y + dy) * 10 + x + dx] = true;
      }
      present.forEach(function (t) {
        if (t.layer <= k) return;
        for (var a = 0; a < 2; a++) for (var b = 0; b < 2; b++) g[(t.y + a) * 10 + t.x + b] = false;
      });
      cells.push(g);
    }
    return cells;
  }
  // The edge of a terrace is drawn about as deep as a tile's own edge (LIP), so the two read as the same
  // height. Where several levels end on the same line each gets its own edge, upper level first. A tile still
  // in the pile also gets a small plinth of its level's terrace showing just under its lower edge.
  var LIP = 1, PLINTH = 2.5, SHOW_HILL = false; // off until the look is agreed (David, 2026-12-24)
  function hill() {
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('class', 'pl-hill'); svg.setAttribute('aria-hidden', 'true');
    var cells = terraces(), pile = pileNow();
    function rect(x, y, w, h, fill) {
      var e = document.createElementNS(NS, 'rect');
      e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('width', w); e.setAttribute('height', h); e.setAttribute('fill', fill); svg.appendChild(e);
    }
    function lower(k, i) { return cells[k][i] && !(i < 90 && cells[k][i + 10]); } // a bottom edge of level k
    for (var k = 4; k >= 0; k--) {
      for (var i = 0; i < 100; i++) {
        if (!lower(k, i)) continue;
        var above = 0; for (var j = 0; j < k; j++) if (lower(j, i)) above++;
        rect((i % 10) * 10 - 0.2, Math.floor(i / 10) * 10 + 10 + above * LIP - 0.2, 10.4, LIP + 0.2, TERRACE[k][1]);
      }
      for (i = 0; i < 100; i++) if (cells[k][i]) rect((i % 10) * 10 - 0.2, Math.floor(i / 10) * 10 - 0.2, 10.4, 10.4, TERRACE[k][0]);
      map.tiles.forEach(function (t, n) {
        if (t.layer !== k || !(pile & (1 << n))) return;
        rect(t.x * 10, t.y * 10, 20, 20 + PLINTH, TERRACE[k][0]); rect(t.x * 10, t.y * 10 + 20 + PLINTH, 20, LIP, TERRACE[k][1]);
      });
    }
    return svg;
  }
  function drawBoard() {
    boardEl.textContent = '';
    if (SHOW_HILL) boardEl.appendChild(hill());
    var pile = pileNow();
    map.tiles.forEach(function (t, i) {
      if (!(pile & (1 << i))) return;
      var open = W5Pile.free(map, pile, i);
      var b = el('button', { type: 'button', 'class': 'pl-tile' + (open ? ' free' : ''), 'data-i': String(i), text: letters[i],
        'aria-label': letters[i] + ', layer ' + (t.layer + 1) + (open ? '' : ', covered') });
      b.style.left = t.x * 10 + '%'; b.style.top = t.y * 10 + '%'; b.style.zIndex = String(5 - t.layer);
      // act on the touch itself (the clock is running); "click" with no pointer is the keyboard
      b.onpointerdown = function (e) { if (!e.button) { e.preventDefault(); pick(i); } };
      b.onclick = function (e) { if (!e.detail) pick(i); };
      boardEl.appendChild(b);
    });
  }
  function drawSlots(word) {
    slotsEl.textContent = '';
    for (var i = 0; i < W5Pile.LENGTH; i++) slotsEl.appendChild(slot(i, word ? word[i] : picked[i] === undefined ? '' : letters[picked[i]]));
  }
  // Pressing a letter in the word puts it, and those after it, back on the pile.
  function slot(i, letter) {
    var b = el('button', { type: 'button', 'class': 'pl-slot', text: letter, 'aria-label': letter ? 'put back from ' + letter : 'empty' });
    b.disabled = !letter;
    b.onclick = function () { back(i); };
    return b;
  }
  function drawStatus() {
    var n = prog.times.length;
    statsEl.textContent = prog.done ? 'all ' + W5Pile.WORDS + ' found \u00b7 score ' + prog.score
      : 'word ' + (n + 1) + ' of ' + W5Pile.WORDS + (hintSeconds(n) ? ' \u00b7 hint +' + W5Pile.HINT_SECONDS + ' s' : '');
    drawSlots();
    doneEl.textContent = prog.times.map(function (t, i) { return words[i]; }).join(' \u00b7 ');
    actionEl.textContent = '';
    if (prog.done) button('result', showResult);
    else {
      button('undo', function () { back(picked.length - 1); }).disabled = !picked.length;
      button('hint +' + W5Pile.HINT_SECONDS + ' s', hint);
    }
    drawTimes();
  }
  function button(label, fn) { var b = el('button', { type: 'button', 'class': 'w5-btn', text: label }); b.onclick = fn; actionEl.appendChild(b); return b; }

  // ---------- play ----------
  function pick(i) {
    if (prog.done || (running() && runFrom === null) || busy || picked.length >= W5Pile.LENGTH || !W5Pile.free(map, pileNow(), i)) return;
    picked.push(i); drawBoard(); drawStatus();
    if (picked.length === W5Pile.LENGTH) check();
  }
  // Keep the first n tiles in hand and return the rest; it costs only the time.
  function back(n) {
    if (busy || n < 0 || n >= picked.length || (running() && runFrom === null)) return;
    picked.length = n; drawBoard(); drawStatus();
  }
  // Shows the first tile of the current word. It costs once per word, however often it is pressed.
  function hint() {
    // before the first word the clock is not running, but a hint still costs its seconds
    if (prog.done || busy || (prog.startedDate && runFrom === null)) return;
    var k = prog.times.length;
    if (prog.hinted.indexOf(k) < 0) { prog.hinted.push(k); save(); }
    picked = []; drawBoard(); drawStatus();
    var first = W5Pile.path(map, letters, pileNow(), words[k])[0];
    boardEl.querySelector('[data-i="' + first + '"]').classList.add('hint');
  }
  function check() {
    var k = prog.times.length, word = picked.map(function (i) { return letters[i]; }).join('');
    busy = true;
    if (word !== words[k]) {
      slotsEl.classList.add('wrong');
      setTimeout(function () { slotsEl.classList.remove('wrong'); busy = false; picked = []; drawBoard(); drawStatus(); }, 450);
      return;
    }
    collect();
    if (!prog.startedDate) { // the first word is free: the clock starts now
      prog.startedDate = W5Clock.today(); prog.times.push(hintSeconds(k)); start();
    } else prog.times.push(W5Pile.seconds(prog.elapsed) + hintSeconds(k));
    prog.used.push(picked.reduce(function (a, i) { return a | (1 << i); }, 0));
    prog.elapsed = 0; prog.playedDate = W5Clock.today(); picked = [];
    if (prog.times.length === W5Pile.WORDS) {
      prog.done = true; runFrom = null; clearInterval(ticker);
      prog.score = W5Pile.score(prog.times.reduce(function (a, b) { return a + b; }, 0));
      stats = W5Stats.withProgress(stats, date, prog);
      stats = W5Stats.recordResult(stats, { puzzleDate: date, startedDate: prog.abandoned ? 'abandoned' : prog.startedDate, won: prog.score >= W5Pile.WIN, score: prog.score });
      W5Stats.save(GAME, stats);
    } else save();
    drawSlots(word); slotsEl.classList.add('right');
    setTimeout(function () {
      slotsEl.classList.remove('right'); busy = false; drawBoard(); drawStatus();
      if (prog.done) showResult();
    }, 350);
  }

  // ---------- result and sharing ----------
  var resultPanel;
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function mark(i) { return hintSeconds(i) ? ' (hint)' : ''; }
  function shareText() {
    return [GAME + ' #' + puzzle.n + '  ' + plural(prog.score, 'point'), 'total ' + total() + ' s']
      .concat(prog.times.map(function (t, i) { return (i + 1) + '. \u25a0\u25a0\u25a0\u25a0\u25a0 ' + t + ' s' + mark(i); }))
      .concat('https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date).join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today());
    b.textContent = '';
    var t = el('table', { 'class': 'ln-times' });
    prog.times.forEach(function (s, i) {
      t.appendChild(el('tr', {}, [el('td', { text: String(i + 1) }), el('td', { text: words[i] }), el('td', { text: s + ' s' + mark(i) })]));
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
    if (statsEl) statsEl.textContent = 'finish first to share';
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
      objective: 'Spell the six words in the pile, one tile at a time, as quickly as possible.',
      gameplay: [
        'Six five-letter words are stacked in the pile. Spell them one tile at a time. Only the brighter tiles can be taken: a darker one is still under another. Taking a tile frees the ones beneath it.',
        'At each step there is only one word to be found, so find the words in turn. The words are everyday words, and everyone gets the same ones.',
        'A wrong word goes back on the pile. \u201cundo\u201d puts back your last tile, and pressing a letter in your word puts back that one and all after it. None of this costs anything but time.',
        'The first word is untimed: the clock starts when you find it, though a hint on it still counts. It stops if you leave the app, and the pile is covered until you resume. A hint shows the first tile of the word and adds ' + W5Pile.HINT_SECONDS + ' seconds.'],
      scoring: [
        'Score: 1 minute or less 6 points, 2 minutes or less 5, and so on down to 1 point for 6 minutes. ' + W5Pile.WIN + ' points or more counts as a win.',
        'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day; archive puzzles never count.']
    });
  }
})();
