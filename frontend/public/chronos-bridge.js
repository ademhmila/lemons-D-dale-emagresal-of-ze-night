/**
 * CHRONOS 2046 — Atari Arcade Bridge SDK (MIT)
 * Connects any Vercel-hosted game inside an <iframe> to the 3D Museum Squad & Leaderboard.
 */
(function () {
  if (typeof window === 'undefined') return;

  const listeners = new Set();
  const eventListeners = new Set();

  let squadState = {
    connected: false,
    slug: null,
    locale: 'fr',
    theme: 'dark',
    localPlayer: null,
    peers: [],
    scores: [],
  };

  window.addEventListener('message', function (ev) {
    const msg = ev && ev.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'chronos:squad_state') {
      squadState = {
        connected: Boolean(msg.connected),
        slug: typeof msg.slug === 'string' ? msg.slug : null,
        locale: typeof msg.locale === 'string' ? msg.locale : 'fr',
        theme: msg.theme === 'light' ? 'light' : 'dark',
        localPlayer: msg.localPlayer || null,
        peers: Array.isArray(msg.peers) ? msg.peers : [],
        scores: Array.isArray(msg.scores) ? msg.scores : [],
      };
      listeners.forEach(function (cb) {
        try {
          cb(squadState);
        } catch (err) {
          console.error('[ChronosAtari] listener error:', err);
        }
      });
    } else if (msg.type === 'chronos:defi_event') {
      eventListeners.forEach(function (cb) {
        try {
          cb(msg);
        } catch (err) {
          console.error('[ChronosAtari] event listener error:', err);
        }
      });
    }
  });

  function postToMuseum(payload) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(payload, '*');
    }
  }

  window.ChronosAtari = {
    isEmbedded: function () {
      return window.parent !== window;
    },
    getSquad: function () {
      return squadState;
    },
    onSquadUpdate: function (cb) {
      if (typeof cb !== 'function') return function () {};
      listeners.add(cb);
      cb(squadState);
      return function () {
        listeners.delete(cb);
      };
    },
    onSquadEvent: function (cb) {
      if (typeof cb !== 'function') return function () {};
      eventListeners.add(cb);
      return function () {
        eventListeners.delete(cb);
      };
    },
    submitScore: function (score) {
      var clean = Math.max(0, Math.min(999999, Math.round(Number(score) || 0)));
      postToMuseum({ type: 'chronos:defi_score', score: clean });
    },
    emitEvent: function (eventType, payload) {
      postToMuseum({
        type: 'chronos:defi_event',
        eventType: String(eventType || 'sync').slice(0, 32),
        payload: payload && typeof payload === 'object' ? payload : {},
      });
    },
    exitArcade: function () {
      postToMuseum({ type: 'chronos:arcade_exit' });
    },
  };
})();
