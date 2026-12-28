/* ============================================================================
 * NTH STAR — Shared Top Nav Module (window.NTHNav)
 * Version 1.1.1 — Logo + Membership button, 2026-12-28 (self-heal: SSR
 * React hydration (Next/TanStack) can wipe the inserted bar, so a
 * MutationObserver re-inserts it if removed; hub session check retries
 * instead of one 2.5s attempt, so a slow check no longer hides the
 * Membership button for the whole load. First shipped to Quadquest,
 * Reverse Chess, Fifedom, Tazue after BACKLINK-G runner failures;
 * rolled out to all 26 nav games 2026-12-28 — identical file
 * everywhere, never diverge). 1.1.0, 2026-12-27 (Earl back-link rule:
 * gold Membership button guest/free, logo only paid members; paid state via
 * hub GET /api/auth/session isMember, button hidden until confirmed
 * non-member so members never see a pitch flash). 1.0.5 logo-only, 2026-12-16 (Cleveland: "Just use
 * the nth star logo as backlink"). Home route is the sticker logo alone
 * (no arrow, no visible text, no pill background; 'All games' is the
 * aria-label/title), keeping the 1.0.4 smart destination
 * (?from=daily or ?mode=daily -> /daily, ?from=detail -> /games/<slug>,
 * nthstargames.com referrer -> that page, else homepage; never
 * history.back()). Embedded: host bar is hidden too, not just the nav,
 * so no brand/settings leftovers show inside the Daily iframe.
 * 1.0.3 (fix round, 2026-12-07): rowAction's keepOpen branch now stamps lastToggleAt around its renderMenu() call, mirroring rowToggle, so the outside-click closer's 600ms exemption covers keepOpen action rows too — in 1.0.2 the branch re-rendered the menu but the detached row's still-bubbling click closed it anyway (Kloyde's Pawn range row).
 * 1.0.2 (merge round, 2026-11-27): the Fullscreen menu row now reflects
 * state — it is labelled from fsIsActive() at render time ("Exit
 * fullscreen" while fullscreen/immersive is active, "Fullscreen"
 * otherwise), and the fullscreenchange listener re-renders the menu
 * while it is open so the label stays live. (In 1.0.1 the row's label
 * was hard-coded "Fullscreen" forever, which made a QA observation
 * unreadable — the toggle itself always worked off fsIsActive().)
 * 1.0.1 (fix round, QA 2026-11-27): toggle rows (Sound / Music / unique
 * toggles) and the Appearance segmented control no longer close the menu
 * when used. Root cause (two triggers, same closer): every toggle/theme
 * handler re-renders the menu, and renderMenu() rebuilds the menu DOM —
 * detaching the very row whose click is still bubbling, so by the time
 * that click reaches the document listener its target is no longer inside
 * the bar and the outside-click closer fires. In glue-driven games a
 * toggle's side effect is also a programmatic click on the game's real
 * control elsewhere in the document, which reads as an outside click too.
 * Toggle/theme interactions now stamp `lastToggleAt`, and the
 * outside-click closer ignores clicks within 600ms of one.
 *
 * WHAT THIS IS
 * One slim top nav for every NTH STAR game, delivered the same way as
 * nthstar-play.js / nthstar-back.js: a plain browser JS file, no bundler, no
 * deps, copied IDENTICALLY into each game repo (repo root for static games,
 * public/ for Vite games). The file must never diverge between repos — all
 * per-game differences live in the inline config the game sets BEFORE this
 * script loads:
 *
 *   <script>window.NTHNav = { slug: 'nitton', title: 'Nitton', ... };</script>
 *   <script src="/nthstar-nav.js"></script>
 *
 * THE BAR (Option A — same order in every game, ~56px, 44px min tap targets)
 *   [NTH STAR sticker logo -> https://nthstargames.com/] [game title]
 *   [optional status pill] ... [trophy: leaderboard] [menu]
 * The logo is the ONLY home route this module provides; games remove their
 * nthstar-back.js chip (and any other top-area home link) when this lands.
 *
 * THE MENU (right-aligned dropdown, two sections)
 *   Common section — identical rows/order everywhere, each wired to the
 *   game's EXISTING handlers via config callbacks: Sound, Music, Appearance
 *   (Light / Dark segmented control), How to Play, New Game, Fullscreen.
 *   A row is rendered only when the game actually has that control (config
 *   callback present) — the menu never invents a setting.
 *   Unique section — headed "<Game> only", holding that game's own special
 *   settings (config.unique), kept exactly as they are.
 *   NEVER in the menu: play-mode selection (Solo / Same Device / Online) or
 *   AI level — those live in the start gate / nthstar-play.js selector.
 *
 * CONFIG (window.NTHNav; slug + title required)
 *   slug, title   — catalogue slug + canonical game title (games.js name).
 *   mode          — 'host'  : bar is built inside cfg.hostSelector (a game's
 *                             existing top bar); cfg.hideSelectors children
 *                             of the host are hidden so the bar replaces them.
 *                   'flow'  : bar inserted in flow as <body>'s first child.
 *                   'fixed' : bar fixed to the viewport top; <html> gets the
 *                             class 'nthnav-on' so the game can shrink its
 *                             own app shell by 56px (glue CSS in index.html).
 *   hostSelector, hideSelectors — host mode only.
 *   status        — string, or function returning a string, for the middle
 *                   status pill (hidden below 640px; empty = no pill). Can be
 *                   updated later via window.NTHNavAPI.setStatus(text).
 *   sound, music  — { get(): boolean, toggle(): void } or null (row omitted).
 *   theme         — { supported: ['light','dark'], get(), set(t) } or null.
 *                   A segment the game does not support renders disabled —
 *                   the module never invents a theme a game does not have.
 *   events        — true for React games whose state the module cannot reach
 *                   directly: sound/theme then run over window events —
 *                   the module dispatches 'nthstar-nav:theme' {theme} and
 *                   'nthstar-nav:action' {action} ('sound-toggle',
 *                   'new-game', 'how-to-play'), and listens for the game's
 *                   'nthstar-nav:state' {sound, theme} events to stay in
 *                   sync. Theme choice persists in the shared storage key
 *                   'nthstar_<slug>_nav_v1' in this mode.
 *   howToPlay     — function, or null (row omitted).
 *   newGame       — function, or null (row omitted).
 *   fullscreen    — function, 'nav' (module's own fullscreen toggle,
 *                   default), or null (row omitted).
 *   leaderboard   — function called by the trophy button, a URL string the
 *                   trophy links to, or null: trophy still renders and
 *                   dispatches 'nthstar-nav:leaderboard' + shows a note
 *                   (games whose board arrives with the global /leaderboard
 *                   build use this slot until then).
 *   unique        — [{ icon, label, hint, danger, onSelect, toggle:
 *                   {get, toggle}, disabled: function(): boolean }].
 *
 * BEHAVIOUR
 *   EMBEDDED: if the page is inside an iframe (window.self !== window.top)
 *   nothing is rendered at all — the /daily play bar owns navigation inside
 *   the Daily iframe (same rule as nthstar-back.js / nthstar-scores.js).
 *   FULLSCREEN: the bar lives in the document, so it stays visible when
 *   fullscreen targets <html> (the common case here); on fullscreenchange
 *   it is re-appended into document.fullscreenElement when fullscreen
 *   targets a sub-element, and restored on exit.
 * ========================================================================== */
