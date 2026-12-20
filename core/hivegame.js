// Game screen for hive5: a honeycomb of seven letters. Words are swiped or tapped. The files hold
// the letters and the number of possible words; the words themselves are found in the browser.
(function () {
  'use strict';
  var GAME = 'hive5', SVG = 'http://www.w3.org/2000/svg';
  var ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, listVersion, allowed, everyday = null, base, list, possible, par, stats, prog, ticker;
  var combEl, trailEl, wordEl, statsEl, infoEl, listEl, clockEl, actionEl, typed = '';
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
      allowed = set;
      base = W5Marks.rot13(puzzle.l);
      list = W5Hive.spellable(base, Array.from(set));
      possible = list.filter(function (w) { return w.indexOf(base[0]) >= 0; });
      par = puzzle.p;
      // the answer list tells which finds are obscure; the game works without it
      W5Shell.loadCheckLists(listVersion).then(function (l) { everyday = l.answers; }, function () {});
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, found: [], ends: null, done: false, score: 0, turn: 0 };
      // a game begun under the first scoring is scored afresh
      if (!prog.done) prog.score = W5Hive.score(prog.found.length, par);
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
        if (!document.querySelector('.c5-banner')) render();
      }
      schedule();
    };
    var schedule = function () { setTimeout(check, Math.min(W5Clock.msUntilNextDay() + 500, 3600000)); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    schedule();
  }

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
    return W5Stats.recordResult(s, { puzzleDate: d, startedDate: p.abandoned ? 'abandoned' : p.startedDate, won: p.score >= W5Hive.WIN, score: p.score });
  }
  function save() { stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats); }
  function finish() {
    if (prog.done) return;
    prog.done = true; typed = ''; clearInterval(ticker);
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
    app.textContent = ''; typed = ''; clearInterval(ticker); settle();
    var today = W5Clock.today();
    if (todayMode && date < today) {
      var b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
      var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + GAME + '/?d=' + today, today); };
      b.appendChild(go); app.appendChild(b);
    }
    clockEl = el('span');
    app.appendChild(el('div', { 'class': 'c5-meta' }, [el('span', { text: GAME + ' #' + puzzle.n }), clockEl]));
    statsEl = el('div', { 'class': 'gr-stats', 'aria-live': 'polite' });
    wordEl = el('div', { 'class': 'gr-word', 'aria-live': 'polite' });
    combEl = document.createElementNS(SVG, 'svg');
    combEl.setAttribute('class', 'hv-comb');
    combEl.setAttribute('viewBox', '-2 -2 ' + (W5Hive.WIDTH + 4) + ' ' + (W5Hive.HEIGHT + 4));
    combEl.setAttribute('aria-label', 'honeycomb of letters');
    infoEl = el('div', { 'class': 'hv-choices', 'aria-live': 'polite' });
    actionEl = el('div', { 'class': 'gr-actions' });
    listEl = el('div', { 'class': 'gr-list', 'aria-label': 'words found' });
    [statsEl, wordEl, el('div', { 'class': 'c5-boardbox gr-box hv-box' }, [combEl]), infoEl, actionEl, listEl].forEach(function (e) { app.appendChild(e); });
    drawComb(); drawStatus(); listen();
    if (prog.ends && !prog.done) { tick(); ticker = setInterval(tick, 500); }
    else clockEl.textContent = prog.done ? 'finished' : W5Hive.HOURS + ' hours from your first word';
  }
  // the letters as they sit now: the centre stays, "rotate" turns the other six (view only)
  function view() {
    var outer = base.slice(1), t = (prog.turn || 0) % 6;
    return base[0] + outer.slice(6 - t) + outer.slice(0, 6 - t);
  }
  function node(name, attrs) {
    var e = document.createElementNS(SVG, name);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function drawComb() {
    var letters = view(), R = W5Hive.R;
    combEl.textContent = '';
    var size = R - 1.5; // drawn a little small, to leave a gap; touch areas are unchanged
    W5Hive.CENTRES.forEach(function (c, i) {
      var points = [];
      for (var k = 0; k < 6; k++) {
        var a = Math.PI / 180 * (60 * k - 90);
        points.push((c[0] + size * Math.cos(a)).toFixed(2) + ',' + (c[1] + size * Math.sin(a)).toFixed(2));
      }
      var g = node('g', { 'class': 'hv-cell' + (i ? '' : ' queen'), 'data-i': i, role: 'button', tabindex: 0, 'aria-label': letters[i] + (i ? '' : ', centre letter') });
      g.appendChild(node('polygon', { points: points.join(' ') }));
      var t = node('text', { x: c[0], y: c[1] });
      t.textContent = letters[i].toUpperCase();
      g.appendChild(t);
      g.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); type(view()[i]); } };
      combEl.appendChild(g);
    });
    trailEl = node('polyline', { 'class': 'hv-trail', points: '' });
    combEl.appendChild(trailEl);
  }
  function drawStatus() {
    actionEl.textContent = ''; listEl.textContent = '';
    button('rotate ', function () { prog.turn = ((prog.turn || 0) + 1) % 6; if (prog.startedDate) save(); drawComb(); }).appendChild(W5Shell.icon('rotate'));
    var n = prog.found.length, total = possible.length, pts = W5Hive.score(n, par);
    statsEl.textContent = [n + (n === 1 ? ' word' : ' words'), 'par ' + par, 'target ' + total, pts + (pts === 1 ? ' pt' : ' pts')]
      .concat(prog.done || n === total ? [] : ['next ' + W5Hive.nextAt(n, par)]).join(' \u00b7 ');
    if (prog.done) button('result', showResult);
    else {
      button('delete ', function () { settle(); typed = typed.slice(0, -1); note(typed); }).appendChild(W5Shell.icon('erase'));
      var f = button('finish', function () { if (window.confirm('Finish now and bank ' + pts + ' point' + (pts === 1 ? '' : 's') + '? You cannot add more words afterwards.')) finish(); });
      f.disabled = !n;
    }
    drawFound();
  }
  // as in grid5: the latest few finds on the play screen, all of them in order on a tap
  var LATEST = 4, wordsPanel;
  function drawFound() {
    if (!prog.found.length) return;
    var latest = prog.found.slice(-LATEST).reverse();
    var b = el('button', { type: 'button', 'class': 'gr-latest', 'aria-label': 'show all ' + prog.found.length + ' words found' }, [
      el('span', { text: latest.join('  ') }), el('strong', { text: 'all ' + prog.found.length + ' ' }, [W5Shell.icon('more')])]);
    b.onclick = function () {
      wordsPanel = wordsPanel || W5Shell.panel('words found');
      var all = el('div', { 'class': 'gr-all' });
      prog.found.slice().sort().forEach(function (w) { all.appendChild(el('span', { text: w })); });
      wordsPanel.body.textContent = ''; wordsPanel.body.appendChild(all); wordsPanel.open();
    };
    listEl.appendChild(b);
  }
  var remarkTimer;
  function remark(text) {
    var old = document.querySelector('.gr-remark');
    if (old) old.remove();
    var r = el('div', { 'class': 'gr-remark', role: 'status', text: text });
    combEl.parentNode.appendChild(r);
    clearTimeout(remarkTimer); remarkTimer = setTimeout(function () { r.remove(); }, 2500);
  }
  function button(label, fn) { var b = el('button', { type: 'button', 'class': 'w5-btn', text: label }); b.onclick = fn; actionEl.appendChild(b); return b; }
  function note(t) { if (wordEl) wordEl.textContent = t; }
  // Letters left by a swipe that stopped short change colour and go after a second, unless the
  // player starts to carry on (David). Tapped letters never time out.
  var HOLD = 1000, holdTimer, held = false;
  function hold() {
    settle(); held = true; wordEl.classList.add('pending');
    holdTimer = setTimeout(function () { settle(); typed = ''; note(''); }, HOLD);
  }
  function settle() { clearTimeout(holdTimer); held = false; if (wordEl) wordEl.classList.remove('pending'); }

  // ---------- input ----------
  // A short press is a tapped letter (the fifth enters the word). Anything longer is a swipe.
  function where(e) {
    var p = combEl.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    var q = p.matrixTransform(combEl.getScreenCTM().inverse());
    return { x: q.x, y: q.y, t: e.timeStamp };
  }
  function light(cells) {
    Array.prototype.forEach.call(combEl.querySelectorAll('.hv-cell'), function (g, i) { g.classList.toggle('on', cells.indexOf(i) >= 0); });
  }
  function listen() {
    var points = null, far = 0, looped = false, wasHeld = false;
    combEl.onpointerdown = function (e) {
      var p = where(e), c = W5Hive.cellAt(p.x, p.y, W5Hive.R);
      if (c < 0 || e.button || prog.done) return;
      e.preventDefault(); combEl.setPointerCapture(e.pointerId);
      points = [p]; far = 0; looped = false; light([c]);
      wasHeld = held; settle();
    };
    combEl.onpointermove = function (e) {
      if (!points) return;
      var p = where(e);
      points.push(p);
      far = Math.max(far, Math.hypot(p.x - points[0].x, p.y - points[0].y));
      // a short movement is a tap, unless it went round in a circle
      if (!looped && W5Hive.trace(points).loops) looped = true;
      if (far < W5Hive.R * 0.8 && !looped) return;
      trailEl.setAttribute('points', points.map(function (q) { return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' '));
      var t = W5Hive.trace(points);
      light(t.cells); infoEl.textContent = '';
      note(typed + W5Hive.read(points, view(), []).literal);
    };
    combEl.onpointerup = function (e) {
      if (!points) return;
      var p = where(e), path = points.concat(p); points = null;
      light([]); trailEl.setAttribute('points', '');
      if (far < W5Hive.R * 0.8 && !looped) {
        var c = W5Hive.cellAt(path[0].x, path[0].y, W5Hive.R);
        return type(view()[c]);
      }
      swiped(path);
    };
    combEl.onpointercancel = function () { points = null; light([]); trailEl.setAttribute('points', ''); note(typed); if (wasHeld) hold(); };
  }
  function type(letter) {
    if (prog.done) return;
    settle(); infoEl.textContent = '';
    typed += letter; note(typed);
    if (typed.length === W5Hive.LENGTH) { var w = typed; typed = ''; submit(w); }
  }
  // a desktop keyboard works too
  document.addEventListener('keydown', function (e) {
    if (!prog || prog.done || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.w5-panel.open')) return;
    var k = e.key.toLowerCase();
    if (k === 'backspace') { settle(); typed = typed.slice(0, -1); note(typed); }
    else if (k.length === 1 && base.indexOf(k) >= 0) type(k);
  });
  // What a swipe meant. It carries on from any letters already entered, unless it spells five by
  // itself. One word goes straight in; if it could be several, the player picks; fewer than five
  // letters stay, to be finished with another swipe or with taps.
  function swiped(path) {
    var letters = view(), got = W5Hive.read(path, letters, list, typed);
    if (typed && got.literal.length === W5Hive.LENGTH) { typed = ''; got = W5Hive.read(path, letters, list); }
    infoEl.textContent = '';
    if (!got.words.length) {
      var all = typed + got.literal;
      if (all.length > W5Hive.LENGTH) { typed = ''; return note(all + ' \u00b7 too many letters'); }
      if (all.length < W5Hive.LENGTH) { typed = all; note(typed); if (typed) hold(); return; }
      typed = '';
      return submit(all);
    }
    var usable = got.words.filter(function (w) { return w.indexOf(base[0]) >= 0; });
    var fresh = usable.filter(function (w) { return prog.found.indexOf(w) < 0; });
    if (fresh.length === 1) { typed = ''; return submit(fresh[0]); }
    if (fresh.length > 1) {
      note('which word?');
      fresh.slice(0, 4).forEach(function (w) {
        var b = el('button', { type: 'button', 'class': 'hv-choice', text: w });
        b.onclick = function () { infoEl.textContent = ''; typed = ''; submit(w); };
        infoEl.appendChild(b);
      });
      return;
    }
    var w = usable[0] || got.words[0]; // "already found", or "needs" the centre letter
    typed = '';
    submit(w);
  }
  function submit(w) {
    if (prog.done) return;
    if (prog.ends && W5Clock.now() >= prog.ends) return finish();
    if (w.length < 2) return note('');
    if (w.length !== W5Hive.LENGTH) return note(w + ' \u00b7 five letters needed');
    if (w.indexOf(base[0]) < 0) return note(w + ' \u00b7 needs ' + base[0].toUpperCase());
    if (!allowed.has(w)) return note(w + ' \u00b7 not accepted');
    if (prog.found.indexOf(w) >= 0) return note(w + ' \u00b7 already found');
    if (!prog.startedDate) prog.startedDate = W5Clock.today(); // a streak day must be STARTED on its own day
    prog.playedDate = W5Clock.today();
    var first = !prog.ends;
    if (first) prog.ends = W5Clock.now() + W5Hive.HOURS * 3600000;
    prog.found.push(w); prog.score = W5Hive.score(prog.found.length, par); save();
    if (first) { render(); } else drawStatus();
    note(w + ' \u2713');
    if (everyday && !everyday.has(w)) remark(W5Remarks.pick());
    if (prog.found.length === possible.length) finish();
  }

  // ---------- result and sharing ----------
  var resultPanel;
  function shareText() {
    var n = prog.found.length;
    return [GAME + ' #' + puzzle.n + '  ' + prog.score + ' point' + (prog.score === 1 ? '' : 's'),
      n + (n === 1 ? ' word' : ' words') + ' \u00b7 par ' + par + ' \u00b7 target ' + possible.length,
      // ten squares up to par, then orange ones for the points beyond it
      '\ud83d\udfe9'.repeat(Math.min(10, prog.score)) + '\u2b1c'.repeat(Math.max(0, 10 - prog.score)) + '\ud83d\udfe7'.repeat(Math.max(0, prog.score - 10)),
      'https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date].join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today());
    b.textContent = '';
    b.appendChild(el('p', { text: 'you found ' + prog.found.length + ' of a possible ' + possible.length + ' words (par ' + par + ').' }));
    var why = prog.abandoned ? 'you left this puzzle part-way, so it cannot contribute to your streak.'
      : prog.startedDate !== date ? 'archive game: archive games cannot contribute to a streak.' : '';
    b.appendChild(el('p', { text: why ? 'score ' + prog.score + ' \u00b7 ' + why : 'score ' + prog.score + ' \u00b7 streak ' + now.streak + ' \u00b7 accumulator ' + now.accumulator }));
    var btn = el('button', { type: 'button', 'class': 'w5-btn', text: 'copy to share' });
    btn.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(shareText()) : Promise.reject()).then(function () { btn.textContent = 'copied'; }, function () { window.prompt('copy this result:', shareText()); });
    };
    b.appendChild(btn); W5Archive.offerNext(b, { start: meta.start, today: W5Clock.today(), current: date, progress: stats.progress, onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); } });
    b.appendChild(el('pre', { text: shareText() }));
    var missed = possible.filter(function (w) { return prog.found.indexOf(w) < 0; });
    if (missed.length) {
      b.appendChild(el('p', { text: 'words you missed (everyday words are in bold):' }));
      var box = el('div', { 'class': 'gr-missed' });
      missed.forEach(function (w) {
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
  function leave(url, target) {
    if (target === date) { if (archivePanelClose) archivePanelClose(); return; }
    if (prog && prog.startedDate && !prog.done) {
      if (!window.confirm('Leave this puzzle? It is saved and its clock keeps running, but it will no longer count towards your streak.')) return;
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
    ['Find as many five-letter words as you can from the seven letters. Every word must use the centre letter. Letters may be used more than once.',
     'Swipe or tap. To swipe, start on the first letter and slide to each of the others in turn: where you start, turn, pause and lift is what counts. Draw a small circle on a letter to use it twice. A swipe of fewer than five letters changes colour and is cleared after a second unless you start to carry on, with another swipe or a tap. If a swipe could mean more than one word, you are asked which.',
     'To tap, press the letters one at a time; the fifth enters the word. A wrong word costs nothing. \u201crotate\u201d turns the outer letters.',
     'Any word in the word5 dictionary counts, plurals included. Excluded words do not. No hive holds an S.',
     'Par is the number of everyday words the letters can make, and target is the number of all words. Score: 1 point for every 10% of par, so unusual words can take you past 10 points. ' + W5Hive.WIN + ' points or more counts as a win.',
     'You have ' + W5Hive.HOURS + ' hours from your first word. The clock keeps running while the app is closed. Finish early if you like.',
     'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day; archive puzzles never count.']
      .forEach(function (t) { body.appendChild(el('p', { text: t })); });
  }
})();
