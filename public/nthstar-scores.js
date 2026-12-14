/* ============================================================================
 * NTH STAR — Shared Leaderboard Scores SDK (window.NTHScores)
 * Version 1.9.0 — One hub login via shared cookie, 2026-12-14
 * (Earl): the player signs in once on nthstargames.com; the hub
 * sets an HttpOnly nth_session cookie on Domain=.nthstargames.com
 * and this SDK posts finishes to
 * https://nthstargames.com/api/scores/finish with
 * credentials:'include'. The server verifies the cookie +
 * membership and writes the aggregates (Admin SDK, idempotent
 * per sessionId). No per-game Firebase login and no auth-bridge
 * iframe — v1.8.0's bridge cannot see the hub session on iPad
 * Safari (storage partitioning), so the chip appeared and
 * finishes never posted.
 * (v1.8.0 — SSO bridge. v1.7.0 — points maths fix: daily +10,
 * completed +50. v1.5.0 — queue-retry. v1.6.0 period tracking
 * NOT included: its rules were never published.)
 *
 * WHAT THIS IS
 * The one shared score-reporting module for every NTH STAR game,
 * a plain browser JS file, no bundler, no deps, no Firebase,
 * copied byte-identically into each game repo. Canonical copy:
 * nth-star-website/public/nthstar-scores.js.
 *
 * BEHAVIOUR
 *   - Guests play free. Points post only for a signed-in member:
 *     401/403 from the server keeps the finish queued and shows
 *     the hub-login chip; it posts on a later visit once the
 *     player has signed in (and joined) on the hub.
 *   - Checkpoints are LOCAL ONLY (queue + best-so-far for the
 *     game). No cloud checkpoint stamp: the server reads the
 *     prior lastPlayedAt itself, so the daily +10 is correct by
 *     construction. Trade-off: a mid-game best no longer reaches
 *     the cloud before the finish/abandoned post.
 *   - Same-device sessions never post (D1). Embedded pages
 *     (Daily Challenge iframes) never chip and never post; the
 *     Daily award is site-side, exactly one writer.
 *   - Queue: localStorage 'nthstar_pending_scores_v1' (same key
 *     as v1.5–v1.8, so finishes queued by older SDKs flush
 *     through the cookie path; server sessionId dedupe makes a
 *     double-flush harmless). Retry backoff 2s/5s/15s/60s.
 *   - Leave handling: pagehide / hidden finalises an unfinished
 *     session as 'abandoned' (fetch keepalive, queue survives).
 *
 * PUBLIC API (window.NTHScores) — unchanged from v1.8
 *   VERSION '1.9.0'
 *   SCORECAPS { 'simp-math': 100 }
 *   start(gameId, { mode, difficulty, onAuthNeeded })
 *   checkpoint(score, stats)
 *   finish({ score, outcome, stats }) -> Promise<boolean>
 *   signIn() -> Promise — routes to the one hub login.
 *   flush() -> Promise — force a queue flush attempt.
 *   getState() -> { signedIn, user, session, queueLength,
 *                   firebaseReady } (firebaseReady kept for
 *                   compatibility; always false in v1.9 — there
 *                   is no Firebase in the posting path).
 *
 * EVENTS
 *   'nthstar-scores-auth-needed' { gameId }
 *   'nthstar-scores-saved' { gameId, outcome, points }
 *   ('nthstar-scores-new-best' is retired: the server owns bests
 *   now and does not return prevBest; games must not rely on it.)
 * ========================================================================== */