(function (root) {
  'use strict';

  var VERSION = '1.1.1';
  var SITE = 'https://nthstargames.com/';
  var LOGO = 'https://nthstargames.com/sticker-logo.svg';
  var cfg = (root && root.NTHNav) || {};
  var SLUG = typeof cfg.slug === 'string' ? cfg.slug : null;
  var TITLE = typeof cfg.title === 'string' ? cfg.title : '';
  var doc = root && root.document;
  if (!doc || !SLUG) return;

  function isEmbedded() {
    try {
      return !!(root.self && root.top && root.self !== root.top);
    } catch (e) {
      return true; // cross-origin frame access error: treat as embedded
    }
  }
  if (isEmbedded()) {
    try {
      var hostEl = cfg.hostSelector && doc.querySelector(cfg.hostSelector);
      if (hostEl) hostEl.style.display = 'none';
    } catch (e) { /* host cleanup is cosmetic; never fatal */ }
    root.NTHNavAPI = { version: VERSION, embedded: true, setStatus: function () {}, refresh: function () {} };
    return;
  }

  function destination() {
    var params = null;
    try { params = new URLSearchParams(root.location.search); } catch (e) {}
    if (params) {
      if (params.get('from') === 'daily' || params.get('mode') === 'daily') return SITE + 'daily';
      if (params.get('from') === 'detail' && SLUG) return SITE + 'games/' + SLUG;
    }
    var ref = '';
    try { ref = doc.referrer || ''; } catch (e) {}
    if (ref) {
      try {
        var u = new URL(ref);
        if (u.origin === 'https://nthstargames.com' && /^\/games\/[a-z0-9-]+\/?$/.test(u.pathname)) return u.href;
        if (u.origin === 'https://nthstargames.com' && u.pathname === '/daily') return SITE + 'daily';
      } catch (e) {}
    }
    return SITE;
  }

  var STORE_KEY = 'nthstar_' + SLUG + '_nav_v1';
  function storeLoad() {
    try { var v = root.localStorage.getItem(STORE_KEY); return v ? JSON.parse(v) : {}; } catch (e) { return {}; }
  }
  function storeSave(patch) {
    try {
      var cur = storeLoad();
      for (var k in patch) cur[k] = patch[k];
      root.localStorage.setItem(STORE_KEY, JSON.stringify(cur));
    } catch (e) { /* storage unavailable: session-only */ }
  }

  /* ------- live state for events mode (React games) ------- */
  var live = {
    sound: typeof cfg.soundDefault === 'boolean' ? cfg.soundDefault : true,
    theme: cfg.themeDefault === 'light' ? 'light' : 'dark'
  };
  if (cfg.events) {
    var savedTheme = storeLoad().theme;
    if (savedTheme === 'light' || savedTheme === 'dark') live.theme = savedTheme;
    if (root.addEventListener) root.addEventListener('nthstar-nav:state', function (e) {
      var d = (e && e.detail) || {};
      if (typeof d.sound === 'boolean') live.sound = d.sound;
      if (d.theme === 'light' || d.theme === 'dark') live.theme = d.theme;
      if (menuEl && menuOpen) renderMenu();
    });
  }
  function dispatch(name, detail) {
    try { root.dispatchEvent(new root.CustomEvent(name, { detail: detail })); } catch (e) { /* ignore */ }
  }

  /* ------- styles (injected once, shared by every game) ------- */
  var CSS = [
    '.nthnav-bar{height:56px;flex:0 0 56px;display:flex;align-items:center;gap:10px;background:#1b1f36;color:#eef0f8;padding:6px 10px;position:relative;z-index:2147482500;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;box-sizing:border-box;border-bottom:1px solid #2c3157}',
    '.nthnav-bar.nthnav-fixed{position:fixed;top:0;left:0;right:0}',
    '.nthnav-home{display:inline-flex;align-items:center;justify-content:center;flex:none;min-height:44px;min-width:44px;padding:2px 6px;background:transparent;border:none;text-decoration:none;line-height:1}',
    '.nthnav-home img{height:40px;width:auto;display:block}',
    '.nthnav-title{font-weight:800;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#eef0f8}',
    '.nthnav-spacer{flex:1}',
    '.nthnav-pill{background:#232747;border:1px solid #2c3157;color:#cfd3ea;font-size:13px;font-weight:700;padding:7px 12px;border-radius:999px;white-space:nowrap}',
    '@media (max-width:639px){.nthnav-pill{display:none}}',
    '.nthnav-btn{width:44px;height:44px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:12px;border:1px solid #2c3157;background:#232747;color:#fff;font-size:20px;cursor:pointer;padding:0}',
    '.nthnav-btn-gold{color:#ffd23f}',
    '.nthnav-member{flex:none;display:none;align-items:center;min-height:44px;background:#f5b921;color:#231a00;border:1px solid #f5b921;border-radius:999px;padding:7px 12px;font-size:13px;font-weight:800;text-decoration:none;white-space:nowrap;box-sizing:border-box}',
    '.nthnav-member.nthnav-show{display:inline-flex}',
    '.nthnav-menu{position:absolute;top:calc(100% + 4px);right:8px;width:320px;max-width:calc(100vw - 16px);background:#171a2e;border:1px solid #2c3157;border-radius:14px;padding:8px;box-shadow:0 16px 40px rgba(0,0,0,.45);color:#eef0f8}',
    '.nthnav-menu h3{font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#9aa0c3;padding:8px 10px 4px;margin:0;font-weight:700}',
    '.nthnav-menu h3.nthnav-unique{color:#ffd23f;border-top:1px dashed #2c3157;margin-top:6px;padding-top:12px}',
    '.nthnav-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 10px;border-radius:10px;font-size:15px;width:100%;background:none;border:none;color:inherit;cursor:pointer;text-align:left;box-sizing:border-box;font-family:inherit}',
    'button.nthnav-row:hover{background:#1b1f36}',
    '.nthnav-row .nthnav-hint{color:#9aa0c3;font-size:12px;flex:none}',
    '.nthnav-row-danger{color:#ff9d9d}',
    '.nthnav-row[disabled]{opacity:.45;cursor:default}',
    '.nthnav-toggle{width:46px;height:26px;border-radius:999px;background:#3a3f66;position:relative;flex:none}',
    '.nthnav-toggle::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#cfd3ea}',
    '.nthnav-toggle.on{background:#ffd23f}',
    '.nthnav-toggle.on::after{left:auto;right:3px;background:#141414}',
    '.nthnav-seg{display:flex;background:#232747;border:1px solid #2c3157;border-radius:999px;overflow:hidden;flex:none}',
    '.nthnav-seg span{padding:6px 12px;font-size:13px;font-weight:700;color:#9aa0c3}',
    '.nthnav-seg span.on{background:#ffd23f;color:#141414}',
    '.nthnav-seg span.off{opacity:.35}',
    '.nthnav-toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#171a2e;color:#eef0f8;border:1px solid #2c3157;border-radius:999px;padding:10px 16px;font-size:13px;font-weight:700;z-index:2147482600;box-shadow:0 10px 30px rgba(0,0,0,.4);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;max-width:calc(100vw - 32px);text-align:center}',
    'html.nthnav-immersive,html.nthnav-immersive body{height:100dvh;overflow:hidden}'
  ].join('\n');

  /* ------- fullscreen (module-native implementation) ------- */
  var immersive = false;
  function fsIsActive() { return !!doc.fullscreenElement || immersive; }
  function fsEnter() {
    var el = doc.documentElement;
    function lock() { immersive = true; doc.documentElement.classList.add('nthnav-immersive'); }
    if (el.requestFullscreen) {
      try {
        var p = el.requestFullscreen({ navigationUI: 'hide' });
        if (p && p.catch) p.catch(function () {
          try { var p2 = el.requestFullscreen(); if (p2 && p2.catch) p2.catch(lock); } catch (e) { lock(); }
        });
      } catch (e) {
        try { var p3 = el.requestFullscreen(); if (p3 && p3.catch) p3.catch(lock); } catch (e2) { lock(); }
      }
    } else lock();
  }
  function fsExit() {
    if (doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen();
    if (immersive) { immersive = false; doc.documentElement.classList.remove('nthnav-immersive'); }
  }
  function fsToggle() { fsIsActive() ? fsExit() : fsEnter(); }

  /* ------- DOM helpers ------- */
  function el(tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  var toastTimer = null;
  function toast(msg) {
    var old = doc.getElementById('nthnav-toast');
    if (old) old.remove();
    var t = el('div', 'nthnav-toast', msg);
    t.id = 'nthnav-toast';
    doc.body.appendChild(t);
    if (toastTimer) root.clearTimeout(toastTimer);
    toastTimer = root.setTimeout(function () { t.remove(); }, 3200);
  }

  /* ------- bar ------- */
  var barEl = null, menuEl = null, menuOpen = false, statusOverride = null;
  /* Stamp of the last toggle/theme interaction. Toggle side effects can
     fire clicks on elements outside the bar (glue clicking the game's own
     hidden control); the outside-click closer must not treat those as the
     user clicking away. See the 1.0.1 note in the header. */
  var lastToggleAt = 0;

  function statusText() {
    if (statusOverride != null) return statusOverride;
    if (typeof cfg.status === 'function') { try { return cfg.status() || ''; } catch (e) { return ''; } }
    return typeof cfg.status === 'string' ? cfg.status : '';
  }

  function buildBar() {
    barEl = el('div', 'nthnav-bar');
    barEl.id = 'nthstar-nav';

    var home = el('a', 'nthnav-home');
    home.href = destination();
    home.setAttribute('aria-label', 'All games');
    home.title = 'All games';
    var img = doc.createElement('img');
    img.src = LOGO;
    img.alt = '';
    home.appendChild(img);
    barEl.appendChild(home);

    barEl.appendChild(el('span', 'nthnav-title', TITLE));
    barEl.appendChild(el('span', 'nthnav-spacer'));

    var st = statusText();
    if (st) {
      var pill = el('span', 'nthnav-pill', st);
      pill.id = 'nthnav-status';
      barEl.appendChild(pill);
    }

    var mem = el('a', 'nthnav-member', 'Membership');
    mem.href = SITE + 'membership';
    mem.id = 'nthnav-membership';
    barEl.appendChild(mem);
    // Paid state: nth_session is HttpOnly on .nthstargames.com, so JS
    // cannot read it. Ask the hub (CORS allows *.nthstargames.com with
    // credentials). Button stays hidden until the hub confirms guest
    // (401) or signed-in non-member; paid members and any error/timeout
    // keep it hidden — never flash a pitch at a member.
    // Retry: one slow/aborted check must not hide the button for the
    // whole load (Quadquest BACKLINK-G, 2026-12-28). Still fail-closed:
    // only a confirmed guest (401) or signed-in non-member shows it.
    (function checkSession(attempt) {
      try {
        var ctl = root.AbortController ? new root.AbortController() : null;
        var timer = ctl ? root.setTimeout(function () { ctl.abort(); }, 4000) : null;
        root.fetch(SITE + 'api/auth/session', { credentials: 'include', signal: ctl ? ctl.signal : undefined })
          .then(function (r) {
            if (timer) root.clearTimeout(timer);
            if (r.status === 401) { mem.classList.add('nthnav-show'); return null; }
            return r.ok ? r.json() : null;
          })
          .then(function (d) {
            if (d && d.signedIn && !d.isMember) mem.classList.add('nthnav-show');
            else if (!d && attempt < 3) root.setTimeout(function () { checkSession(attempt + 1); }, 1500 * attempt);
          })
          .catch(function () {
            if (attempt < 3) root.setTimeout(function () { checkSession(attempt + 1); }, 1500 * attempt);
          });
      } catch (e) { /* keep hidden */ }
    })(1);

    var lb = el('button', 'nthnav-btn nthnav-btn-gold', '\uD83C\uDFC6');
    lb.type = 'button';
    lb.setAttribute('aria-label', 'Leaderboard');
    lb.addEventListener('click', function () {
      if (typeof cfg.leaderboard === 'function') { cfg.leaderboard(); return; }
      if (typeof cfg.leaderboard === 'string') { root.location.href = cfg.leaderboard; return; }
      dispatch('nthstar-nav:leaderboard', { slug: SLUG });
      toast('The ' + TITLE + ' leaderboard arrives with the global NTH STAR board.');
    });
    barEl.appendChild(lb);

    var mb = el('button', 'nthnav-btn', '\u2630');
    mb.type = 'button';
    mb.setAttribute('aria-label', 'Menu');
    mb.setAttribute('aria-expanded', 'false');
    mb.id = 'nthnav-menu-btn';
    mb.addEventListener('click', function () { menuOpen ? closeMenu() : openMenu(); });
    barEl.appendChild(mb);

    menuEl = el('div', 'nthnav-menu');
    menuEl.id = 'nthnav-menu';
    menuEl.style.display = 'none';
    barEl.appendChild(menuEl);
    return barEl;
  }

  function rowToggle(icon, label, get, toggle) {
    var r = el('button', 'nthnav-row');
    r.type = 'button';
    var left = el('span', null, icon + ' ' + label);
    var sw = el('span', 'nthnav-toggle' + (get() ? ' on' : ''));
    sw.setAttribute('aria-hidden', 'true');
    r.appendChild(left); r.appendChild(sw);
    r.setAttribute('aria-pressed', get() ? 'true' : 'false');
    r.addEventListener('click', function () {
      lastToggleAt = Date.now();
      toggle();
      lastToggleAt = Date.now();
      renderMenu();
    });
    return r;
  }
  function rowAction(icon, label, opts) {
    opts = opts || {};
    var r = el('button', 'nthnav-row' + (opts.danger ? ' nthnav-row-danger' : ''));
    r.type = 'button';
    r.appendChild(el('span', null, icon + ' ' + label));
    if (opts.hint) r.appendChild(el('span', 'nthnav-hint', opts.hint));
    if (typeof opts.disabled === 'function' && opts.disabled()) r.setAttribute('disabled', '');
    r.addEventListener('click', function () {
      if (r.hasAttribute('disabled')) return;
      if (opts.onSelect) opts.onSelect();
      if (!opts.keepOpen) closeMenu(); else { lastToggleAt = Date.now(); renderMenu(); lastToggleAt = Date.now(); }
    });
    return r;
  }
  function rowTheme() {
    var supported = (cfg.theme && cfg.theme.supported) || [];
    var cur = cfg.events ? live.theme : (cfg.theme.get ? cfg.theme.get() : 'dark');
    var r = el('div', 'nthnav-row');
    r.appendChild(el('span', null, '\uD83C\uDFA8 Appearance'));
    var seg = el('span', 'nthnav-seg');
    [['light', '\u2600\uFE0F Light'], ['dark', '\uD83C\uDF19 Dark']].forEach(function (pair) {
      var s = el('span', null, pair[1]);
      if (cur === pair[0]) s.className = 'on';
      if (supported.indexOf(pair[0]) === -1) { s.className = 'off'; s.title = 'Not available in ' + TITLE + ' yet'; }
      seg.appendChild(s);
    });
    r.appendChild(seg);
    seg.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || t.classList.contains('off') || t.classList.contains('on')) return;
      lastToggleAt = Date.now();
      var next = t.textContent.indexOf('Light') !== -1 ? 'light' : 'dark';
      if (cfg.events) {
        live.theme = next;
        storeSave({ theme: next });
        dispatch('nthstar-nav:theme', { theme: next });
      } else if (cfg.theme.set) cfg.theme.set(next);
      lastToggleAt = Date.now();
      renderMenu();
    });
    return r;
  }

  function renderMenu() {
    if (!menuEl) return;
    menuEl.innerHTML = '';
    menuEl.appendChild(el('h3', null, 'Every game'));

    if (cfg.events) {
      menuEl.appendChild(rowToggle('\uD83D\uDD0A', 'Sound effects',
        function () { return live.sound; },
        function () { live.sound = !live.sound; dispatch('nthstar-nav:action', { action: 'sound-toggle' }); }));
    } else if (cfg.sound) {
      menuEl.appendChild(rowToggle('\uD83D\uDD0A', 'Sound effects', cfg.sound.get, cfg.sound.toggle));
    }
    if (cfg.music) menuEl.appendChild(rowToggle('\uD83C\uDFB5', 'Music', cfg.music.get, cfg.music.toggle));
    if (cfg.theme) menuEl.appendChild(rowTheme());
    if (cfg.events) {
      menuEl.appendChild(rowAction('\u2753', 'How to play', { hint: '\u203A', onSelect: function () { dispatch('nthstar-nav:action', { action: 'how-to-play' }); } }));
    } else if (cfg.howToPlay) {
      menuEl.appendChild(rowAction('\u2753', 'How to play', { hint: '\u203A', onSelect: cfg.howToPlay }));
    }
    if (cfg.events) {
      menuEl.appendChild(rowAction('\u21BB', 'New game', { hint: 'starts fresh', onSelect: function () { dispatch('nthstar-nav:action', { action: 'new-game' }); } }));
    } else if (cfg.newGame) {
      menuEl.appendChild(rowAction('\u21BB', 'New game', { hint: '\u203A', onSelect: cfg.newGame }));
    }
    if (cfg.fullscreen !== null) {
      var fsFn = typeof cfg.fullscreen === 'function' ? cfg.fullscreen : fsToggle;
      menuEl.appendChild(rowAction('\u26F6', fsIsActive() ? 'Exit fullscreen' : 'Fullscreen', { hint: '\u203A', onSelect: fsFn }));
    }

    if (Array.isArray(cfg.unique) && cfg.unique.length) {
      var h = el('h3', 'nthnav-unique', TITLE + ' only');
      menuEl.appendChild(h);
      cfg.unique.forEach(function (u) {
        if (u.toggle) menuEl.appendChild(rowToggle(u.icon || '\u2022', u.label, u.toggle.get, u.toggle.toggle));
        else menuEl.appendChild(rowAction(u.icon || '\u2022', u.label, { hint: u.hint, danger: u.danger, disabled: u.disabled, onSelect: u.onSelect, keepOpen: u.keepOpen }));
      });
    }
  }

  function openMenu() { renderMenu(); menuEl.style.display = 'block'; menuOpen = true; var b = doc.getElementById('nthnav-menu-btn'); if (b) b.setAttribute('aria-expanded', 'true'); }
  function closeMenu() { if (menuEl) menuEl.style.display = 'none'; menuOpen = false; var b = doc.getElementById('nthnav-menu-btn'); if (b) b.setAttribute('aria-expanded', 'false'); }

  function init() {
    if (!doc.body || doc.getElementById('nthstar-nav')) return;
    var style = doc.createElement('style');
    style.id = 'nthstar-nav-css';
    style.textContent = CSS;
    doc.head.appendChild(style);

    buildBar();
    var mode = cfg.mode || 'flow';
    if (mode === 'host' && cfg.hostSelector) {
      var host = doc.querySelector(cfg.hostSelector);
      if (host) {
        (cfg.hideSelectors || []).forEach(function (sel) {
          host.querySelectorAll(sel).forEach(function (n) { n.style.display = 'none'; });
        });
        host.appendChild(barEl);
        barEl.style.flex = '1';
      } else { doc.body.insertBefore(barEl, doc.body.firstChild); }
    } else if (mode === 'fixed') {
      barEl.classList.add('nthnav-fixed');
      doc.documentElement.classList.add('nthnav-on');
      doc.body.insertBefore(barEl, doc.body.firstChild);
    } else {
      barEl.style.alignSelf = 'stretch';
      barEl.style.width = '100%';
      doc.body.insertBefore(barEl, doc.body.firstChild);
    }

    // Self-heal: SSR React hydration can wipe unknown body children
    // (Reverse Chess / Fifedom / Tazue BACKLINK-G, 2026-12-28: nav
    // file + config deployed, bar absent from rendered DOM). If the
    // bar is removed, put the same node back; stop watching after
    // 30s so a game that legitimately removes it later wins.
    try {
      if (root.MutationObserver && doc.body) {
        var healUntil = Date.now() + 30000;
        var observer = new root.MutationObserver(function () {
          if (Date.now() > healUntil) { observer.disconnect(); return; }
          if (barEl && !doc.contains(barEl)) {
            if (mode === 'host' && cfg.hostSelector) {
              var hostEl = doc.querySelector(cfg.hostSelector);
              if (hostEl) { hostEl.appendChild(barEl); return; }
            }
            doc.body.insertBefore(barEl, doc.body.firstChild);
          }
        });
        observer.observe(doc.body, { childList: true });
        root.setTimeout(function () { observer.disconnect(); }, 31000);
      }
    } catch (e) { /* self-heal is best-effort */ }

    doc.addEventListener('click', function (e) {
      if (!menuOpen || !barEl || barEl.contains(e.target)) return;
      /* Ignore clicks that are a toggle/theme side effect (see above). */
      if (Date.now() - lastToggleAt < 600) return;
      closeMenu();
    });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
    doc.addEventListener('fullscreenchange', function () {
      var fs = doc.fullscreenElement;
      if (fs && fs !== doc.documentElement && barEl && !fs.contains(barEl)) fs.appendChild(barEl);
      if (menuOpen) renderMenu();
    });
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();

  root.NTHNavAPI = {
    version: VERSION,
    setStatus: function (text) {
      statusOverride = text;
      var p = doc.getElementById('nthnav-status');
      if (p) p.textContent = text || '';
    },
    refresh: function () { if (menuOpen) renderMenu(); },
    openMenu: openMenu,
    closeMenu: closeMenu
  };
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
