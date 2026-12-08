/* ============================================================================
 * NTH STAR — Shared Leaderboard Scores SDK (window.NTHScores)
 * Version 1.4.0 — Foundation wave: factoryAtPost stamp, 2026-12-08.
 * (v1.3.0 — Global Leaderboard pilots (Simp Math, Nitton), 2026-11-27.)
 *
 * WHAT THIS IS
 * The one shared score-reporting module for every NTH STAR game, delivered
 * the same way as online.js / nthstar-play.js / nthstar-back.js: a plain
 * browser JS file, no bundler, no deps, copied byte-identically into each
 * game repo. Canonical copy: nth-star-website/public/nthstar-scores.js.
 * Spec: leaderboard-spec-2026-11-26.md (approved by Cleveland 2026-11-26,
 * decisions D1–D3 adopted as recommended).
 *
 * WHAT IT OWNS (the game owns only its score, its outcome, and its stats)
 *   - Firebase init (project nth-star, compat SDK lazy-loaded from the
 *     Google CDN exactly like online.js; reuses an existing Firebase app
 *     or window.NTHSTAR_FIREBASE_CONFIG when the page provides one)
 *   - Auth state on THIS origin (hub sign-in does not cross origins).
 *     v1.1.0: if a session runs signed-out on a top-level page, the SDK
 *     shows its own small "Sign in to save your score" chip and can
 *     start Google sign-in itself (signIn()); embedded pages
 *     never show the chip — sign-in UX belongs to the top page there.
 *     v1.2.0: signIn() mirrors online.js's production-proven sign-in
 *     exactly (popup on desktop, redirect on mobile, the redirect
 *     result drained via getRedirectResult() during Firebase init,
 *     the default Firebase app) — v1.1.0's redirect-only flow lost
 *     the returning sign-in on modern browsers (see signIn below).
 *     v1.3.0: every cloud write is shaped to pass the published
 *     Firestore rules (FIRESTORE-SCORES-RULES.md) exactly — the
 *     v1.2.0 finish payload carried a field the rules forbid and
 *     explicit null scores the rules reject, and its checkpoint
 *     payload matched no rule branch at all, so the first live
 *     smoke test wrote nothing. See writeFinish / writeCheckpoint.
 *     v1.4.0: writeFinish stamps `factoryAtPost` on the playerGames
 *     doc: at finish time it reads siteConfig/factory once (public
 *     read, the same doc lib/game-types.js uses) and records whether
 *     the game was in Factory when the result was earned. Advisory
 *     data only — no reader filters on it and no writer refuses to
 *     post because of it in this phase; the Factory phase enforces.
 *     A failed/absent read stamps false with a console note
 *     (fail-open, matching the Factory system's absent map = all
 *     Play). The stamp rides ONLY the finish write — checkpoints
 *     never carry it — and it is legal only under the 2026-12-08
 *     rules amendment (scores-rules-amendment-factory-stamp);
 *     against the un-amended rules every finish would be denied,
 *     which is why the amendment publishes before any game is
 *     wired with this version.
 *   - The local pending queue (localStorage 'nthstar_pending_scores_v1')
 *   - Checkpoint throttling (30s cloud sync; local write is instant).
 *     A session timer also syncs the latest checkpoint state every
 *     30s while a session is active and signed in, so idle time and
 *     the minutes after a mid-game sign-in still reach the cloud.
 *   - Leave handling: pagehide / visibilitychange→hidden finalises an
 *     unfinished session as outcome 'abandoned' (best-effort cloud write;
 *     the queue entry survives and flushes on the next signed-in visit
 *     to ANY page that loads this SDK). The aggregates a finish write
 *     needs are cached at session start / sign-in, so the pagehide
 *     write is a single batch with no reads racing page teardown.
 *   - NTH Points calculation (spec Section 5) and the one batched write
 *     of the 3 aggregate docs at finish (spec Section 7.1)
 *
 * PUBLIC API (window.NTHScores)
 *   VERSION '1.4.0'
 *   SCORECAPS { 'simp-math': 100 }  — per-game "great score" for the
 *        0–50 score bonus. Games with no numeric score are absent.
 *   start(gameId, { mode, difficulty, onAuthNeeded })
 *        mode: 'solo' | 'same-device' (alias 'same') | 'online'
 *        difficulty: 'easy' | 'medium' | 'hard' | null
 *        D1: Same Device sessions are LOCAL ONLY — start() records the
 *        session in the local queue for the game's own "Your record"
 *        use, and finish() writes NOTHING to Firestore for them.
 *   checkpoint(score, stats) — score: number|null; stats may carry the
 *        standardised optional fields (moves, mistakes, accuracy,
 *        levelReached, streak) plus a small `extra` map (max 5 keys).
 *   finish({ score, outcome, stats }) — outcome: 'win' | 'loss' |
 *        'draw' | 'completed' | 'abandoned'. Idempotent per session.
 *   signIn() -> Promise — Google sign-in on this origin, mirroring
 *        online.js: popup on desktop; redirect on mobile or when the
 *        popup is blocked/not supported, with the result drained by
 *        getRedirectResult() when the page returns. Resolves false,
 *        doing nothing, when embedded or when Firebase is
 *        unavailable; true when already signed in or when the
 *        sign-in completed / a redirect was started.
 *   getState() -> { signedIn, user, session, queueLength, firebaseReady }
 *   flush() -> Promise — force a queue flush attempt (signed-in only).
 *
 * EVENTS (window CustomEvents, for games that want the spec 4.4 moments)
 *   'nthstar-scores-auth-needed'  — a session is running signed-out;
 *        detail: { gameId }. start()'s onAuthNeeded callback gets the
 *        same call. Show ONE "Sign in to save to the leaderboard" line.
 *   'nthstar-scores-new-best' — a finish beat the stored best;
 *        detail: { gameId, bestScore, prevBestScore }.
 *   'nthstar-scores-saved' — a finish was written to Firestore;
 *        detail: { gameId, outcome, points }.
 *
 * FIRESTORE SHAPE (spec 7.1 — aggregates only, no per-play log)
 *   players/{uid}            { displayName, photoURL, nthPoints,
 *                              totalPlays, totalWins, gamesPlayedCount,
 *                              lastPlayedAt, updatedAt }
 *   playerGames/{uid}_{gameId}
 *                            { uid, gameId, bestScore, prevBestScore,
 *                              totalScore, plays, wins, losses, draws,
 *                              completed, abandoned, lastScore,
 *                              lastOutcome, lastDifficulty, bestStreak,
 *                              nthPoints, firstPlayedAt, lastPlayedAt,
 *                              factoryAtPost }
 *   globalLeaderboard/{uid}  { displayName, photoURL, nthPoints,
 *                              gamesPlayedCount, totalWins, updatedAt }
 *   (That playerGames shape is the published rules' field set as
 *   amended 2026-12-08: the original 18 fields plus factoryAtPost,
 *   a bool present only on finish writes — a field outside the set,
 *   or an explicit null where the rules expect a number, denies the
 *   whole write.)
 *   A checkpoint cloud sync (throttled) uses the rules' two designed
 *   checkpoint paths: it CREATES the playerGames doc in the rules'
 *   checkpoint-create shape (counters 0, nthPoints 0, lastScore /
 *   bestScore if the game has a running score, no outcome) or, when
 *   the doc exists, merges ONLY lastScore / bestScore /
 *   prevBestScore / bestStreak / lastPlayedAt (the rules' checkpoint
 *   update shape). Running totals are finalised at finish, so a
 *   checkpoint can never double-count a play or grant points.
 *
 * FAILURE RULE — a Firestore/auth/CDN error must NEVER break or block
 * the game. Everything is wrapped; failures log to console only and the
 * result stays in the local queue for a later flush.
 *
 * FIREBASE CONFIG — public web config for project nth-star (NOT a
 * secret; same values as online.js / lib/firebase-config.js). The
 * apiKey is read, in order, from: an existing Firebase app's options,
 * window.NTHSTAR_FIREBASE_CONFIG, then the EMBEDDED_API_KEY constant
 * below. (The GitHub connector redacts the apiKey value in file reads,
 * so it could not be copied into this file programmatically — see the
 * pilot report. Until it is set, the SDK runs in local-only mode:
 * queue + events work, cloud writes are skipped with one console line.)
 * ========================================================================== */
