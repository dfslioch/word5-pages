// Clue5: guess the hidden word in six tries.
// The browser only READS prebuilt puzzle files (puzzles/clue5/YYYY-MM.json); nothing is generated here.
(function () {
  'use strict';
  var GAME = 'clue5', MAX = 6, ROOT = W5Shell.root, PZ = ROOT + 'puzzles/clue5/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, answer, allowed, stats, prog, cur = '', toastTimer;
  var todayMode = !new URLSearchParams(location.search).get('d');

  W5Shell.init({ game: GAME, title: 'clue5', onHelp: helpBody, onArchive: archiveBody, onShare: shareFromMenu });

  // ---------- start-up ----------
  W5Clock.sync(ROOT + 'games.json').then(function () {
    return fetch(PZ + 'index.json').then(function (r) { return r.json(); });
  }).then(function (m) {
    meta = m; stats = W5Stats.load(GAME);
    var today = W5Clock.today();
    date = new URLSearchParams(location.search).get('d') || today;
    // Never replace a game in progress: if an earlier puzzle was started but not finished, show it
    // and just tell the player the new one is ready.
    if (todayMode) { var open = unfinishedBefore(today); if (open) date = open; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < meta.start || date > meta.through) return say('there is no puzzle for that date.');
    if (!W5Clock.isRevealed(date)) return say('that puzzle is not available yet.');
    return fetch(PZ + date.slice(0, 7) + '.json').then(function (r) { return r.json(); }).then(function (month) {
      puzzle = month.days[date]; answer = W5Marks.rot13(puzzle.a);
      return W5Shell.loadAllowed('v' + month.list.slice(1)); // the puzzle's own list version (L1 -> v1)
    }).then(function (set) {
      allowed = set;
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, guesses: [], done: false, won: false, score: 0 };
      render(); watchRollover(); prefetchNextMonth(today);
    });
  }).catch(function () { say('could not load the puzzle. check your connection and try again.'); });

  function say(t) { app.textContent = ''; app.appendChild(el('p', { text: t })); }
  function unfinishedBefore(today) {
    var best = null, p = stats.progress || {};
    Object.keys(p).forEach(function (d) { if (d < today && p[d].startedDate && !p[d].done && (!best || d > best)) best = d; });
    return best;
  }
  function prefetchNextMonth(today) { // fetch ahead so the next month works offline; it stays hidden until its day arrives
    if (W5Clock.addDays(today, 7).slice(0, 7) !== today.slice(0, 7)) fetch(PZ + W5Clock.addDays(today, 7).slice(0, 7) + '.json').catch(function () {});
  }

  // ---------- day rollover (00:00 UTC) ----------
  function watchRollover() {
    if (!todayMode) return;
    var check = function () {
      if (date < W5Clock.today()) { // the day has rolled over
        if (prog.done || !prog.guesses.length) { location.reload(); return; } // finished or untouched: load the new puzzle
        if (!document.querySelector('.c5-banner') && !todayDone()) render();                 // in progress: keep it, show the notice
      }
      schedule();
    };
    var schedule = function () { setTimeout(check, Math.min(W5Clock.msUntilNextDay() + 500, 3600000)); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    schedule();
  }

  // ---------- rendering ----------
  var rowsEl, keysEl, toastEl, actionEl;
  function render() {
    app.textContent = '';
    var today = W5Clock.today();
    if (todayMode && date < today && !todayDone()) { // a new puzzle is ready but an earlier one is in progress
      var b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
      var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + 'clue5/?d=' + today, today); };
      b.appendChild(go); app.appendChild(b);
    }
    app.appendChild(el('div', { 'class': 'c5-meta' }, [el('span', { text: 'clue5 #' + puzzle.n + ' \u00b7 ' + date }), el('span', { text: 'par ' + puzzle.p })]));
    rowsEl = el('div', { 'class': 'c5-board', role: 'grid', 'aria-label': 'guesses' });
    toastEl = el('div', { 'class': 'c5-toast', 'aria-live': 'polite' });
    keysEl = el('div', { 'class': 'c5-keys' });
    actionEl = el('div', { 'class': 'st-actions' }); // a "result" button above the keyboard once finished, as in mind5
    app.appendChild(el('div', { 'class': 'c5-boardbox' }, [rowsEl])); app.appendChild(toastEl); app.appendChild(actionEl); app.appendChild(keysEl);
    drawBoard(); drawKeys(); drawActions();
    if (!window._c5keys) { window._c5keys = true; document.addEventListener('keydown', onKey); }
  }

  function drawBoard() {
    rowsEl.textContent = '';
    for (var r = 0; r < MAX; r++) {
      var row = el('div', { 'class': 'c5-row', role: 'row' }), g = prog.guesses[r], marks = g ? W5Marks.feedback(g, answer) : null;
      for (var c = 0; c < 5; c++) {
        var t = el('div', { 'class': 'c5-tile', role: 'gridcell' }), ch = g ? g[c] : (r === prog.guesses.length && !prog.done ? cur[c] : '');
        if (ch) t.textContent = ch;
        if (marks) {
          t.setAttribute('data-m', marks[c]);
          t.setAttribute('aria-label', ch + ', ' + { g: 'right place', y: 'in the word, elsewhere', x: 'not in the word' }[marks[c]]);
          // Repeat badge: once a letter is found, show how many times it occurs in the answer (if more than once).
          var n = W5Marks.count(answer, ch);
          if (marks[c] !== 'x' && n > 1) t.appendChild(el('span', { 'class': 'c5-badge', text: '\u00d7' + n, title: 'appears ' + n + ' times' }));
        } else if (ch) t.className += ' typed';
        row.appendChild(t);
      }
      rowsEl.appendChild(row);
    }
  }

  function drawActions() {
    actionEl.textContent = '';
    if (!prog.done) return;
    var rb = el('button', { type: 'button', 'class': 'w5-btn', text: 'result' }); rb.onclick = showResult; actionEl.appendChild(rb);
  }

  var ROWS = ['qwertyuiop', 'asdfghjkl', '*zxcvbnm<'];
  function drawKeys() {
    var best = {}, rank = { x: 1, y: 2, g: 3 };
    prog.guesses.forEach(function (g) { var m = W5Marks.feedback(g, answer); for (var i = 0; i < 5; i++) if (!best[g[i]] || rank[m[i]] > rank[best[g[i]]]) best[g[i]] = m[i]; });
    keysEl.textContent = '';
    ROWS.forEach(function (r) {
      var row = el('div', { 'class': 'c5-keyrow' });
      r.split('').forEach(function (k) {
        var label = k === '*' ? 'enter' : k === '<' ? 'back' : k;
        var b = el('button', { type: 'button', 'class': 'key' + (k === '*' || k === '<' ? ' wide' : ''), text: label, 'aria-label': label });
        if (best[k]) b.setAttribute('data-m', best[k]);
        b.onclick = function () { press(k === '*' ? 'Enter' : k === '<' ? 'Backspace' : k); };
        row.appendChild(b);
      });
      keysEl.appendChild(row);
    });
  }

  // ---------- input ----------
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !rowsEl || document.querySelector('.w5-panel.open')) return;
    if (e.key === 'Enter' || e.key === 'Backspace' || /^[a-zA-Z]$/.test(e.key)) { if (document.activeElement && document.activeElement.tagName === 'BUTTON' && e.key === 'Enter') return; press(e.key); }
  }
  function press(k) {
    if (prog.done) return;
    if (k === 'Enter') return submit();
    if (k === 'Backspace') cur = cur.slice(0, -1);
    else if (/^[a-zA-Z]$/.test(k) && cur.length < 5) cur += k.toLowerCase();
    drawBoard();
  }
  function toast(t) { if (!toastEl) return; toastEl.textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.textContent = ''; }, 1800); }

  function submit() {
    if (cur.length < 5) return toast('not enough letters');
    if (!allowed.has(cur)) return toast('not in the word list');
    if (!prog.startedDate) prog.startedDate = W5Clock.today(); // a streak day must be STARTED on its own day
    prog.guesses.push(cur);
    prog.playedDate = W5Clock.today(); // the word check is off while this is under way
    var won = cur === answer; cur = '';
    if (won || prog.guesses.length >= MAX) {
      prog.done = true; prog.won = won;
      prog.score = won ? MAX + 1 - prog.guesses.length : 0; // provisional: 6 points for a 1-guess win ... 1 for a 6-guess win, 0 for a loss
    }
    stats = W5Stats.withProgress(stats, date, prog);
    if (prog.done) stats = W5Stats.recordResult(stats, { puzzleDate: date, startedDate: prog.abandoned ? 'abandoned' : prog.startedDate, won: won, score: prog.score });
    W5Stats.save(GAME, stats);
    drawBoard(); drawKeys(); drawActions();
    if (prog.done) setTimeout(showResult, 600);
  }

  // ---------- result and sharing ----------
  var resultPanel;
  function shareText() {
    var lines = prog.guesses.map(function (g) { return W5Marks.feedback(g, answer).replace(/g/g, W5Shell.right()).replace(/y/g, '\ud83d\udfe7').replace(/x/g, '\u2b1b'); });
    return ['clue5 #' + puzzle.n + '  ' + (prog.won ? prog.guesses.length : 'X') + '/' + MAX + '  (par ' + puzzle.p + ')'].concat(lines, ['https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date]).join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, cur2 = W5Stats.currentStreak(stats, W5Clock.today());
    b.textContent = '';
    b.appendChild(el('p', { text: prog.won ? 'solved in ' + prog.guesses.length + ' of ' + MAX + ' (par ' + puzzle.p + ').' : 'the word was ' + answer + '.' }));
    // Only a puzzle started on its own day (and not left part-way) can count towards a streak.
    var note = prog.abandoned ? 'you left this puzzle part-way, so it cannot contribute to your streak.'
      : prog.startedDate !== date ? 'archive game: archive games cannot contribute to a streak.' : '';
    b.appendChild(el('p', { text: note ? 'score ' + prog.score + ' \u00b7 ' + note : 'score ' + prog.score + ' \u00b7 streak ' + cur2.streak + ' \u00b7 accumulator ' + cur2.accumulator }));
    b.appendChild(el('pre', { text: shareText() }));
    var btn = el('button', { type: 'button', 'class': 'w5-btn w5-block', text: 'copy to share' });
    btn.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(shareText()) : Promise.reject()).then(function () { btn.textContent = 'copied'; }, function () { window.prompt('copy this result:', shareText()); });
    };
    b.appendChild(btn); W5Archive.offerNext(b, { start: meta.start, today: W5Clock.today(), current: date, progress: stats.progress, onOpen: function (d) { leave(ROOT + 'clue5/?d=' + d, d); } }); resultPanel.open();
  }

  function shareFromMenu() {
    if (prog && prog.done) return showResult();
    toast('finish the puzzle to share it');
  }

  // ---------- leaving a puzzle ----------
  // A streak needs the puzzle finished without moving to another puzzle, so confirm before leaving one that is under way.
  // Has today's puzzle been finished? Then there is no "new puzzle" to announce while an earlier one is open.
  function todayDone() { var t = (W5Stats.load(GAME).progress || {})[W5Clock.today()]; return !!(t && t.done); }
  function leave(url, target) {
    if (target === date) { if (archivePanelClose) archivePanelClose(); return; } // already on that puzzle
    if (prog && prog.startedDate && !prog.done) {
      if (!window.confirm('Leave this puzzle? Your guesses are saved' + (W5Clock.today() === date ? ', but it will no longer count towards your streak.' : '.'))) return;
      prog.abandoned = true; stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats);
    }
    location.href = url;
  }

  // ---------- archive and help ----------
  var archivePanelClose = null;
  function archiveBody(body, close) {
    archivePanelClose = close;
    if (!meta) { body.textContent = 'loading\u2026'; return; }
    var s = W5Stats.load(GAME);
    W5Archive.render(body, {
      start: meta.start, today: W5Clock.today(), current: date,
      status: function (d) {
        var p = W5Stats.getProgress(s, d);
        if (!p || !p.guesses.length) return { text: '', done: false };
        return { text: p.done ? (p.won ? p.guesses.length : 'X') + '/' + MAX : 'in progress', done: p.done };
      },
      onOpen: function (d) { leave(ROOT + 'clue5/?d=' + d, d); }
    });
  }
  function helpBody(body) {
    W5Shell.helpDoc(body, {
      objective: 'Guess the hidden five-letter word in as few tries as possible. You have six.',
      gameplay: [
        'Type a word and press enter. Each guess must be a word in the word5 dictionary.',
        'After each guess every tile is marked: \u2713 teal = right letter, right place; ~ orange = in the word, but elsewhere; dark grey = not in the word.',
        'Repeat badge: when a letter you have found appears more than once in the hidden word, its tile shows a small \u00d72 (or \u00d73).'],
      scoring: [
        'Score: 7 minus your guesses (6 for a first-guess win, 1 for a sixth-guess win, 0 for a miss).',
        'Par is the average number of guesses a simple solver needs for that day\u2019s word, so a hard day reads as hard.',
        'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day and finished; archive puzzles never count.']
    });
  }
})();
