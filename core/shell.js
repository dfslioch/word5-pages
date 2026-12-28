// word5 shell: header with hamburger menu, shared panels, service worker registration.
// Usage in a page:  <script src="core/shell.js"></script>  then  W5Shell.init({ game, title, help })
(function () {
  'use strict';
  var ROOT = new URL('../', document.currentScript.src).href; // site root, wherever the page sits
    var panelCount = 0;

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }

  // Small symbols for buttons, drawn rather than typed: some browsers (the Tesla's) lack the characters.
  var ICONS = {
    rotate: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M18.5 2.5v5h-5"/>',
    erase: '<path d="M8.5 5H21v14H8.5L2.5 12z"/><path d="M11.5 9l6 6M17.5 9l-6 6"/>',
    more: '<path d="M8 5l10 7-10 7z" fill="currentColor"/>'
  };
  function icon(name) {
    var s = el('span', { 'class': 'w5-sym', 'aria-hidden': 'true' });
    s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" focusable="false">' + ICONS[name] + '</svg>';
    return s;
  }

  // A modal panel; returns { open(), body } so callers can fill the body each time.
  function panel(title) {
    var body = el('div'), close = el('button', { 'class': 'w5-close', type: 'button', text: 'close' });
    var box = el('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [close, el('h2', { text: title }), body]);
    var wrap = el('div', { 'class': 'w5-panel', id: 'w5-panel-' + (++panelCount) }, [box]);
    function hide() { wrap.classList.remove('open'); }
    close.onclick = hide;
    wrap.onclick = function (e) { if (e.target === wrap) hide(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    document.body.appendChild(wrap);
    return { body: body, close: hide, open: function () { wrap.classList.add('open'); close.focus(); } };
  }

  // Valid-word Sets, one per list version ('v1', ...), loaded on first use.
  // A puzzle is always checked against the list version it was built with.
  var allowed = {};
  function loadAllowed(ver) {
    ver = ver || 'v1';
    if (!allowed[ver]) allowed[ver] = fetch(ROOT + 'dict/allowed-' + ver + '.txt').then(function (r) { return r.text(); })
      .then(function (t) { return new Set(t.split('\n').filter(Boolean)); });
    return allowed[ver];
  }

  // ---------- backup and restore ----------
  function backupBody(body) {
    body.textContent = '';
    if (!Object.keys(W5Backup.collect(localStorage)).length) { body.appendChild(el('p', { text: 'there is no history to back up yet.' })); return; }
    body.appendChild(el('p', { text: 'save your history for all games to a file. keep it somewhere safe, or move it to another device and restore it there.' }));
    var out = el('p', { 'aria-live': 'polite' }), save = el('button', { type: 'button', 'class': 'w5-btn', text: 'save backup file' });
    save.onclick = function () {
      var name = 'word5-backup-' + W5Clock.today() + '.json';
      var url = URL.createObjectURL(new Blob([W5Backup.create(localStorage, W5Clock.now())], { type: 'application/json' }));
      var a = el('a', { href: url, download: name });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      out.textContent = 'saved as ' + name + ' (look in your downloads).';
    };
    body.appendChild(save); body.appendChild(out);
  }

  function restoreBody(body) {
    body.textContent = '';
    body.appendChild(el('p', { text: 'choose a word5 backup file. you will see what it holds before anything changes.' }));
    var pick = el('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'backup file' }), out = el('div', { 'aria-live': 'polite' });
    pick.style.width = '100%';
    pick.onchange = function () {
      var file = pick.files[0]; out.textContent = '';
      if (!file) return;
      var fail = function (t) { out.textContent = ''; out.appendChild(el('p', { text: t })); };
      var reader = new FileReader();
      reader.onerror = function () { fail('could not read that file.'); };
      reader.onload = function () {
        var backup;
        try { backup = W5Backup.read(reader.result); } catch (e) { return fail(e.message); }
        var here = W5Backup.collect(localStorage), t = el('table');
        t.appendChild(el('tr', {}, [el('td', { text: 'game' }), el('td', { text: 'puzzles here' }), el('td', { text: 'in backup' })]));
        Object.keys(backup.games).forEach(function (g) {
          t.appendChild(el('tr', {}, [el('td', { text: g }), el('td', { text: String(W5Backup.puzzles(here[g])) }), el('td', { text: String(W5Backup.puzzles(backup.games[g])) })]));
        });
        out.appendChild(el('p', { text: 'backup made ' + backup.made.slice(0, 10) + '.' })); out.appendChild(t);
        out.appendChild(el('p', { text: 'merge keeps the history on this device and adds the backup to it. where both have the same puzzle, the one that counted for the streak is kept, then the better score. replace throws away this device\u2019s history for the games listed and uses the backup instead.' }));
        var mg = el('button', { type: 'button', 'class': 'w5-btn w5-block', text: 'merge with backup' }), go = el('button', { type: 'button', 'class': 'w5-btn w5-block w5-quiet', text: 'replace with backup' });
        mg.onclick = function () {
          try { W5Backup.merge(localStorage, backup); } catch (e) { return fail(e.message); }
          fail('history merged.');
        };
        go.onclick = function () {
          try { W5Backup.restore(localStorage, backup); } catch (e) { return fail(e.message); }
          fail('history restored.');
        };
        out.appendChild(mg); out.appendChild(go);
      };
      reader.readAsText(file);
    };
    body.appendChild(pick); body.appendChild(out);
  }

  // Stamped by scripts/publish-pages.js; baked in so it names the code that is actually running.
  var VERSION = '2026-12-28 · 3c207425b6';

  function loadCheckLists(ver) {
    ver = ver || 'v1';
    function scrambled(name) {
      return fetch(ROOT + 'dict/' + name + '-' + ver + '.r13.txt').then(function (r) { if (!r.ok) throw new Error(name); return r.text(); })
        .then(function (t) { return new Set(t.split('\n').filter(Boolean).map(W5Marks.rot13)); });
    }
    return Promise.all([loadAllowed(ver), scrambled('answers'), scrambled('excluded')])
      .then(function (l) { return { allowed: l[0], answers: l[1], excluded: l[2] }; });
  }

  // ---------- app updates ----------
  // When a new version has downloaded, show a bar under the header; the player chooses when to switch.
  function watchForUpdates(header) {
    var sw = navigator.serviceWorker, bar = null, asked = false;
    function offer(worker) {
      if (bar) bar.remove();
      var go = el('button', { type: 'button', text: 'update' });
      go.onclick = function () { asked = true; go.disabled = true; worker.postMessage({ type: 'skipWaiting' }); };
      bar = el('div', { 'class': 'w5-update', role: 'status' }, [el('span', { text: 'a new version of word5 is ready.' }), go]);
      header.parentNode.insertBefore(bar, header.nextSibling);
    }
    // reload only when the player asked (the very first install also changes the controller)
    sw.addEventListener('controllerchange', function () { if (asked) { asked = false; location.reload(); } else if (bar) location.reload(); });
    sw.register(ROOT + 'sw.js', { scope: ROOT }).then(function (reg) {
      // the monthly top-up adds puzzle months without a new deploy: ask the worker to store any it lacks
      sw.ready.then(function (r) { if (r.active) r.active.postMessage({ type: 'precache' }); });
      // "installed" with an existing controller means an update, not a first install
      function track(w) {
        if (!w) return;
        w.addEventListener('statechange', function () { if (w.state === 'installed' && sw.controller) offer(w); });
      }
      if (reg.waiting && sw.controller) offer(reg.waiting);
      track(reg.installing);
      reg.addEventListener('updatefound', function () { track(reg.installing); });
      function check() { reg.update().catch(function () {}); }
      setInterval(check, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    }).catch(function () {});
  }

  // ---------- settings (one screen from every menu; a global section, and a section per game that asks for one) ----------
  var SETTINGS_KEY = 'word5.settings';
  function readSettings() { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch (e) { return {}; } }
  function setting(name) { return readSettings()[name]; }
  function applySettings() { document.documentElement.classList.toggle('w5-contrast', !!setting('contrast')); }
  function setSetting(name, value) {
    var s = readSettings(); s[name] = value;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) {}
    applySettings();
  }
  applySettings();
  // The "right place" square used in share text: blue when the high-contrast colours are on (blue and orange stay
  // apart for every kind of colour vision), green otherwise.
  function right() { return setting('contrast') ? '\ud83d\udfe6' : '\ud83d\udfe9'; }
  function checkbox(label, note, name) {
    var box = el('input', { type: 'checkbox', id: 'w5-set-' + name }); box.checked = !!setting(name);
    box.onchange = function () { setSetting(name, box.checked); };
    return el('div', { 'class': 'w5-setting' }, [el('label', { 'for': 'w5-set-' + name }, [box, document.createTextNode(' ' + label)]), el('p', { 'class': 'w5-note', text: note })]);
  }

  // ---------- first-run card: the goal and the one or two things to do, short enough to read in about five seconds ----------
  // Shown once per game, before the first play. Keep each card to a goal plus two or three short lines;
  // the full rules stay in help. (Edit the wording here: one place for all twelve games.)
  var INTRO = {
    clue5: { goal: 'find the hidden word in as few guesses as you can (six at most).',
      how: ['type a five-letter word and press enter.', 'green: right letter, right place. orange: right letter, wrong place.'] },
    hash5: { goal: 'solve the grid in as few swaps as you can.',
      how: ['the grid is two words across and two down, with their letters scrambled.', 'swap two tiles by dragging one onto the other, or tap one then the other.', 'green tiles are right and lock in place. orange letters belong in the word, but not there.'] },
    mesh5: { goal: 'solve the grid in as few swaps as you can.',
      how: ['the grid is three words across and three down, with their letters scrambled.', 'swap two tiles by dragging one onto the other, or tap one then the other.', 'green tiles are right and lock in place. orange letters belong in the word, but not there.'] },
    grid5: { goal: 'find as many words as you can.',
      how: ['swipe through touching tiles, diagonals too, to spell five-letter words. a tile can be used once in a word, but in many words.', 'par, shown at the top, is the number of everyday words on the board. reaching it scores 10 points; 5 points is a win.', 'you have three hours from your first word.'] },
    plan5: { goal: 'find as many words as you can, after planning your swaps.',
      how: ['first swap two letters (one swap on odd puzzles, two on even) to make a better board. you won\u2019t see the words, so plan ahead.', 'then swipe through touching tiles, diagonals too, to spell five-letter words. a tile can be reused, but not twice in a row.', 'par comes from the board as dealt. swaps that add everyday words earn bonus points, shown at the end.'] },
    line5: { goal: 'find ten words as quickly as you can.',
      how: ['each grid hides exactly one five-letter word in a straight line: across, down or diagonal, forwards or backwards.', 'swipe along it from one end. after three tiles, the rest fills in.', 'the letters refill and the next word is hiding. your clock starts at your first find. a hint costs 30 seconds.'] },
    drop5: { goal: 'find as many words as you can before none are left.',
      how: ['swipe through five touching tiles, diagonals too, to spell a word.', 'the letters vanish, tiles above drop down and new letters fall in. you choose the order.', 'every five words is a point; 15 points is a win. you have three hours.'] },
    pile5: { goal: 'clear the pile by spelling its six words as quickly as you can.',
      how: ['tap tiles one at a time to spell a word. you can only pick a tile with nothing on top of it.', 'only one word is possible at each stage. the six words go in order.', 'your clock starts when you finish word 1. undo returns the last tile; a hint costs 30 seconds.'] },
    cram5: { goal: 'fit every word into the crossword shape as quickly as you can.',
      how: ['read the words, then press start: the board appears.', 'drag a word to a space, or tap it then the space. it turns to fit. at a crossing, rest on it, then swipe.', 'a word that clashes is refused. each word earns a point, with bonus points for beating par (15 seconds a word).'] },
    hive5: { goal: 'find as many words as you can using the seven letters.',
      how: ['every word has five letters and uses the centre letter. letters can repeat.', 'tap the letters, or swipe through them. a small circle in a tile uses that letter twice.', 'par is the number of everyday words. every tenth of it is a point; 5 points is a win. you have three hours.'] },
    mind5: { goal: 'find the hidden word in as few guesses as you can.',
      how: ['guess any five-letter word. circles show how many letters are right: a tick is right place, a ~ is right letter in the wrong place.', 'they never say which letters, so work it out. there is no limit on guesses; 10 is par.', 'hold a key to grey it out as a reminder for yourself.'] },
    step5: { goal: 'get from the start word to the target in as few steps as you can.',
      how: ['change one letter at a time. every step must be a real word.', 'once per puzzle, the leap button lets one step change two letters.', 'a cue shows whether your word is a legal step before you press enter.'] }
  };
  // seen already, or has history here (a restored backup, or play on another visit): do not show it
  function introSeen(game) {
    try {
      if (localStorage.getItem('word5.seen.' + game)) return true;
      var s = JSON.parse(localStorage.getItem('word5.stats.' + game));
      return !!(s && s.progress && Object.keys(s.progress).length);
    } catch (e) { return true; }
  }
  function showIntro(game, t, onRules) {
    try { localStorage.setItem('word5.seen.' + game, '1'); } catch (e) {}
    var p = panel(game), play = el('button', { type: 'button', 'class': 'w5-btn', text: 'play' }), rules = el('button', { type: 'button', 'class': 'w5-link', text: 'full rules' });
    play.onclick = p.close;
    rules.onclick = function () { p.close(); onRules(); };
    p.body.appendChild(el('p', { 'class': 'w5-goal' }, [el('strong', { text: 'goal: ' }), document.createTextNode(t.goal)]));
    p.body.appendChild(el('ul', {}, t.how.map(function (s) { return el('li', { text: s }); })));
    p.body.appendChild(el('p', { 'class': 'w5-actions' }, [play, document.createTextNode(' '), rules]));
    p.open(); play.focus();
  }

  // Help layout shared by every game: Objective, Gameplay, Scoring. An item is a string (one paragraph),
  // or { stage, text } for a paragraph that opens with a bold lead-in (plan5's stages).
  function helpDoc(body, d) {
    [['Objective', [d.objective]], ['Gameplay', d.gameplay], ['Scoring', d.scoring]].forEach(function (sec) {
      body.appendChild(el('h3', { 'class': 'w5-sec', text: sec[0] }));
      sec[1].forEach(function (t) {
        body.appendChild(typeof t === 'string' ? el('p', { text: t }) : el('p', {}, [el('strong', { text: t.stage + ' ' }), document.createTextNode(t.text)]));
      });
    });
  }

  function init(opts) {
    opts = opts || {};
    var game = opts.game || null;
    // when each game was last opened, for the entry page's order (not part of a backup)
    if (game) try { localStorage.setItem('word5.recent.' + game, String(Date.now())); } catch (e) {}

    // Header + hamburger menu
    var burger = el('button', { 'class': 'w5-burger', type: 'button', 'aria-label': 'menu', 'aria-expanded': 'false' });
    // drawn, not the font character, which some browsers cannot show
    burger.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" fill="none"/></svg>';
    var menu = el('nav', { 'class': 'w5-menu', 'aria-label': 'menu' });
    var header = el('header', { 'class': 'w5-header' }, [burger, el('h1', { text: opts.title || 'word5' }), el('img', { src: ROOT + 'icons/icon-64.png', alt: 'word5', width: '36', height: '36' }), menu]);
    // The entry page shows the company logo in a white lozenge (as on sliochsoftware.ca) instead of a title.
    if (opts.logo) {
      header.querySelector('h1').remove(); header.querySelector('img').remove();
      header.insertBefore(el('a', { 'class': 'w5-lozenge', href: 'https://www.sliochsoftware.ca/' }, [el('img', { src: ROOT + opts.logo, alt: 'slioch//software' })]), menu);
    }
    header.style.position = 'sticky';
    document.body.insertBefore(header, document.body.firstChild);

    function item(label, fn) { var b = el('button', { type: 'button', text: label }); b.onclick = function () { setMenu(false); fn(); }; menu.appendChild(b); }
    function setMenu(open) { menu.classList.toggle('open', open); burger.setAttribute('aria-expanded', open); }
    burger.onclick = function () { setMenu(!menu.classList.contains('open')); };
    document.addEventListener('click', function (e) { if (!header.contains(e.target)) setMenu(false); });

    // Menu order (David, 2026-12-28): all games, archive, the game's own entries, share result, high scores,
    // settings, help, share (QR, entry page), about. About is always last.
    // The menu links back to the entry point, never directly to other games.
    menu.appendChild(el('a', { href: ROOT, text: 'all games' }));

    var openHelp = null; // set for game pages; its menu entry comes after settings
    if (game) {
      var archive = panel('archive'), help = panel('help'), scores = panel('high scores');
      item('archive', function () {
        archive.body.textContent = '';
        if (opts.onArchive) opts.onArchive(archive.body, function () { archive.close(); });
        else archive.body.textContent = 'Earlier puzzles will appear here once this game launches.';
        archive.open();
      });
      (opts.menu || []).forEach(function (m) { item(m.label, m.fn); menu.lastChild.setAttribute('data-menu', m.id); }); // a game's own menu entries
      if (opts.onShare) item('share result', opts.onShare); // the play screen itself has no share button
      openHelp = function () {
        help.body.textContent = '';
        if (opts.onHelp) opts.onHelp(help.body); else help.body.textContent = opts.help || 'Help for this game is coming soon.';
        help.open();
      };
      if (INTRO[game] && !introSeen(game)) showIntro(game, INTRO[game], openHelp);
      item('high scores', function () {
        var s = W5Stats.load(game), cur = W5Stats.currentStreak(s, W5Clock.today());
        var rows = [['played', W5Stats.totals(s).played], ['won', W5Stats.totals(s).wins], ['current streak', cur.streak], ['best streak', s.bestStreak],
                    ['current accumulator', cur.accumulator], ['best accumulator', s.bestAccumulator]];
        var t = el('table'); rows.forEach(function (r) { t.appendChild(el('tr', {}, [el('td', { text: r[0] }), el('td', { text: String(r[1]) })])); });
        scores.body.textContent = ''; scores.body.appendChild(t); scores.open();
      });
    }

    // Entry page only: one backup file covers every game.
    if (!game && window.W5Backup) {
      var keep = panel('backup'), bring = panel('restore');
      item('backup', function () { backupBody(keep.body); keep.open(); });
      item('restore', function () { restoreBody(bring.body); bring.open(); });
    }

    // Word check: settles "is that a word?" for every game with the one shared dictionary.
    // Entry page only, not in the game menus.
    if (!game) {
      // It is off while a challenge is under way, because it says which words can be answers.
      var check = panel('word check');
      function busy() {
        var games = W5Backup.collect(localStorage), today = W5Clock.today();
        return Object.keys(games).some(function (g) {
          var p = games[g].progress || {};
          return Object.keys(p).some(function (d) { return W5WordCheck.underWay(p[d], d, today); });
        });
      }
      item('word check', function () {
        var off = 'word check is off while a challenge is under way. finish it first.';
        check.body.textContent = '';
        if (busy()) { check.body.appendChild(el('p', { text: off })); check.open(); return; }
        var input = el('input', { type: 'text', maxlength: '12', 'aria-label': 'five-letter word or pattern', autocomplete: 'off', autocapitalize: 'none' });
        var out = el('p', { 'aria-live': 'polite' });
        input.oninput = function () {
          var w = input.value.trim().toLowerCase(), re = W5WordCheck.pattern(w);
          out.textContent = '';
          if (re === false) { out.textContent = 'a pattern uses letters, ? for one letter and * for any letters, and fits in five letters.'; return; }
          if (re) {
            if (busy()) { out.textContent = off; return; }
            loadCheckLists().then(function (sets) {
              if (input.value.trim().toLowerCase() !== w) return;
              var m = W5WordCheck.matches(re, sets), total = m.answers.length + m.guesses.length, CAP = 400;
              out.textContent = '';
              if (!total) { out.textContent = 'no words match ' + w + '.'; return; }
              out.appendChild(el('strong', { text: total + (total === 1 ? ' word matches ' : ' words match ') + w }));
              var room = CAP;
              [['common', m.answers], ['uncommon', m.guesses]].forEach(function (g) {
                if (!g[1].length || room <= 0) return;
                var shown = g[1].slice(0, room); room -= shown.length;
                out.appendChild(el('p', { text: g[0] + ' (' + g[1].length + '): ' + shown.join(' ') + (shown.length < g[1].length ? ' \u2026' : '') }));
              });
            }, function () { out.textContent = 'could not load the dictionary. check your connection.'; });
            return;
          }
          if (w.length !== 5) return;
          if (busy()) { out.textContent = off; return; } // one may have been started in another tab
          loadCheckLists().then(function (sets) {
            if (input.value.trim().toLowerCase() === w) out.textContent = w + ' ' + W5WordCheck.TEXT[W5WordCheck.verdict(w, sets)];
          }, function () { out.textContent = 'could not load the dictionary. check your connection.'; });
        };
        check.body.appendChild(el('p', { text: 'type a five-letter word to see what word5 makes of it. or a pattern: ? is any one letter, * is any letters (c?a*e, *ing, s??ky).' }));
        check.body.appendChild(input); check.body.appendChild(out); check.open(); input.focus();
      });
    }

    var prefs = panel('settings');
    item('settings', function () {
      var b = prefs.body; b.textContent = '';
      b.appendChild(el('h3', { text: 'all games' }));
      b.appendChild(checkbox('high-contrast colours', 'marks use blue and orange, with a symbol on each, instead of green and orange, so they can be told apart with any colour vision.', 'contrast'));
      if (opts.onSettings) { b.appendChild(el('h3', { text: game })); opts.onSettings(b); }
      prefs.open();
    });
    if (openHelp) item('help', openHelp);

    // Entry page only: a code to scan, for showing word5 to someone else. The picture is ready made
    // (icons/share-qr.svg), so it works offline and asks nothing of any other site.
    if (!game) {
      var share = panel('share');
      item('share', function () {
        share.body.textContent = '';
        share.body.appendChild(el('img', { 'class': 'w5-qr', src: ROOT + 'icons/share-qr.svg', alt: 'QR code for word5.sliochsoftware.ca' }));
        share.body.appendChild(el('p', { 'class': 'w5-qr-address', text: 'word5.sliochsoftware.ca' }));
        share.open();
      });
    }

    var about = panel('about');
    item('about', function () {
      about.body.innerHTML = '';
      about.body.appendChild(el('p', { text: 'word5 is a suite of daily five-letter word games by slioch//software. New puzzles arrive at 00:00 UTC.' }));
      var dp = el('button', { type: 'button', 'class': 'w5-link', text: 'data policy' }); dp.onclick = function () { about.close(); policyOpen(); };
      about.body.appendChild(el('p', {}, [el('a', { href: ROOT + 'dict/NOTICE.txt', text: 'word list notices (ENABLE and SCOWL)' }), document.createTextNode(' \u00b7 '), dp]));
      about.body.appendChild(el('p', { text: 'version ' + (VERSION.charAt(0) === '_' ? 'development' : VERSION) }));
      about.open();
    });

    // What data moves to and from the app (David, 2026-12-28). Every request goes to word5’s own site.
    var policy = panel('data policy');
    function policyOpen() {
      var b = policy.body; b.innerHTML = '';
      b.appendChild(el('h3', { text: 'what word5 sends and receives' }));
      b.appendChild(el('ol', {}, [
        el('li', { text: 'daily puzzles: the app checks for and downloads each game\u2019s puzzle files, a month at a time (next month\u2019s a few days ahead), and the word lists used to check your guesses. They come from word5.sliochsoftware.ca and nothing about you or your play is sent with the request.' }),
        el('li', { text: 'app updates: the app checks the same site for a newer version and downloads it in the background. A new version only takes over when you tap \u201cupdate\u201d.' }),
        el('li', { text: 'clock check: one small request to the site reads the server\u2019s time, so puzzles change on the right UTC day even if your device clock is wrong.' }),
        el('li', { text: 'backup and restore: only when you choose it. \u201cbackup\u201d (entry page menu) saves a file of your game history on your own device and \u201crestore\u201d reads one back in. Nothing is uploaded.' })
      ]));
      b.appendChild(el('h3', { text: 'what stays on your device' }));
      b.appendChild(el('ul', {}, [
        el('li', { text: 'your progress, streaks, scores and settings are kept only in this browser (local storage). They are never sent to word5 or anyone else. Clearing the browser\u2019s site data erases them, so use a backup file to keep them or move them to another device.' }),
        el('li', { text: '\u201ccopy to share\u201d puts your result text on your clipboard when you tap it. Nothing is sent anywhere.' }),
        el('li', { text: 'word5 has no accounts, cookies, advertising or analytics, and loads nothing from other sites.' })
      ]));
      b.appendChild(el('h3', { text: 'the host' }));
      b.appendChild(el('p', { text: 'word5 is served by GitHub Pages. Like any web host, it may keep ordinary access logs (such as IP addresses) when files are requested. word5 does not see or use them.' }));
      policy.open();
    }

    // Offline support + install
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      watchForUpdates(header);
    }
    W5Clock.sync(ROOT + 'games.json'); // correct the device clock from the server's Date header
  }

  window.W5Shell = { init: init, helpDoc: helpDoc, setting: setting, right: right, root: ROOT, loadAllowed: loadAllowed, loadCheckLists: loadCheckLists, panel: panel, el: el, icon: icon };
})();