(function (root) {
  'use strict';

  var VERSION = '1.9.0';
  var QUEUE_KEY = 'nthstar_pending_scores_v1';
  var HUB_ORIGIN = 'https://nthstargames.com';
  var FINISH_URL = HUB_ORIGIN + '/api/scores/finish';
  var SESSION_URL = HUB_ORIGIN + '/api/auth/session';
  var SCORECAPS = { 'simp-math': 100 };

  function log() {
    try { console.log.apply(console, ['[NTHScores]'].concat([].slice.call(arguments))); } catch (e) {}
  }
  function warn() {
    try { console.warn.apply(console, ['[NTHScores]'].concat([].slice.call(arguments))); } catch (e) {}
  }
  function fire(name, detail) {
    try { root.dispatchEvent(new root.CustomEvent(name, { detail: detail })); } catch (e) {}
  }
  function isEmbedded() {
    try { return root !== root.top; } catch (e) { return true; }
  }

  /* Points maths — mirror only; the server is authoritative.
     Kept for _calcPoints compatibility/tests. */
  function calcPoints(ctx) {
    var outcome = ctx.outcome;
    var pts = 0;
    if (ctx.isFirstEverGame) pts += 10;
    if (!ctx.playedThisGameToday) pts += 10;
    if (outcome === 'abandoned') return pts;
    pts += 20;
    if (outcome === 'win') {
      pts += ctx.difficulty === 'hard' ? 150
           : ctx.difficulty === 'medium' ? 100 : 50;
    } else if (outcome === 'draw') {
      pts += 25;
    } else if (outcome === 'completed') {
      pts += 50;
    }
    var cap = SCORECAPS[ctx.gameId];
    if (cap && typeof ctx.score === 'number' && isFinite(ctx.score)) {
      pts += Math.round(50 * Math.max(0, Math.min(1, ctx.score / cap)));
    }
    return pts;
  }

  /* ---------------- local queue ---------------------------------------- */
  function loadQueue() {
    try {
      var raw = root.localStorage.getItem(QUEUE_KEY);
      var q = raw ? JSON.parse(raw) : [];
      return Array.isArray(q) ? q : [];
    } catch (e) { return []; }
  }
  function saveQueue(q) {
    try { root.localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch (e) {}
  }
  function queueUpsert(entry) {
    var q = loadQueue();
    for (var i = 0; i < q.length; i++) {
      if (q[i].sessionId === entry.sessionId) { q[i] = entry; saveQueue(q); return; }
    }
    q.push(entry); saveQueue(q);
  }
  function queueRemove(sessionId) {
    saveQueue(loadQueue().filter(function (e) { return e.sessionId !== sessionId; }));
  }
  function newSessionId() {
    return 's_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
  }
  function cleanStats(stats) {
    if (!stats || typeof stats !== 'object') return null;
    var out = {};
    ['moves', 'mistakes', 'accuracy', 'levelReached', 'streak'].forEach(function (k) {
      if (typeof stats[k] === 'number' && isFinite(stats[k])) out[k] = stats[k];
    });
    if (stats.extra && typeof stats.extra === 'object') {
      var ex = {}, n = 0;
      for (var k in stats.extra) {
        if (n >= 5) break;
        var v = stats.extra[k];
        if (typeof v === 'number' || (typeof v === 'string' && v.length <= 40)) { ex[k] = v; n++; }
      }
      if (n) out.extra = ex;
    }
    return Object.keys(out).length ? out : null;
  }
  function normaliseMode(mode) {
    if (mode === 'same' || mode === 'same-device') return 'same-device';
    if (mode === 'online') return 'online';
    return 'solo';
  }

  /* ---------------- hub session probe + chip --------------------------- */
  var signedIn = null; // null = unknown yet
  var sessionUser = null;
  var probePromise = null;
  var chipEl = null, chipDismissed = false, chipPending = false;

  function hideChip() {
    try { if (chipEl && chipEl.parentNode) chipEl.parentNode.removeChild(chipEl); } catch (e) {}
    chipEl = null;
  }
  function showChip() {
    try {
      if (chipEl || chipDismissed || isEmbedded()) return;
      if (typeof document === 'undefined') return;
      if (!document.body) {
        if (!chipPending && typeof document.addEventListener === 'function') {
          chipPending = true;
          document.addEventListener('DOMContentLoaded', function () { chipPending = false; showChip(); });
        }
        return;
      }
      var el = document.createElement('div');
      el.id = 'nthstar-scores-signin-chip';
      el.setAttribute('style',
        'position:fixed;right:calc(12px + env(safe-area-inset-right));' +
        'bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147482500;' +
        'display:flex;align-items:center;gap:6px;background:#101828;color:#fff;' +
        'border:1px solid rgba(255,255,255,.35);border-radius:999px;' +
        'padding:6px 6px 6px 14px;box-shadow:0 4px 16px rgba(0,0,0,.35);' +
        'font:600 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;');
      var main = document.createElement('a');
      main.href = HUB_ORIGIN + '/';
      main.target = '_top';
      main.textContent = 'Sign in on NTH STAR to save your score';
      main.setAttribute('style', 'color:inherit;font:inherit;cursor:pointer;padding:4px 2px;text-decoration:none;');
      var close = document.createElement('button');
      close.type = 'button';
      close.textContent = '×';
      close.setAttribute('aria-label', 'Dismiss sign-in reminder');
      close.setAttribute('style', 'background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:4px 8px;opacity:.75;');
      close.addEventListener('click', function () { chipDismissed = true; hideChip(); });
      el.appendChild(main);
      el.appendChild(close);
      document.body.appendChild(el);
      chipEl = el;
    } catch (e) { warn('sign-in chip failed', e); }
  }

  // One probe per page: does the shared cookie say signed-in?
  function probeSession() {
    if (probePromise) return probePromise;
    if (typeof fetch !== 'function' || isEmbedded()) {
      signedIn = false;
      probePromise = Promise.resolve(false);
      return probePromise;
    }
    probePromise = fetch(SESSION_URL, { credentials: 'include' })
      .then(function (res) {
        if (!res.ok) { signedIn = false; sessionUser = null; return false; }
        return res.json().then(function (data) {
          signedIn = !!(data && data.signedIn);
          sessionUser = signedIn ? { uid: data.uid, email: data.email || null } : null;
          if (signedIn) hideChip();
          return signedIn;
        });
      })
      .catch(function () { signedIn = false; return false; });
    return probePromise;
  }

  function signIn() {
    try {
      if (isEmbedded()) { log('sign-in skipped — embedded page'); return Promise.resolve(false); }
      if (signedIn) return Promise.resolve(true);
      try { root.location.href = HUB_ORIGIN + '/'; } catch (e) {}
      return Promise.resolve(false);
    } catch (e) { warn('sign-in failed', e); return Promise.resolve(false); }
  }

  /* ---------------- finish posting ------------------------------------- */
  // Returns 'saved' | 'auth' (401/403, keep queued + chip) |
  // 'drop' (400 poison entry) | 'retry' (network/5xx).
  function postFinish(entry) {
    if (typeof fetch !== 'function') return Promise.resolve('retry');
    var payload = {
      sessionId: entry.sessionId,
      gameId: entry.gameId,
      outcome: entry.outcome,
      difficulty: entry.difficulty || null,
      score: (typeof entry.score === 'number' && isFinite(entry.score)) ? entry.score : null,
      stats: entry.stats && typeof entry.stats.streak === 'number'
        ? { streak: entry.stats.streak } : null,
      finishedAt: entry.finishedAt || Date.now()
    };
    return fetch(FINISH_URL, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (res.ok) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          signedIn = true;
          hideChip();
          fire('nthstar-scores-saved', {
            gameId: entry.gameId,
            outcome: entry.outcome,
            points: data && typeof data.points === 'number' ? data.points : 0
          });
          return 'saved';
        });
      }
      if (res.status === 401 || res.status === 403) {
        signedIn = false;
        showChip();
        return 'auth';
      }
      if (res.status === 400) {
        warn('finish rejected as invalid — dropping queued entry', entry.gameId);
        return 'drop';
      }
      return 'retry';
    }).catch(function () { return 'retry'; });
  }

  var FLUSH_RETRY_DELAYS = [2000, 5000, 15000, 60000];
  var flushRetryTimer = null;
  var flushRetryAttempt = 0;
  function hasQueuedFinish() {
    return loadQueue().some(function (e) {
      return e.kind === 'finish' && e.mode !== 'same-device';
    });
  }
  function scheduleQueueRetry() {
    try {
      if (flushRetryTimer !== null) return;
      if (!hasQueuedFinish()) { flushRetryAttempt = 0; return; }
      var delay = FLUSH_RETRY_DELAYS[Math.min(flushRetryAttempt, FLUSH_RETRY_DELAYS.length - 1)];
      flushRetryAttempt++;
      flushRetryTimer = setTimeout(function () {
        flushRetryTimer = null;
        flushQueue().then(function () {
          if (hasQueuedFinish()) scheduleQueueRetry();
          else flushRetryAttempt = 0;
        });
      }, delay);
    } catch (e) { warn('queue retry scheduling failed', e); }
  }

  var flushing = false;
  function flushQueue() {
    if (flushing || isEmbedded()) return Promise.resolve(false);
    flushing = true;
    var q = loadQueue().filter(function (e) {
      return e.kind === 'finish' && e.mode !== 'same-device';
    });
    var chain = Promise.resolve(true);
    q.forEach(function (entry) {
      chain = chain.then(function () {
        return postFinish(entry).then(function (result) {
          if (result === 'saved' || result === 'drop') queueRemove(entry.sessionId);
          return result === 'saved';
        });
      });
    });
    return chain.then(function (v) {
      flushing = false;
      if (hasQueuedFinish()) scheduleQueueRetry();
      else flushRetryAttempt = 0;
      return v;
    }, function (e) {
      flushing = false; warn('flush failed', e);
      scheduleQueueRetry();
      return false;
    });
  }

  /* ---------------- session -------------------------------------------- */
  var session = null;

  function entryFromSession(kind) {
    return {
      sessionId: session.sessionId, kind: kind, gameId: session.gameId,
      mode: session.mode, difficulty: session.difficulty || null,
      score: (typeof session.score === 'number') ? session.score : null,
      outcome: session.outcome || null, stats: session.stats || null,
      startedAt: session.startedAt, finishedAt: session.finishedAt || null,
      durationSec: session.finishedAt ? Math.max(0, Math.round((session.finishedAt - session.startedAt) / 1000)) : null,
      queuedAt: Date.now()
    };
  }

  function start(gameId, opts) {
    try {
      opts = opts || {};
      if (session && !session.finished) finaliseAbandoned(true, true);
      session = {
        sessionId: newSessionId(), gameId: String(gameId),
        // Embedded (Daily) sessions are local-only, like same-device.
        mode: isEmbedded() ? 'same-device' : normaliseMode(opts.mode),
        difficulty: opts.difficulty || null,
        startedAt: Date.now(), score: null, stats: null,
        finished: false, outcome: null, finishedAt: null,
        onAuthNeeded: (typeof opts.onAuthNeeded === 'function') ? opts.onAuthNeeded : null,
        authNudged: false, abandonedQueued: false, abandonedWritten: false
      };
      queueUpsert(entryFromSession('checkpoint'));
      if (session.mode !== 'same-device') {
        var startedGameId = session.gameId;
        probeSession().then(function (ok) {
          if (ok) { flushQueue(); return; }
          if (session && !session.finished && !session.authNudged) {
            session.authNudged = true;
            fire('nthstar-scores-auth-needed', { gameId: startedGameId });
            if (session.onAuthNeeded) {
              try { session.onAuthNeeded(startedGameId); } catch (e) {}
            }
            showChip();
          }
        });
      }
      return session.sessionId;
    } catch (e) { warn('start failed', e); return null; }
  }

  function reviveIfAbandonedWritten() {
    if (!session) return;
    if (session.abandonedWritten) {
      session.sessionId = newSessionId();
      session.abandonedWritten = false;
      session.abandonedQueued = false;
      session.outcome = null;
      session.finishedAt = null;
      queueUpsert(entryFromSession('checkpoint'));
    } else if (session.abandonedQueued) {
      session.abandonedQueued = false;
      session.outcome = null;
      session.finishedAt = null;
    }
  }

  function checkpoint(score, stats) {
    try {
      if (!session || session.finished) return;
      reviveIfAbandonedWritten();
      if (typeof score === 'number' && isFinite(score)) session.score = score;
      var cs = cleanStats(stats);
      if (cs) session.stats = cs;
      // Local only in v1.9 — no cloud stamp (see header).
      queueUpsert(entryFromSession('checkpoint'));
    } catch (e) { warn('checkpoint failed', e); }
  }

  function finish(result) {
    try {
      if (!session || session.finished) return Promise.resolve(false);
      result = result || {};
      reviveIfAbandonedWritten();
      if (typeof result.score === 'number' && isFinite(result.score)) session.score = result.score;
      var cs = cleanStats(result.stats);
      if (cs) session.stats = cs;
      session.outcome = result.outcome || 'completed';
      session.finished = true;
      session.finishedAt = Date.now();
      var entry = entryFromSession('finish');
      queueUpsert(entry);
      if (session.mode === 'same-device') { queueRemove(session.sessionId); return Promise.resolve(false); }
      return postFinish(entry).then(function (result2) {
        if (result2 === 'saved' || result2 === 'drop') queueRemove(entry.sessionId);
        else scheduleQueueRetry();
        return result2 === 'saved';
      });
    } catch (e) { warn('finish failed', e); scheduleQueueRetry(); return Promise.resolve(false); }
  }

  function finaliseAbandoned(attemptCloud, hard) {
    try {
      if (!session || session.finished) return;
      if (session.abandonedQueued || session.abandonedWritten) return;
      session.outcome = 'abandoned';
      session.finishedAt = Date.now();
      var entry = entryFromSession('finish');
      queueUpsert(entry);
      if (session.mode === 'same-device') {
        queueRemove(session.sessionId);
        if (hard) session.finished = true;
        else session.abandonedQueued = true;
        return;
      }
      if (!attemptCloud) { session.abandonedQueued = true; return; }
      if (hard) session.finished = true;
      else session.abandonedQueued = true;
      var sid = session.sessionId;
      postFinish(entry).then(function (result) {
        if (result === 'saved' || result === 'drop') {
          queueRemove(sid);
          if (result === 'saved' && session && session.sessionId === sid && !session.finished) {
            session.abandonedWritten = true;
          }
        } else {
          scheduleQueueRetry();
        }
      });
    } catch (e) { warn('abandoned finalise failed', e); }
  }

  /* ---------------- leave handlers + boot flush ------------------------ */
  try {
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('pagehide', function () {
        if (session && !session.finished) finaliseAbandoned(true, true);
      });
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden' && session && !session.finished) {
          finaliseAbandoned(true, false);
        }
      });
    }
    // Flush finishes queued by earlier visits (incl. v1.5–v1.8
    // entries) once the cookie probe answers.
    if (!isEmbedded()) probeSession().then(function (ok) { if (ok) flushQueue(); });
  } catch (e) { warn('boot failed', e); }
  scheduleQueueRetry();

  var api = {
    VERSION: VERSION,
    SCORECAPS: SCORECAPS,
    start: start,
    checkpoint: checkpoint,
    finish: finish,
    signIn: signIn,
    flush: flushQueue,
    getState: function () {
      return {
        signedIn: !!signedIn,
        user: sessionUser ? { uid: sessionUser.uid, email: sessionUser.email } : null,
        session: session ? { gameId: session.gameId, mode: session.mode, finished: session.finished } : null,
        queueLength: loadQueue().length,
        firebaseReady: false
      };
    },
    _calcPoints: calcPoints
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.NTHScores = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
