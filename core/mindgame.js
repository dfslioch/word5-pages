// Game screen for mind5: guess the hidden word; beside each guess, markers say how many letters are right and in
// the right place (green) and how many are right but in the wrong place (orange), never which letters.
// The grid builds up from the bottom and scrolls like step5's; the keyboard stays at the bottom.
(function () {
  'use strict';
  var GAME = 'mind5';
  var ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, allowed, stats, prog, hidden;
  var typed = '', note = '';
  var todayMode = !new URLSearchParams(location.search).get('d');
  var tapeEl, midEl, metaEl, msgEl, actionEl, keysEl, resultPanel, archivePanelClose = null;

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
      puzzle = month.days[date]; hidden = W5Marks.rot13(puzzle.a);
      return W5Shell.loadCheckLists('v' + month.list.slice(1));
    }).then(function (lists) {
      allowed = lists.allowed;
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, guesses: [], notes: '', done: false, score: 0 };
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
  function save() { stats = W5Stats.withProgress(stats, date, prog); W5Stats.save(GAME, stats); }

  // ---------- rendering ----------
  function render() {
    app.textContent = ''; app.className = 'c5 st mn';
    if (todayMode && date < W5Clock.today()) banner();
    metaEl = el('div', { 'class': 'c5-meta' });
    tapeEl = el('div', { 'class': 'st-tape' });
    msgEl = el('div', { 'class': 'st-msg', 'aria-live': 'polite' });
    actionEl = el('div', { 'class': 'st-actions' });
    keysEl = el('div', { 'class': 'c5-keys' });
    [metaEl, tapeEl, msgEl, actionEl, keysEl].forEach(function (e) { app.appendChild(e); });
    drawKeys(); draw();
    if (!window._mn5keys) { window._mn5keys = true; document.addEventListener('keydown', onKey); }
  }
  function banner() {
    if (todayDone()) return;
    var today = W5Clock.today(), b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
    var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + GAME + '/?d=' + today, today); };
    b.appendChild(go); app.insertBefore(b, app.firstChild);
  }

  // Small SVG marks (typed symbols are missing in some car browsers).
  var SVGNS = 'http://www.w3.org/2000/svg';
  function pip(kind) {
    var p = el('span', { 'class': 'mn-pip ' + kind });
    if (kind !== 'e') {
      var s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
      var path = document.createElementNS(SVGNS, 'path');
      path.setAttribute('d', kind === 'g' ? 'M5 12.5l4.5 4.5L19 7' : 'M4 13c3-6 5-6 8-1s5 5 8-1');
      path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '3.4'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
      s.appendChild(path); p.appendChild(s);
    }
    return p;
  }
  function pips(word) {
    var c = W5Mind.counts(word, hidden), box = el('span', { 'class': 'mn-pips', title: c.g + ' right place, ' + c.o + ' wrong place' }), i;
    for (i = 0; i < c.g; i++) box.appendChild(pip('g'));
    for (i = 0; i < c.o; i++) box.appendChild(pip('o'));
    for (i = c.g + c.o; i < 5; i++) box.appendChild(pip('e'));
    return box;
  }
  function rowEl(word) {
    var row = el('div', { 'class': 'st-row' });
    for (var i = 0; i < 5; i++) {
      var t = el('div', { 'class': 'st-tile', text: word[i] });
      (function (ch) { t.onclick = function () { toggleNote(ch); }; })(word[i]);
      row.appendChild(t);
    }
    return row;
  }
  function liveEl() {
    var row = el('div', { 'class': 'st-row live' });
    for (var i = 0; i < 5; i++) row.appendChild(el('div', { 'class': 'st-tile' + (typed[i] ? ' f' : ''), text: typed[i] || '' }));
    return row;
  }
  function line(gutter, inner, right) {
    var r = el('span', { 'class': 'st-rt mn-rt' }); if (right) r.appendChild(right);
    return el('div', { 'class': 'st-line' }, [el('span', { 'class': 'st-gt', text: gutter }), inner, r]);
  }

  function draw() {
    var n = prog.guesses.length;
    metaEl.textContent = '';
    metaEl.appendChild(el('span', { text: '#' + puzzle.n + ' \u00b7 par ' + W5Mind.PAR + ' \u00b7 guesses ' + n }));
    metaEl.appendChild(el('span', { 'class': 'st-leapstate' + (n > W5Mind.PAR ? ' used' : ''), text: prog.done ? '' : n > W5Mind.PAR ? 'over par' : 'tap a guessed letter to grey it' }));

    tapeEl.textContent = '';
    var rows = el('div', { 'class': 'st-rows' });
    prog.guesses.forEach(function (w, i) { rows.appendChild(line(String(i + 1), rowEl(w), pips(w))); });
    if (!prog.done) rows.appendChild(line(String(n + 1), liveEl()));
    midEl = el('div', { 'class': 'st-mid' }, [rows]);
    // the hidden word, pinned at the top as five blank tiles; it is shown here once the puzzle is over
    var hid = el('div', { 'class': 'st-row mn-hid' + (prog.done ? (prog.gaveUp ? ' gave' : ' won') : '') });
    for (var h = 0; h < 5; h++) hid.appendChild(el('div', { 'class': 'st-tile', text: prog.done ? hidden[h] : '?' }));
    tapeEl.appendChild(el('div', { 'class': 'st-pin' }, [line('', hid)]));
    tapeEl.appendChild(midEl);
    midEl.scrollTop = midEl.scrollHeight;

    msgEl.textContent = prog.done ? '' : note;
    msgEl.className = 'st-msg' + (note ? ' warn' : '');
    drawActions(); markKeys();
  }
  function drawActions() {
    actionEl.textContent = '';
    if (prog.done) { button('result', showResult); return; }
    var clear = button('clear notes', clearNotes), give = button('give up', giveUp);
    clear.disabled = !prog.notes; give.className = 'w5-btn st-quiet';
  }
  function button(label, fn) { var b = el('button', { type: 'button', 'class': 'w5-btn', text: label }); b.onclick = fn; actionEl.appendChild(b); return b; }

  // ---------- keyboard and the player's own notes ----------
  var ROWS = ['qwertyuiop', 'asdfghjkl', '*zxcvbnm<'], keyEls = {};
  function drawKeys() {
    keysEl.textContent = ''; keyEls = {};
    ROWS.forEach(function (r) {
      var row = el('div', { 'class': 'c5-keyrow' });
      r.split('').forEach(function (k) {
        var label = k === '*' ? 'enter' : k === '<' ? 'back' : k;
        var b = el('button', { type: 'button', 'class': 'key' + (k === '*' || k === '<' ? ' wide' : ''), text: label, 'aria-label': label });
        if (k === '*' || k === '<') b.onclick = function () { press(k === '*' ? 'Enter' : 'Backspace'); };
        else {
          keyEls[k] = b;
          // a tap types the letter; holding the key greys it out (or brings it back)
          var timer = null, held = false;
          b.onpointerdown = function () { held = false; clearTimeout(timer); timer = setTimeout(function () { held = true; toggleNote(k); }, 500); };
          b.onpointerup = b.onpointerleave = b.onpointercancel = function () { clearTimeout(timer); };
          b.oncontextmenu = function (e) { e.preventDefault(); };
          b.onclick = function () { if (held) { held = false; return; } press(k); };
        }
        row.appendChild(b);
      });
      keysEl.appendChild(row);
    });
  }
  function markKeys() { Object.keys(keyEls).forEach(function (k) { keyEls[k].classList.toggle('off', prog.notes.indexOf(k) >= 0); }); }
  function toggleNote(ch) {
    if (prog.done) return;
    prog.notes = prog.notes.indexOf(ch) >= 0 ? prog.notes.replace(ch, '') : prog.notes + ch;
    save(); draw();
  }
  function clearNotes() { if (prog.done || !prog.notes) return; prog.notes = ''; save(); draw(); }

  // ---------- input ----------
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !tapeEl || document.querySelector('.w5-panel.open')) return;
    if (e.key === 'Enter' || e.key === 'Backspace' || /^[a-zA-Z]$/.test(e.key)) {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON' && e.key === 'Enter') return;
      press(e.key);
    }
  }
  function press(k) {
    if (prog.done) return;
    note = '';
    if (k === 'Enter') return submit();
    if (k === 'Backspace') typed = typed.slice(0, -1);
    else if (/^[a-zA-Z]$/.test(k) && typed.length < 5) typed += k.toLowerCase();
    draw();
  }
  function submit() {
    if (typed.length < 5) { note = 'five letters, then enter'; return draw(); }
    if (!allowed.has(typed)) { note = 'not in the word list'; return draw(); }
    if (prog.guesses.indexOf(typed) >= 0) { note = 'you have already guessed that'; return draw(); }
    if (!prog.startedDate) prog.startedDate = W5Clock.today(); // a streak day must be STARTED on its own day
    prog.playedDate = W5Clock.today(); // the word check is off while this is under way
    prog.guesses.push(typed);
    var w = typed; typed = '';
    if (w === hidden) return finish(false);
    save(); draw();
  }
  function giveUp() {
    if (prog.done || !window.confirm('Give up? The puzzle scores 0, and your streak is not broken.')) return;
    if (!prog.startedDate) prog.startedDate = W5Clock.today();
    prog.playedDate = W5Clock.today(); prog.gaveUp = true; typed = '';
    finish(true);
  }
  function finish(gaveUp) {
    prog.done = true; note = '';
    prog.score = gaveUp ? 0 : W5Mind.score(prog.guesses.length);
    stats = W5Stats.withProgress(stats, date, prog);
    stats = W5Stats.recordResult(stats, { puzzleDate: date, startedDate: prog.abandoned ? 'abandoned' : prog.startedDate, won: !gaveUp, score: prog.score });
    W5Stats.save(GAME, stats);
    draw(); showResult();
  }

  // ---------- result and sharing ----------
  var SQ = { get g() { return W5Shell.right(); }, o: '\ud83d\udfe7', x: '\u2b1b' };
  function plural(n, w) { return n + ' ' + (n === 1 ? w : w === 'guess' ? 'guesses' : w + 's'); }
  function shareText() {
    var rows = prog.guesses.map(function (w) {
      var c = W5Mind.counts(w, hidden), s = '', i;
      for (i = 0; i < c.g; i++) s += SQ.g;
      for (i = 0; i < c.o; i++) s += SQ.o;
      for (i = c.g + c.o; i < 5; i++) s += SQ.x;
      return s;
    });
    var head = GAME + ' #' + puzzle.n + '  ' + (prog.gaveUp ? 'gave up' : plural(prog.guesses.length, 'guess') + ' (par ' + W5Mind.PAR + ')  ' + plural(prog.score, 'point'));
    return [head].concat(rows).concat('https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date).join('\n');
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today()), n = prog.guesses.length;
    b.textContent = '';
    var hp = el('p'); hp.appendChild(document.createTextNode(prog.gaveUp ? 'you gave up. the word was ' : 'the word was ')); hp.appendChild(el('strong', { text: hidden })); hp.appendChild(document.createTextNode('.'));
    b.appendChild(hp);
    if (!prog.gaveUp) b.appendChild(el('p', { text: plural(n, 'guess') + ' \u00b7 par ' + W5Mind.PAR + (n < W5Mind.PAR ? ' \u00b7 you beat par' : '') }));
    var why = prog.abandoned ? 'you left this puzzle part-way, so it cannot contribute to your streak.'
      : prog.startedDate !== date ? 'archive games cannot contribute to a streak.' : '';
    b.appendChild(el('p', { text: why ? 'score ' + prog.score + ' \u00b7 ' + why : 'score ' + prog.score + ' \u00b7 streak ' + now.streak + ' \u00b7 accumulator ' + now.accumulator }));
    var btn = el('button', { type: 'button', 'class': 'w5-btn w5-block', text: 'copy to share' });
    btn.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(shareText()) : Promise.reject()).then(function () { btn.textContent = 'copied'; }, function () { window.prompt('copy this result:', shareText()); });
    };
    b.appendChild(btn); W5Archive.offerNext(b, { start: meta.start, today: W5Clock.today(), current: date, progress: stats.progress, block: true, onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); } });
    b.appendChild(el('pre', { text: shareText() }));
    resultPanel.open();
  }
  function shareFromMenu() {
    if (prog && prog.done) return showResult();
    if (msgEl) { note = 'finish first to share'; draw(); }
  }

  // ---------- leaving, archive, help ----------
  function running() { return prog && prog.startedDate && !prog.done; }
  // Has today's puzzle been finished? Then there is no "new puzzle" to announce while an earlier one is open.
  function todayDone() { var t = (W5Stats.load(GAME).progress || {})[W5Clock.today()]; return !!(t && t.done); }
  function leave(url, targetDate) {
    if (targetDate === date) { if (archivePanelClose) archivePanelClose(); return; }
    if (running()) {
      if (!window.confirm('Leave this puzzle? It is saved' + (W5Clock.today() === date ? ', but it will no longer count towards your streak.' : '.'))) return;
      prog.abandoned = true; save();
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
        return { text: p.done ? (p.gaveUp ? 'gave up' : p.score + ' pts') : 'in progress', done: p.done };
      },
      onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); }
    });
  }
  function helpBody(body) {
    W5Shell.helpDoc(body, {
      objective: 'Find the hidden five-letter word in as few tries as possible.',
      gameplay: [
        'Type any real word and press enter. Beside each guess, small markers tell you how many of its letters are right.',
        'A green marker means a letter is right and in the right place. An orange marker means a letter is in the hidden word but in a different place. An empty ring is a letter that is not in it. The markers never say which letters they mean: that is for you to work out.',
        'Each letter of the hidden word is counted once. If the hidden word is "beefy", then "early" gives one green (y) and one orange (e), and "elven" gives two orange, because beefy has two "e"s.',
        'The hidden word is an everyday word, but any word in the full list is accepted as a guess, uncommon ones too. A guess does not have to agree with the earlier markers, though thinking along those lines will help. You cannot repeat a guess. There is no limit on guesses.',
        'Your notes: hold a keyboard letter, or tap a letter in an earlier guess, to grey it out as a reminder. The game never marks letters for you. "clear notes" brings them all back.'],
      scoring: [
        'Par is ' + W5Mind.PAR + ' guesses and scores ' + W5Mind.BASE + ' points. Each guess under par adds a point and each guess over takes one off, down to 0. Giving up scores 0 and does not break your streak.',
        'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day; archive puzzles never count.']
    });
  }
})();
