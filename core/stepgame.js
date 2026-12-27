// Game screen for step5: a word ladder written as a tape. The start word is pinned at the top, the target at the
// bottom, and the words played build up between them; the word being typed goes straight into the empty line
// above the target. The puzzle ends only when the target itself is entered as a legal move.
(function () {
  'use strict';
  var GAME = 'step5';
  var ROOT = W5Shell.root, PZ = ROOT + 'puzzles/' + GAME + '/';
  var app = document.getElementById('app'), el = W5Shell.el;
  var meta, date, puzzle, allowed, everyday, stats, prog, start, target;
  var typed = '', armed = false, hintText = '';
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
      puzzle = month.days[date]; start = W5Marks.rot13(puzzle.a); target = W5Marks.rot13(puzzle.b);
      return W5Shell.loadCheckLists('v' + month.list.slice(1));
    }).then(function (lists) {
      allowed = lists.allowed; everyday = lists.answers;
      prog = W5Stats.getProgress(stats, date) || { startedDate: null, chain: [], leapAt: -1, hints: 0, undos: 0, done: false, score: 0 };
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

  // ---------- state ----------
  function current() { return prog.chain.length ? prog.chain[prog.chain.length - 1] : start; }
  function leapUsed() { return prog.leapAt >= 0; }
  function clean() { return !prog.undos; }

  // What the typed word would do, for the cue line and the live row: { cls, text, ok, leap }.
  function cue() {
    if (prog.done || typed.length < 5) return { cls: '', text: '', ok: false };
    if (!allowed.has(typed)) return { cls: 'bad', text: 'not in the word list', ok: false };
    var k = W5Step.kind(current(), typed);
    if (typed === current()) return { cls: 'bad', text: 'that is the word you are on', ok: false };
    if (k === 'step') return { cls: 'ok', text: typed === target ? 'the target: press enter' : 'a legal step: press enter', ok: true };
    if (k === 'leap') {
      if (leapUsed()) return { cls: 'bad', text: 'two letters changed, and your leap is used', ok: false };
      if (armed) return { cls: 'ok armed', text: 'this uses your leap: press enter', ok: true, leap: true };
      return { cls: 'need', text: 'two letters changed: press leap first', ok: false };
    }
    return { cls: 'bad', text: 'change one letter at a time', ok: false };
  }

  // ---------- rendering ----------
  function render() {
    app.textContent = ''; app.className = 'c5 st';
    if (todayMode && date < W5Clock.today()) banner();
    metaEl = el('div', { 'class': 'c5-meta' });
    tapeEl = el('div', { 'class': 'st-tape' });
    msgEl = el('div', { 'class': 'st-msg', 'aria-live': 'polite' });
    actionEl = el('div', { 'class': 'st-actions' });
    keysEl = el('div', { 'class': 'c5-keys' });
    [metaEl, tapeEl, msgEl, actionEl, keysEl].forEach(function (e) { app.appendChild(e); });
    drawKeys(); draw();
    var dq = new URLSearchParams(location.search).get('debug');
    try { if (dq === '1') localStorage.setItem('word5.debug', '1'); if (dq === '0') localStorage.removeItem('word5.debug'); } catch (e) {}
    if (debugOn()) debugBox();
    // five quick taps on the title switch the sizes box on or off (for the installed app, which has no address bar)
    var taps = 0, h1 = document.querySelector('.w5-header h1');
    if (h1) h1.onclick = function () { clearTimeout(h1.t); h1.t = setTimeout(function () { taps = 0; }, 1500); if (++taps >= 5) { taps = 0; try { if (debugOn()) localStorage.removeItem('word5.debug'); else localStorage.setItem('word5.debug', '1'); } catch (e) {} location.reload(); } };
    if (!window._st5keys) { window._st5keys = true; document.addEventListener('keydown', onKey); }
  }
  // ?debug=1 shows the sizes the browser reports, to work out why a phone's screen may be taller than what it shows.
  function debugOn() { try { return localStorage.getItem('word5.debug') === '1'; } catch (e) { return false; } }
  function debugBox() {
    var pre = el('pre', { 'class': 'st-debug' });
    document.body.appendChild(pre);
    function show() {
      var vv = window.visualViewport, b = document.body.getBoundingClientRect(), k = keysEl.getBoundingClientRect(), probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:100dvh;visibility:hidden'; document.body.appendChild(probe);
      var dvh = probe.getBoundingClientRect().height; probe.style.height = '100svh'; var svh = probe.getBoundingClientRect().height; probe.style.height = '100lvh'; var lvh = probe.getBoundingClientRect().height; var inset = document.createElement('div'); inset.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(inset); var cs = getComputedStyle(inset), ins = cs.paddingTop + '/' + cs.paddingRight + '/' + cs.paddingBottom + '/' + cs.paddingLeft; inset.remove(); probe.remove();
      pre.textContent = ['innerHeight ' + innerHeight, 'visualViewport ' + (vv ? Math.round(vv.height) + ' top ' + Math.round(vv.offsetTop) : 'none'), 'clientHeight ' + document.documentElement.clientHeight,
        'dvh ' + dvh + ' svh ' + svh + ' lvh ' + lvh, 'outer ' + outerHeight + ' screen ' + screen.height + ' avail ' + screen.availHeight, 'dpr ' + devicePixelRatio,
        'body ' + Math.round(b.top) + '..' + Math.round(b.bottom), 'keys bottom ' + Math.round(k.bottom), 'standalone ' + matchMedia('(display-mode: standalone)').matches, 'safe-area t/r/b/l ' + ins, 'doc scrollY ' + Math.round(scrollY) + ' scrollH ' + document.documentElement.scrollHeight].join('\n');
    }
    show(); addEventListener('resize', show); setInterval(show, 1000);
  }
  function banner() {
    var today = W5Clock.today(), b = el('div', { 'class': 'c5-banner', role: 'status' }, [document.createTextNode('A new puzzle is available. ')]);
    var go = el('button', { type: 'button', text: 'play it' }); go.onclick = function () { leave(ROOT + GAME + '/?d=' + today, today); };
    b.appendChild(go); app.insertBefore(b, app.firstChild);
  }

  function rowEl(word, prev, extra) {
    var m = W5Step.marks(word, prev, target), row = el('div', { 'class': 'st-row' + (extra ? ' ' + extra : '') });
    for (var i = 0; i < 5; i++) row.appendChild(el('div', { 'class': 'st-tile' + (m[i] === 'g' ? ' g' : m[i] === 'o' ? ' o' : ''), text: word[i] }));
    return row;
  }
  function liveEl(c) {
    var row = el('div', { 'class': 'st-row live ' + c.cls });
    for (var i = 0; i < 5; i++) row.appendChild(el('div', { 'class': 'st-tile' + (typed[i] ? ' f' : ''), text: typed[i] || '' }));
    return row;
  }
  function line(gutter, inner, right) {
    return el('div', { 'class': 'st-line' }, [el('span', { 'class': 'st-gt', text: gutter }), inner, el('span', { 'class': 'st-rt', text: right || '' })]);
  }

  function draw() {
    var links = prog.chain.length, c = cue();
    metaEl.textContent = '';
    metaEl.appendChild(el('span', { text: '#' + puzzle.n + ' \u00b7 par ' + puzzle.p + ' \u00b7 links ' + links + (prog.hints ? ' \u00b7 hints ' + prog.hints : '') }));
    var leapText = leapUsed() ? 'leap used' : armed ? 'leap armed' : 'leap ready';
    metaEl.appendChild(el('span', { 'class': 'st-leapstate' + (leapUsed() ? ' used' : armed ? ' armed' : ''), text: leapText }));

    tapeEl.textContent = '';
    var shown = prog.done ? prog.chain.slice(0, -1) : prog.chain; // the finishing word is the pinned target
    var rows = el('div', { 'class': 'st-rows' }), prev = start;
    if (prog.done && prog.gaveUp) shown = prog.chain;
    shown.forEach(function (w, i) { rows.appendChild(line(String(i + 1), rowEl(w, prev, prog.leapAt === i ? 'leaprow' : ''), prog.leapAt === i ? 'leap' : '')); prev = w; });
    if (!prog.done) rows.appendChild(line(String(links + 1), liveEl(c)));
    midEl = el('div', { 'class': 'st-mid' }, [rows]);
    var tRow = rowEl(target, null), reached = prog.done && !prog.gaveUp;
    if (reached) tRow.classList.add('reached');
    tapeEl.appendChild(el('div', { 'class': 'st-pin' }, [line('start', rowEl(start, null))]));
    tapeEl.appendChild(midEl);
    tapeEl.appendChild(el('div', { 'class': 'st-pin st-target' }, [line('target', tRow)]));
    midEl.scrollTop = midEl.scrollHeight;

    msgEl.textContent = prog.done ? '' : (c.text || hintText);
    msgEl.className = 'st-msg' + (c.cls === 'bad' || c.cls === 'need' ? ' warn' : '');
    drawActions();
  }
  function drawActions() {
    actionEl.textContent = '';
    if (prog.done) { button('result', showResult); return; }
    var undo = button('undo', undo_), hint = button('hint \u22121', hintNow), leap = button('leap', toggleLeap), give = button('give up', giveUp);
    undo.disabled = !prog.chain.length; leap.disabled = leapUsed();
    leap.className = 'w5-btn st-leap' + (armed ? ' armed' : ''); give.className = 'w5-btn st-quiet';
  }
  function button(label, fn) { var b = el('button', { type: 'button', 'class': 'w5-btn', text: label }); b.onclick = fn; actionEl.appendChild(b); return b; }

  var ROWS = ['qwertyuiop', 'asdfghjkl', '*zxcvbnm<'];
  function drawKeys() {
    keysEl.textContent = '';
    ROWS.forEach(function (r) {
      var row = el('div', { 'class': 'c5-keyrow' });
      r.split('').forEach(function (k) {
        var label = k === '*' ? 'enter' : k === '<' ? 'back' : k;
        var b = el('button', { type: 'button', 'class': 'key' + (k === '*' || k === '<' ? ' wide' : ''), text: label, 'aria-label': label });
        b.onclick = function () { press(k === '*' ? 'Enter' : k === '<' ? 'Backspace' : k); };
        row.appendChild(b);
      });
      keysEl.appendChild(row);
    });
  }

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
    hintText = '';
    if (k === 'Enter') return submit();
    if (k === 'Backspace') typed = typed.slice(0, -1);
    else if (/^[a-zA-Z]$/.test(k) && typed.length < 5) typed += k.toLowerCase();
    draw();
  }
  function submit() {
    if (typed.length < 5) { msgEl.textContent = 'five letters, then enter'; msgEl.className = 'st-msg warn'; return; }
    var c = cue();
    if (!c.ok) return; // refused, and nothing is counted: the cue line says why
    if (!prog.startedDate) prog.startedDate = W5Clock.today(); // a streak day must be STARTED on its own day
    prog.playedDate = W5Clock.today(); // the word check is off while this is under way
    prog.chain.push(typed);
    if (c.leap) { prog.leapAt = prog.chain.length - 1; armed = false; }
    var w = typed; typed = '';
    if (w === target) return finish(false);
    save(); draw();
  }

  function toggleLeap() { if (prog.done || leapUsed()) return; armed = !armed; hintText = ''; draw(); }

  // An undo is a misstep: it ends the perfect run (the clean bonus). Undoing the leap row gives the leap back.
  function undo_() {
    if (prog.done || !prog.chain.length) return;
    if (clean() && !window.confirm('Undo that word? You are on a perfect run. Undoing ends it and loses the +' + W5Step.CLEAN + ' clean bonus.')) return;
    prog.chain.pop(); prog.undos++; typed = ''; hintText = '';
    if (prog.leapAt >= prog.chain.length) { prog.leapAt = -1; armed = false; }
    save(); draw();
  }

  // The hint shows the next word on an everyday route from where the player stands. It costs a point.
  function hintNow() {
    if (prog.done) return;
    var words = Array.from(everyday), here = current();
    if (words.indexOf(here) < 0) words.push(here);
    if (words.indexOf(target) < 0) words.push(target);
    var g = W5Step.graph(words), r = W5Step.search(g, g.index[here], leapUsed()).route(g.index[target]);
    if (!r || r.length < 2) { hintText = 'no everyday route from here: try undo'; typed = ''; return draw(); }
    prog.hints++; save();
    hintText = 'try ' + r[1] + (W5Step.kind(here, r[1]) === 'leap' ? ' (uses your leap)' : '');
    typed = ''; draw();
  }

  function giveUp() {
    if (prog.done || !window.confirm('Give up? The puzzle scores 0, and your streak is not broken.')) return;
    if (!prog.startedDate) prog.startedDate = W5Clock.today();
    prog.playedDate = W5Clock.today(); prog.gaveUp = true; typed = '';
    finish(true);
  }

  function finish(gaveUp) {
    prog.done = true; armed = false; hintText = '';
    prog.score = gaveUp ? 0 : W5Step.score(prog.chain.length, puzzle.p, clean(), prog.hints);
    stats = W5Stats.withProgress(stats, date, prog);
    stats = W5Stats.recordResult(stats, { puzzleDate: date, startedDate: prog.abandoned ? 'abandoned' : prog.startedDate, won: !gaveUp, score: prog.score });
    W5Stats.save(GAME, stats);
    draw(); showResult();
  }

  // ---------- result and sharing ----------
  var SQ = { g: '\ud83d\udfe9', o: '\ud83d\udfe7', x: '\u2b1b' };
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function shareText() {
    var prev = start, rows = prog.chain.map(function (w, i) {
      var line = W5Step.marks(w, prev, target).split('').map(function (m) { return SQ[m]; }).join('') + (prog.leapAt === i ? ' leap' : '');
      prev = w; return line;
    });
    var head = GAME + ' #' + puzzle.n + '  ' + (prog.gaveUp ? 'gave up' : plural(prog.chain.length, 'link') + ' (par ' + puzzle.p + ')  ' + plural(prog.score, 'point') + (clean() ? '  perfect run' : ''));
    return [head].concat(rows).concat('https://word5.sliochsoftware.ca/' + GAME + '/?d=' + date).join('\n');
  }
  function bestRoute() {
    var words = Array.from(everyday);
    [start, target].forEach(function (w) { if (words.indexOf(w) < 0) words.push(w); });
    var g = W5Step.graph(words), r = W5Step.search(g, g.index[start], false).route(g.index[target]);
    return r ? r.join(' \u203a ') : '';
  }
  function showResult() {
    resultPanel = resultPanel || W5Shell.panel('result');
    var b = resultPanel.body, now = W5Stats.currentStreak(stats, W5Clock.today());
    b.textContent = '';
    b.appendChild(el('p', { text: prog.gaveUp ? 'you gave up. par was ' + puzzle.p + ' links.' : plural(prog.chain.length, 'link') + ' \u00b7 par ' + puzzle.p + (prog.chain.length < puzzle.p ? ' \u00b7 you beat par' : '') }));
    b.appendChild(el('p', { text: prog.chain.join(' \u203a ') + (prog.leapAt >= 0 ? ' (leap: ' + prog.chain[prog.leapAt] + ')' : '') }));
    b.appendChild(el('p', { text: (clean() && !prog.gaveUp ? 'a perfect run: no undo, +' + W5Step.CLEAN + '. ' : prog.undos ? 'undone ' + plural(prog.undos, 'time') + '. ' : '') + (prog.hints ? plural(prog.hints, 'hint') + ' (\u2212' + prog.hints + '). ' : '') }));
    var why = prog.abandoned ? 'you left this puzzle part-way, so it cannot contribute to your streak.'
      : prog.startedDate !== date ? 'archive game: archive games cannot contribute to a streak.' : '';
    b.appendChild(el('p', { text: why ? 'score ' + prog.score + ' \u00b7 ' + why : 'score ' + prog.score + ' \u00b7 streak ' + now.streak + ' \u00b7 accumulator ' + now.accumulator }));
    b.appendChild(el('p', { text: 'one everyday route of ' + puzzle.p + ' links: ' + bestRoute() }));
    var btn = el('button', { type: 'button', 'class': 'w5-btn', text: 'copy to share' });
    btn.onclick = function () {
      (navigator.clipboard ? navigator.clipboard.writeText(shareText()) : Promise.reject()).then(function () { btn.textContent = 'copied'; }, function () { window.prompt('copy this result:', shareText()); });
    };
    b.appendChild(btn); W5Archive.offerNext(b, { start: meta.start, today: W5Clock.today(), current: date, progress: stats.progress, onOpen: function (d) { leave(ROOT + GAME + '/?d=' + d, d); } });
    b.appendChild(el('pre', { text: shareText() }));
    resultPanel.open();
  }
  function shareFromMenu() {
    if (prog && prog.done) return showResult();
    if (msgEl) { msgEl.textContent = 'finish first to share'; msgEl.className = 'st-msg'; }
  }

  // ---------- leaving, archive, help ----------
  function running() { return prog && prog.startedDate && !prog.done; }
  function leave(url, targetDate) {
    if (targetDate === date) { if (archivePanelClose) archivePanelClose(); return; }
    if (running()) {
      if (!window.confirm('Leave this puzzle? It is saved, but it will no longer count towards your streak.')) return;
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
    ['Get from the start word at the top to the target word at the bottom by changing one letter at a time. Every word you make must be a real word. Type the next word into the empty line and press enter.',
     'Once per puzzle you may use the leap: press leap, then type a word that changes two letters at once. Undoing that word gives the leap back.',
     'Reaching the target is a win, in as few links as you can. Par is the shortest route through everyday words using the leap well. Uncommon words are accepted too, so a clever route can beat par.',
     'Score: ' + W5Step.BASE + ' points for par, one fewer for each link over it, and one more for each link under it. Finish without using undo for a perfect run, worth +' + W5Step.CLEAN + '. A hint shows the next everyday word and costs ' + W5Step.HINT + ' point. Wrong turns are allowed; only a word that is not a word, or not a legal step, is refused.',
     'A letter shows green when it is already in the target\u2019s place and orange when it changed on that link. Giving up scores 0 and does not break your streak.',
     'A new puzzle arrives at 00:00 UTC. Streaks count puzzles started on their own day; archive puzzles never count.']
      .forEach(function (t) { body.appendChild(el('p', { text: t })); });
  }
})();