(function (root) {
  'use strict';

  var VERSION = '1.4.0';
  var QUEUE_KEY = 'nthstar_pending_scores_v1';
  var CHECKPOINT_MS = 30 * 1000;
  var FIREBASE_CDN_VERSION = '11.0.2';
  var FIREBASE_CDN_BASE = 'https://www.gstatic.com/firebasejs/' + FIREBASE_CDN_VERSION + '/';

  var SCORECAPS = {
    'simp-math': 100
    // nitton: no numeric score — wins only, no score bonus.
  };

  var EMBEDDED_API_KEY = 'AIzaSyD3L5wAFcNTxRdTMrJoYbn2ZmCK2QwavI4'; // see FIREBASE CONFIG note in the header.

  function firebaseConfig() {
    var page = (root && root.NTHSTAR_FIREBASE_CONFIG) || {};
    return {
      apiKey: page.apiKey || EMBEDDED_API_KEY,
      authDomain: page.authDomain || 'nth-star.firebaseapp.com',
      projectId: page.projectId || 'nth-star',
      storageBucket: page.storageBucket || 'nth-star.firebasestorage.app',
      messagingSenderId: page.messagingSenderId || '66674833155',
      appId: page.appId || '1:66674833155:web:3c56585d0db712f61b1b36'
    };
  }

  function log() {
    try { console.log.apply(console, ['[NTHScores]'].concat([].slice.call(arguments))); } catch (e) {}
  }
  function warn() {
    try { console.warn.apply(console, ['[NTHScores]'].concat([].slice.call(arguments))); } catch (e) {}
  }

  /* ---------------- NTH Points (spec Section 5) — pure, testable ------- */
  // ctx: { outcome, difficulty, score, gameId,
  //        isFirstEverGame (no playerGames doc yet),
  //        playedThisGameToday (existing doc's lastPlayedAt is today) }
  function calcPoints(ctx) {
    var outcome = ctx.outcome;
    var pts = 0;
    if (ctx.isFirstEverGame) pts += 10;              // discovery bonus
    if (!ctx.playedThisGameToday) pts += 10;         // play, once/day/game
    if (outcome === 'abandoned') return pts;         // play points only
    pts += 20;                                       // complete / finish
    if (outcome === 'win') {
      pts += ctx.difficulty === 'hard' ? 150
           : ctx.difficulty === 'medium' ? 100 : 50;
    } else if (outcome === 'draw') {
      pts += 25;
    }
    var cap = SCORECAPS[ctx.gameId];
    if (cap && typeof ctx.score === 'number' && isFinite(ctx.score)) {
      var ratio = Math.max(0, Math.min(1, ctx.score / cap));
      pts += Math.round(50 * ratio);                 // score bonus 0–50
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

  /* ---------------- Firebase (lazy, compat, like online.js) ------------ */
  var fbPromise = null, fbSafe = null, fb = null; // fb = { auth, db, user }
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = function () { reject(new Error('load failed: ' + src)); };
      document.head.appendChild(s);
    });
  }
  function ensureFirebase() {
    if (fbSafe) return fbSafe; // always the never-rejecting promise (below)
    fbPromise = (function () {
      try {
        var existing = null;
        if (root.firebase && root.firebase.apps && root.firebase.apps.length) {
          existing = root.firebase.app();
        }
        var chain = Promise.resolve();
        if (!root.firebase || !root.firebase.firestore) {
          chain = chain
            .then(function () { return loadScript(FIREBASE_CDN_BASE + 'firebase-app-compat.js'); })
            .then(function () { return loadScript(FIREBASE_CDN_BASE + 'firebase-auth-compat.js'); })
            .then(function () { return loadScript(FIREBASE_CDN_BASE + 'firebase-firestore-compat.js'); });
        }
        return chain.then(function () {
          var app = existing;
          if (!app) {
            var cfg = firebaseConfig();
            if (!cfg.apiKey) {
              log('no apiKey available (see header note) — local-only mode.');
              return null;
            }
            // Default app, exactly like online.js — auth state and
            // pending-redirect processing are per-app, so the SDK
            // must not strand its sign-in on a named side app.
            app = root.firebase.initializeApp(cfg);
          }
          fb = { auth: app.auth(), db: app.firestore(), user: null };
          // v1.2.0: drain any pending redirect sign-in result BEFORE
          // init is treated as resolved — mirrors the end of
          // online.js's ensureFirebase(). A mobile (or fallback)
          // redirect return lands here; the auth listener below then
          // fires with the drained user, so the chip hides and the
          // queue flushes. The SDK calls ensureFirebase() at boot,
          // so every redirect return is drained automatically.
          return Promise.resolve()
            .then(function () { return fb.auth.getRedirectResult(); })
            .catch(function () { return null; })
            .then(function () {
              return new Promise(function (resolve) {
            var done = false;
            fb.auth.onAuthStateChanged(function (user) {
              fb.user = user || null;
              if (user) {
                hideChip();
                // v1.3.0: warm the aggregate cache for the live
                // session's game, so a later pagehide finish can be
                // built without reads (see the cache below).
                if (typeof session !== 'undefined' && session && !session.finished) {
                  refreshAggregateCache(session.gameId);
                }
                flushQueue();
              } else {
                aggCache = null;
              }
              if (!done) { done = true; resolve(fb); }
            }, function (err) { warn('auth listener failed', err); if (!done) { done = true; resolve(fb); } });
            setTimeout(function () { if (!done) { done = true; resolve(fb); } }, 4000);
              });
            });
        });
      } catch (e) { warn('firebase init failed', e); return Promise.resolve(null); }
    })();
    // Memoise the CAUGHT promise: callers attach .then() without .catch(),
    // so handing out the raw promise would leak an unhandled rejection
    // whenever Firebase/CDN loading fails.
    fbSafe = fbPromise.catch(function (e) { warn('firebase unavailable', e); return null; });
    return fbSafe;
  }

  /* ---------------- aggregate cache (v1.3.0) --------------------------- */
  // writeFinish needs the CURRENT players / playerGames /
  // globalLeaderboard values to compute the new totals. Reading them
  // with 3 GETs is fine mid-game, but on pagehide those reads race
  // page teardown and the batch behind them usually never fires —
  // the v1.2.0 leave-mid-game save depended on exactly that chain.
  // So the SDK caches the aggregates: read at session start / on
  // sign-in, refreshed after every successful write of its own.
  // Cache values keep client Dates where the wire value is a server
  // timestamp — only the SDK's own maths (isToday, bests, counters)
  // reads them, never the wire. A cold cache falls back to GETs.
  var aggCache = null; // { uid, playersKnown, players, globalKnown, global, pgKnown:{}, pg:{} }

  function cacheFor(uid) {
    if (!aggCache || aggCache.uid !== uid) {
      aggCache = { uid: uid, playersKnown: false, players: null, globalKnown: false, global: null, pgKnown: {}, pg: {} };
    }
    return aggCache;
  }
  function cacheSnap(f, gameId) {
    var c = cacheFor(f.user.uid);
    if (c.playersKnown && c.globalKnown && c.pgKnown[gameId]) {
      return { pg: c.pg[gameId], pl: c.players, gl: c.global };
    }
    return null;
  }
  function cacheStore(gameId, pg, pl, gl) {
    var c = cacheFor(fb.user.uid);
    if (gameId) { c.pg[gameId] = pg; c.pgKnown[gameId] = true; }
    if (arguments.length > 2) { c.players = pl; c.playersKnown = true; }
    if (arguments.length > 3) { c.global = gl; c.globalKnown = true; }
  }
  // Copy a just-written doc into the cache: the wire doc carries
  // serverTimestamp sentinels in its timestamp fields; the cache
  // wants a Date there so isToday() sees the write as "today".
  function cacheVersionOf(doc) {
    var out = {}, k, v;
    for (k in doc) {
      v = doc[k];
      out[k] = (v && typeof v === 'object' && typeof v.toDate !== 'function'
        && (k === 'firstPlayedAt' || k === 'lastPlayedAt' || k === 'updatedAt'))
        ? new Date() : v;
    }
    return out;
  }
  function refreshAggregateCache(gameId) {
    return ensureFirebase().then(function (f) {
      if (!f || !f.user) return false;
      var uid = f.user.uid, db = f.db;
      var jobs = [
        db.collection('players').doc(uid).get(),
        db.collection('globalLeaderboard').doc(uid).get()
      ];
      if (gameId) jobs.push(db.collection('playerGames').doc(uid + '_' + gameId).get());
      return Promise.all(jobs).then(function (snaps) {
        cacheStore(gameId,
          gameId ? (snaps[2].exists ? snaps[2].data() : null) : undefined,
          snaps[0].exists ? snaps[0].data() : null,
          snaps[1].exists ? snaps[1].data() : null);
        return true;
      });
    }).catch(function (e) { warn('aggregate cache refresh failed', e); return false; });
  }
  // The playerGames doc for a game, from cache when known, else one GET.
  function getPgState(f, gameId) {
    var c = cacheFor(f.user.uid);
    if (c.pgKnown[gameId]) return Promise.resolve(c.pg[gameId]);
    return f.db.collection('playerGames').doc(f.user.uid + '_' + gameId).get()
      .then(function (snap) {
        var pg = snap.exists ? snap.data() : null;
        cacheStore(gameId, pg);
        return pg;
      });
  }

  /* ---------------- aggregate write (one finish = one batch) ----------- */
  function isToday(ts) {
    if (!ts) return false;
    var d = (typeof ts.toDate === 'function') ? ts.toDate() : new Date(ts);
    var n = new Date();
    return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  }

  function writeFinish(entry) {
    return ensureFirebase().then(function (f) {
      if (!f || !f.user) return false; // signed out / local-only: stay queued
      var uid = f.user.uid;
      var db = f.db;
      var pgRef = db.collection('playerGames').doc(uid + '_' + entry.gameId);
      var pRef = db.collection('players').doc(uid);
      var gRef = db.collection('globalLeaderboard').doc(uid);
      var cached = cacheSnap(f, entry.gameId);
      // v1.4.0: the Factory stamp. Read siteConfig/factory ONCE per
      // finish (public read — every visitor's homepage reads the
      // same doc) and resolve whether THIS game was in Factory when
      // the result was earned. The types map is keyed by catalog
      // slug; the one slug/gameId split is domino-pull (slug) vs
      // dowiuo (gameId). Fail-open: any error or a missing doc/map
      // stamps false with a note, exactly like lib/game-types.js
      // treating an absent map as all Play. Advisory only — the
      // stamp never blocks or alters the write itself.
      var factorySlug = entry.gameId === 'dowiuo' ? 'domino-pull' : entry.gameId;
      var stampPromise = db.doc('siteConfig/factory').get()
        .then(function (snap) {
          var types = snap.exists ? (snap.data() || {}).types : null;
          return !!(types && types[factorySlug] === 'factory');
        })
        .catch(function (e) {
          warn('factory stamp read failed — stamping factoryAtPost:false (fail-open)', e);
          return false;
        });
      var reads = cached
        ? Promise.resolve([cached.pg, cached.pl, cached.gl])
        : Promise.all([pgRef.get(), pRef.get(), gRef.get()]).then(function (snaps) {
            var got = [
              snaps[0].exists ? snaps[0].data() : null,
              snaps[1].exists ? snaps[1].data() : null,
              snaps[2].exists ? snaps[2].data() : null
            ];
            cacheStore(entry.gameId, got[0], got[1], got[2]);
            return got;
          });
      return Promise.all([reads, stampPromise]).then(function (pair) {
        var vals = pair[0];
        var factoryAtPost = pair[1];
        var pg = vals[0];
        var pl = vals[1];
        // A checkpoint sync may have created the playerGames doc already;
        // "first ever" means no FINISHED play is recorded on it yet.
        var isFirst = !(pg && (pg.plays || 0) > 0);
        var points = calcPoints({
          outcome: entry.outcome,
          difficulty: entry.difficulty,
          score: entry.score,
          gameId: entry.gameId,
          isFirstEverGame: isFirst,
          playedThisGameToday: !!(pg && isToday(pg.lastPlayedAt))
        });
        var F = root.firebase.firestore.FieldValue;
        var now = F.serverTimestamp();
        var isWin = entry.outcome === 'win';
        var hasScore = typeof entry.score === 'number' && isFinite(entry.score);
        var prevBest = (pg && typeof pg.bestScore === 'number') ? pg.bestScore : null;
        var newBest = prevBest;
        var prevBestScoreField = pg ? (pg.prevBestScore != null ? pg.prevBestScore : null) : null;
        if (hasScore) {
          if (prevBest === null || entry.score > prevBest) { // D2: abandoned included
            prevBestScoreField = prevBest;
            newBest = entry.score;
          }
        }
        // v1.3.0 rule-valid payload: the published playerGames rules
        // treat bestScore / prevBestScore / lastScore as OPTIONAL but,
        // when present, require numbers under the game's cap — an
        // explicit null fails the check and denies the whole batch.
        // So null score fields are OMITTED, never written as null.
        // The session's stats are likewise NOT written: v1.2.0 sent
        // them as `lastStats`, a field outside the rules' 18-field
        // set, which denied every finish that carried stats. Stats
        // live on in the local queue entry only.
        var pgDoc = {
          uid: uid, gameId: entry.gameId,
          plays: (pg ? pg.plays || 0 : 0) + 1,
          wins: (pg ? pg.wins || 0 : 0) + (isWin ? 1 : 0),
          losses: (pg ? pg.losses || 0 : 0) + (entry.outcome === 'loss' ? 1 : 0),
          draws: (pg ? pg.draws || 0 : 0) + (entry.outcome === 'draw' ? 1 : 0),
          completed: (pg ? pg.completed || 0 : 0) + (entry.outcome === 'completed' ? 1 : 0),
          abandoned: (pg ? pg.abandoned || 0 : 0) + (entry.outcome === 'abandoned' ? 1 : 0),
          totalScore: (pg ? pg.totalScore || 0 : 0) + (hasScore ? entry.score : 0),
          lastOutcome: entry.outcome,
          lastDifficulty: entry.difficulty || null,
          nthPoints: (pg ? pg.nthPoints || 0 : 0) + points,
          lastPlayedAt: now,
          factoryAtPost: factoryAtPost
        };
        if (newBest !== null) pgDoc.bestScore = newBest;
        if (prevBestScoreField !== null) pgDoc.prevBestScore = prevBestScoreField;
        if (hasScore) pgDoc.lastScore = entry.score;
        if (!pg) pgDoc.firstPlayedAt = now;
        if (entry.stats && typeof entry.stats.streak === 'number') {
          pgDoc.bestStreak = Math.max(pg ? pg.bestStreak || 0 : 0, entry.stats.streak);
        }
        var gamesPlayedCount = (pl ? pl.gamesPlayedCount || 0 : 0) + (isFirst ? 1 : 0);
        var pDoc = {
          displayName: f.user.displayName || null,
          photoURL: f.user.photoURL || null,
          nthPoints: (pl ? pl.nthPoints || 0 : 0) + points,
          totalPlays: (pl ? pl.totalPlays || 0 : 0) + 1,
          totalWins: (pl ? pl.totalWins || 0 : 0) + (isWin ? 1 : 0),
          gamesPlayedCount: gamesPlayedCount,
          lastPlayedAt: now, updatedAt: now
        };
        var gDoc = {
          displayName: f.user.displayName || null,
          photoURL: f.user.photoURL || null,
          nthPoints: pDoc.nthPoints,
          gamesPlayedCount: gamesPlayedCount,
          totalWins: pDoc.totalWins,
          updatedAt: now
        };
        var batch = db.batch();
        batch.set(pgRef, pgDoc, { merge: true });
        batch.set(pRef, pDoc, { merge: true });
        batch.set(gRef, gDoc, { merge: true });
        return batch.commit().then(function () {
          // Refresh the cache from what we just wrote (merged over
          // the pre-write state), so the next write in this page —
          // including a pagehide finish — needs no reads.
          var pgAfter = {}, k;
          if (pg) for (k in pg) pgAfter[k] = pg[k];
          var pgWritten = cacheVersionOf(pgDoc);
          for (k in pgWritten) pgAfter[k] = pgWritten[k];
          cacheStore(entry.gameId, pgAfter, cacheVersionOf(pDoc), cacheVersionOf(gDoc));
          if (newBest !== null && prevBest !== null && newBest > prevBest) {
            fire('nthstar-scores-new-best', { gameId: entry.gameId, bestScore: newBest, prevBestScore: prevBest });
          }
          fire('nthstar-scores-saved', { gameId: entry.gameId, outcome: entry.outcome, points: points });
          return true;
        });
      });
    }).catch(function (e) { warn('finish write failed (stays queued)', e); return false; });
  }

  // v1.3.0: checkpoints speak the published rules' own checkpoint
  // language. The rules were designed for exactly two checkpoint
  // writes (see FIRESTORE-SCORES-RULES.md, playerGames operations):
  //   - CREATE (doc absent): the finish create's field set with
  //     counters 0 and nthPoints 0 — { uid, gameId, plays: 0,
  //     nthPoints: 0, firstPlayedAt, lastPlayedAt } plus lastScore /
  //     bestScore when the game has a running score and bestStreak
  //     when it tracks one. No outcome, no points: a checkpoint can
  //     never fake a play.
  //   - UPDATE (doc present): the rules' checkpoint update shape —
  //     only lastScore / bestScore / prevBestScore / bestStreak /
  //     lastPlayedAt may change. A beaten best is recorded as it
  //     happens (D2), with prevBestScore set in the same write,
  //     exactly as the rules' nthScoreBestOk requires.
  // v1.2.0 instead merged { lastCheckpointScore, lastCheckpointAt },
  // fields that exist in NO rule branch — every checkpoint was
  // denied. Progress-only checkpoints (score null, e.g. Simp Math)
  // send just the timestamps (plus bestStreak if tracked).
  function writeCheckpoint(entry) {
    return ensureFirebase().then(function (f) {
      if (!f || !f.user) return false;
      var uid = f.user.uid;
      var ref = f.db.collection('playerGames').doc(uid + '_' + entry.gameId);
      return getPgState(f, entry.gameId).then(function (pg) {
        var F = root.firebase.firestore.FieldValue;
        var now = F.serverTimestamp();
        var hasScore = typeof entry.score === 'number' && isFinite(entry.score);
        var streak = (entry.stats && typeof entry.stats.streak === 'number' && isFinite(entry.stats.streak))
          ? entry.stats.streak : null;
        var payload;
        if (!pg) {
          payload = {
            uid: uid, gameId: entry.gameId,
            plays: 0, nthPoints: 0,
            firstPlayedAt: now, lastPlayedAt: now
          };
          if (hasScore) { payload.lastScore = entry.score; payload.bestScore = entry.score; }
          if (streak !== null) payload.bestStreak = streak;
        } else {
          payload = { lastPlayedAt: now };
          if (hasScore) {
            payload.lastScore = entry.score;
            var oldBest = (typeof pg.bestScore === 'number') ? pg.bestScore : null;
            if (oldBest === null || entry.score > oldBest) {
              payload.bestScore = entry.score;
              if (oldBest !== null) payload.prevBestScore = oldBest;
            }
          }
          if (streak !== null && streak > (pg.bestStreak || 0)) payload.bestStreak = streak;
        }
        return ref.set(payload, { merge: true }).then(function () {
          var after = {}, k;
          if (pg) for (k in pg) after[k] = pg[k];
          var written = cacheVersionOf(payload);
          for (k in written) after[k] = written[k];
          cacheStore(entry.gameId, after);
          return true;
        });
      });
    }).catch(function (e) { warn('checkpoint sync failed', e); return false; });
  }

  var flushing = false;
  function flushQueue() {
    if (flushing) return Promise.resolve(false);
    flushing = true;
    var q = loadQueue().filter(function (e) { return e.kind === 'finish' && e.mode !== 'same-device'; });
    var chain = Promise.resolve(true);
    q.forEach(function (entry) {
      chain = chain.then(function () {
        return writeFinish(entry).then(function (ok) { if (ok) queueRemove(entry.sessionId); return ok; });
      });
    });
    return chain.then(function (v) { flushing = false; return v; },
                      function (e) { flushing = false; warn('flush failed', e); return false; });
  }

  function fire(name, detail) {
    try { root.dispatchEvent(new root.CustomEvent(name, { detail: detail })); } catch (e) {}
  }

  /* ---------------- sign-in chip (v1.1.0) ------------------------------ */
  // Hub sign-in does not cross origins, and some games (e.g. Simp Math)
  // have no sign-in UI of their own — so on a top-level page the SDK
  // offers sign-in itself: a small dismissible pill, bottom-right.
  // Tapping it starts Google sign-in on THIS origin via signIn(),
  // which since v1.2.0 mirrors online.js exactly (popup on desktop,
  // redirect on mobile, result drained on return — see signIn).
  // Scores queued while signed out flush as soon as the auth listener
  // sees the signed-in user (see ensureFirebase). Embedded pages
  // (iframes) never show the chip and never start a sign-in — the top
  // page owns sign-in there.
  var chipEl = null, chipDismissed = false, chipPending = false;

  function isEmbedded() {
    try { return root !== root.top; } catch (e) { return true; }
  }

  function hideChip() {
    try { if (chipEl && chipEl.parentNode) chipEl.parentNode.removeChild(chipEl); } catch (e) {}
    chipEl = null;
  }

  function showChip() {
    try {
      if (chipEl || chipDismissed || isEmbedded()) return;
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
      var main = document.createElement('button');
      main.type = 'button';
      main.textContent = 'Sign in to save your score';
      main.setAttribute('style', 'background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:4px 2px;');
      main.addEventListener('click', function () { signIn(); });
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

  /* ---------------- sign-in (v1.2.0 — mirrors online.js) --------------- */
  // v1.1.0 used signInWithRedirect on every platform and never called
  // getRedirectResult(): the Google round trip completed, but on
  // return the sign-in never landed (modern browsers partition the
  // cross-site storage the passive listener path relies on), so the
  // chip stayed up and scores never wrote. online.js hit the same
  // failure in production and fixed it on 2026-11-22; this is that
  // exact flow, adapted to the SDK's boolean/silent-failure shape:
  //   - desktop: signInWithPopup — the credential returns by direct
  //     postMessage to this window, no third-party storage read;
  //   - mobile browsers: signInWithRedirect (iOS/Android popups can
  //     open and never settle), with a sessionStorage marker set
  //     first; the result is collected by the getRedirectResult()
  //     drain in ensureFirebase() when the page comes back;
  //   - popup blocked / not supported: fall back to redirect;
  //   - popup closed by the player: a clean cancel (resolves false);
  //   - the whole attempt races a 30s timeout, like online.js, so a
  //     sign-in can never hang silently.
  var SIGNIN_TIMEOUT_MS = 30000;
  var REDIRECT_SIGNIN_KEY = 'nthstar_scores_signin_redirect';

  function isMobileRedirectBrowser() {
    try {
      var nav = (typeof navigator !== 'undefined') ? navigator : {};
      var ua = nav.userAgent || '';
      var platform = nav.platform || '';
      var touch = nav.maxTouchPoints || 0;
      if (/iPhone|iPad|iPod/i.test(ua)) return true;
      if (platform === 'MacIntel' && touch > 1) return true; // iPadOS 13+ reports as Mac
      if (/Android/i.test(ua) && /Mobile/i.test(ua)) return true;
    } catch (e) { /* fall through to the popup path */ }
    return false;
  }

  function markRedirectSignIn() {
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(REDIRECT_SIGNIN_KEY, '1');
    } catch (e) { /* marker is best-effort; the boot drain still collects the result */ }
  }

  function withSignInTimeout(promise) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        resolve({ timedOut: true });
      }, SIGNIN_TIMEOUT_MS);
      promise.then(function (value) {
        if (done) return; done = true; clearTimeout(timer); resolve(value);
      }, function (err) {
        if (done) return; done = true; clearTimeout(timer); reject(err);
      });
    });
  }

  function signIn() {
    try {
      if (isEmbedded()) { log('sign-in skipped — embedded page'); return Promise.resolve(false); }
      return ensureFirebase().then(function (f) {
        if (!f || !f.auth) { warn('sign-in unavailable — firebase not ready'); return false; }
        if (f.user) return true;
        var provider = new root.firebase.auth.GoogleAuthProvider();
        var attempt;
        if (isMobileRedirectBrowser()) {
          // Redirect-first on mobile: no popup to hang. The result
          // lands via the getRedirectResult() drain after the page
          // reloads, and the auth listener picks the session up.
          markRedirectSignIn();
          attempt = f.auth.signInWithRedirect(provider).then(function () { return true; })
            .catch(function (err) {
              var code = (err && err.code) || '';
              if (code === 'auth/operation-not-supported' ||
                  code === 'auth/operation-not-allowed' ||
                  code === 'auth/operation-not-supported-in-this-environment') {
                return f.auth.signInWithPopup(provider).then(function () { return true; });
              }
              throw err;
            });
        } else {
          attempt = f.auth.signInWithPopup(provider).then(function () { return true; })
            .catch(function (err) {
              var code = (err && err.code) || '';
              if (code === 'auth/popup-closed-by-user' ||
                  code === 'auth/cancelled-popup-request' ||
                  code === 'auth/user-cancelled') {
                return false; // clean cancel, like online.js {cancelled:true}
              }
              if (code === 'auth/popup-blocked' ||
                  code === 'auth/operation-not-supported' ||
                  code === 'auth/operation-not-allowed' ||
                  code === 'auth/operation-not-supported-in-this-environment') {
                // Fall back to redirect; the result lands via the
                // getRedirectResult() drain on return.
                markRedirectSignIn();
                return f.auth.signInWithRedirect(provider).then(function () { return true; });
              }
              throw err;
            });
        }
        return withSignInTimeout(attempt).then(function (r) {
          if (r && r.timedOut) { warn('sign-in timed out'); return false; }
          return r;
        });
      }).catch(function (e) { warn('sign-in failed', e); return false; });
    } catch (e) { warn('sign-in failed', e); return Promise.resolve(false); }
  }

  /* ---------------- session -------------------------------------------- */
  var session = null; // { sessionId, gameId, mode, difficulty, startedAt, lastCheckpointAt, score, stats, finished, onAuthNeeded, authNudged, abandonedQueued, abandonedWritten, syncTimer }

  // Session sync timer (v1.3.0): while a session is active, sync the
  // latest checkpoint state every CHECKPOINT_MS. Uses setInterval
  // where available, else a re-arming setTimeout (older embeds and
  // the headless QA sandbox have no setInterval).
  function everyMs(ms, fn) {
    if (typeof root.setInterval === 'function') {
      return { iv: true, id: root.setInterval(fn, ms), stopped: false };
    }
    var h = { iv: false, id: null, stopped: false };
    var arm = function () {
      if (h.stopped) return;
      h.id = setTimeout(function () { fn(); arm(); }, ms);
    };
    arm();
    return h;
  }
  function stopEvery(h) {
    if (!h) return;
    h.stopped = true;
    try {
      if (h.iv) root.clearInterval(h.id);
      else clearTimeout(h.id);
    } catch (e) {}
  }
  function startSyncTimer() {
    stopSyncTimer();
    if (!session) return;
    session.syncTimer = everyMs(CHECKPOINT_MS, function () {
      try {
        if (!session || session.finished || session.mode === 'same-device') return;
        if (!fb || !fb.user) return; // signed out: nothing to sync to
        session.lastCheckpointAt = Date.now();
        writeCheckpoint(entryFromSession('checkpoint'));
      } catch (e) { warn('session sync failed', e); }
    });
  }
  function stopSyncTimer() {
    if (session && session.syncTimer) { stopEvery(session.syncTimer); session.syncTimer = null; }
  }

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
      if (session && !session.finished) finaliseAbandoned(true, true); // new game supersedes
      session = {
        sessionId: newSessionId(), gameId: String(gameId),
        mode: normaliseMode(opts.mode), difficulty: opts.difficulty || null,
        startedAt: Date.now(), lastCheckpointAt: 0, score: null, stats: null,
        finished: false, outcome: null, finishedAt: null,
        onAuthNeeded: (typeof opts.onAuthNeeded === 'function') ? opts.onAuthNeeded : null,
        authNudged: false, abandonedQueued: false, abandonedWritten: false,
        syncTimer: null
      };
      queueUpsert(entryFromSession('checkpoint'));
      startSyncTimer();
      ensureFirebase().then(function (f) {
        if (session && !session.authNudged && (!f || !f.user)) {
          session.authNudged = true;
          fire('nthstar-scores-auth-needed', { gameId: session.gameId });
          if (session.onAuthNeeded) { try { session.onAuthNeeded(session.gameId); } catch (e) {} }
          showChip();
        }
        // v1.3.0: warm the aggregate cache for this game so the
        // finish write (above all a pagehide finish) needs no GETs.
        if (f && f.user && session) refreshAggregateCache(session.gameId);
        flushQueue();
      });
      return session.sessionId;
    } catch (e) { warn('start failed', e); return null; }
  }

  // A session whose abandoned write already LANDED (tab hidden, then
  // the player came back) must not count twice: the resumed play is a
  // new stint, so it continues under a fresh sessionId and its finish
  // records its own play. Called by checkpoint() and finish().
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
      var entry = entryFromSession('checkpoint');
      queueUpsert(entry);
      var nowMs = Date.now();
      // v1.3.0: the throttle window is stamped ONLY when a cloud
      // write is actually attempted with a signed-in user. v1.2.0
      // stamped it on the pre-sign-in attempt too, burning the 30s
      // window — after a mid-game sign-in nothing synced until the
      // next move at least 30s later (and idle time never synced
      // at all; the session timer above covers that now).
      if (session.mode !== 'same-device' && fb && fb.user
          && nowMs - session.lastCheckpointAt >= CHECKPOINT_MS) {
        session.lastCheckpointAt = nowMs;
        writeCheckpoint(entry);
      }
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
      stopSyncTimer();
      var entry = entryFromSession('finish');
      queueUpsert(entry);
      if (session.mode === 'same-device') { queueRemove(session.sessionId); return Promise.resolve(false); } // D1
      return writeFinish(entry).then(function (ok) { if (ok) queueRemove(entry.sessionId); return ok; });
    } catch (e) { warn('finish failed', e); return Promise.resolve(false); }
  }

  // Queue the abandoned finish entry synchronously (the durable
  // record — localStorage survives teardown even when the network
  // write cannot), then, when attemptCloud is set, try the cloud
  // write immediately. hard=true (pagehide / superseded by a new
  // game): the session is over. hard=false (tab hidden): the write
  // is attempted — with the aggregate cache it is a single batch,
  // no GETs — but the session stays revivable: if the write lands
  // and the player resumes, reviveIfAbandonedWritten() gives the
  // resumed stint a fresh sessionId so nothing double-counts; if
  // the write fails, the queued entry is overwritten by the next
  // checkpoint/finish as before, so a tab switch can never kill
  // a game either.
  function finaliseAbandoned(attemptCloud, hard) {
    try {
      if (!session || session.finished) return;
      if (session.abandonedQueued || session.abandonedWritten) return; // this stint already finalised
      session.outcome = 'abandoned';
      session.finishedAt = Date.now();
      var entry = entryFromSession('finish');
      queueUpsert(entry);
      if (session.mode === 'same-device') {
        queueRemove(session.sessionId);
        if (hard) { session.finished = true; stopSyncTimer(); }
        else session.abandonedQueued = true;
        return;
      }
      if (!attemptCloud) { session.abandonedQueued = true; return; }
      if (hard) { session.finished = true; stopSyncTimer(); }
      else session.abandonedQueued = true;
      var sid = session.sessionId;
      writeFinish(entry).then(function (ok) {
        if (!ok) return;
        queueRemove(sid);
        if (session && session.sessionId === sid && !session.finished) {
          session.abandonedWritten = true;
        }
      });
    } catch (e) { warn('abandoned finalise failed', e); }
  }

  /* ---------------- leave handlers + boot flush ------------------------ */
  try {
    root.addEventListener('pagehide', function () { if (session && !session.finished) finaliseAbandoned(true, true); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && session && !session.finished) finaliseAbandoned(true, false);
    });
    // Flush anything queued by earlier visits once Firebase/auth is ready.
    ensureFirebase().then(function (f) { if (f && f.user) flushQueue(); });
  } catch (e) { warn('boot failed', e); }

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
        signedIn: !!(fb && fb.user),
        user: fb && fb.user ? { uid: fb.user.uid, displayName: fb.user.displayName || null } : null,
        session: session ? { gameId: session.gameId, mode: session.mode, finished: session.finished } : null,
        queueLength: loadQueue().length,
        firebaseReady: !!fb
      };
    },
    _calcPoints: calcPoints
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.NTHScores = api;
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this));
