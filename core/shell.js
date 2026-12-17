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

  function init(opts) {
    opts = opts || {};
    var game = opts.game || null;

    // Header + hamburger menu
    var burger = el('button', { 'class': 'w5-burger', type: 'button', 'aria-label': 'menu', 'aria-expanded': 'false', text: '\u2630' });
    var menu = el('nav', { 'class': 'w5-menu', 'aria-label': 'menu' });
    var header = el('header', { 'class': 'w5-header' }, [burger, el('h1', { text: opts.title || 'word5' }), el('img', { src: ROOT + 'icons/icon-64.png', alt: 'word5', width: '36', height: '36' }), menu]);
    header.style.position = 'sticky';
    document.body.insertBefore(header, document.body.firstChild);

    function item(label, fn) { var b = el('button', { type: 'button', text: label }); b.onclick = function () { setMenu(false); fn(); }; menu.appendChild(b); }
    function setMenu(open) { menu.classList.toggle('open', open); burger.setAttribute('aria-expanded', open); }
    burger.onclick = function () { setMenu(!menu.classList.contains('open')); };
    document.addEventListener('click', function (e) { if (!header.contains(e.target)) setMenu(false); });

    // The menu links back to the entry point, never directly to other games.
    menu.appendChild(el('a', { href: ROOT, text: 'all games' }));

    if (game) {
      var archive = panel('archive'), help = panel('help'), scores = panel('high scores');
      item('archive', function () {
        archive.body.textContent = '';
        if (opts.onArchive) opts.onArchive(archive.body, function () { archive.close(); });
        else archive.body.textContent = 'Earlier puzzles will appear here once this game launches.';
        archive.open();
      });
      if (opts.onShare) item('share result', opts.onShare); // the play screen itself has no share button
      item('help', function () {
        help.body.textContent = '';
        if (opts.onHelp) opts.onHelp(help.body); else help.body.textContent = opts.help || 'Help for this game is coming soon.';
        help.open();
      });
      item('high scores', function () {
        var s = W5Stats.load(game), cur = W5Stats.currentStreak(s, W5Clock.today());
        var rows = [['played', W5Stats.totals(s).played], ['won', W5Stats.totals(s).wins], ['current streak', cur.streak], ['best streak', s.bestStreak],
                    ['current accumulator', cur.accumulator], ['best accumulator', s.bestAccumulator]];
        var t = el('table'); rows.forEach(function (r) { t.appendChild(el('tr', {}, [el('td', { text: r[0] }), el('td', { text: String(r[1]) })])); });
        scores.body.textContent = ''; scores.body.appendChild(t); scores.open();
      });
    }

    // Word check: settles "is that a word?" for every game with the one shared dictionary.
    var check = panel('word check');
    item('word check', function () {
      var input = el('input', { type: 'text', maxlength: '5', 'aria-label': 'five-letter word', autocomplete: 'off', autocapitalize: 'none' });
      var out = el('p', { 'aria-live': 'polite' });
      input.oninput = function () {
        var w = input.value.trim().toLowerCase();
        if (w.length !== 5) { out.textContent = ''; return; }
        loadAllowed().then(function (set) { out.textContent = w + (set.has(w) ? ' is in the word5 dictionary' : ' is not in the word5 dictionary'); });
      };
      check.body.textContent = ''; check.body.appendChild(el('p', { text: 'type a five-letter word to see whether word5 accepts it.' }));
      check.body.appendChild(input); check.body.appendChild(out); check.open(); input.focus();
    });

    var about = panel('about');
    item('about', function () {
      about.body.innerHTML = '';
      about.body.appendChild(el('p', { text: 'word5 is a suite of daily five-letter word games by slioch//software. New puzzles arrive at 00:00 UTC.' }));
      about.body.appendChild(el('p', {}, [el('a', { href: ROOT + 'dict/NOTICE.txt', text: 'word list notices (ENABLE and SCOWL)' })]));
      about.open();
    });

    // Offline support + install
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register(ROOT + 'sw.js', { scope: ROOT }).catch(function () {});
    }
    W5Clock.sync(ROOT + 'games.json'); // correct the device clock from the server's Date header
  }

  window.W5Shell = { init: init, root: ROOT, loadAllowed: loadAllowed, panel: panel, el: el };
})();
