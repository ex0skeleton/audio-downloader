// Passive MAIN-world hook to catch audio URLs constructed via `new Audio(url)`
// or assigned to media elements even before the user presses Play.
(() => {
  'use strict';
  if (window.__audioCatcherHooked) return;
  window.__audioCatcherHooked = true;

  const AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|flac|aac|opus|wma|aiff?|weba|mp4a)(?:[?#]|$)/i;
  const JUNK_LABELS = new Set([
    'play', 'pause', 'stop', 'mute', 'unmute', 'download', 'save', 'listen',
    'audio', 'sound', 'sounds', 'music', 'track', 'song', 'fx', 'sfx', 'click',
    'open', 'close', 'share', 'copy', 'link', 'preview', 'more', 'menu', 'button',
  ]);

  let lastClickedLabel = '';
  let lastClickedAt = 0;

  function cleanLabel(text) {
    const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length < 2 || cleaned.length > 100) return '';
    if (JUNK_LABELS.has(cleaned.toLowerCase())) return '';
    if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(cleaned) || /^\d+$/.test(cleaned)) return '';
    return cleaned;
  }

  function findRowLabel(el) {
    if (!el || !el.closest) return '';
    const container = el.closest(
      'tr, [role="row"], figure, article, li, [class*="track"], [class*="sound"], [class*="audio"], [class*="item"], [class*="card"]'
    );
    if (!container) return '';
    const preferred = container.querySelector(
      '[data-testid="audio-name"], [data-testid="track-title"], [data-testid="title"], [class*="track-title"], [class*="audio-name"], [class*="title"], [class*="name"], figcaption, h1, h2, h3, h4'
    );
    if (preferred) {
      const t = cleanLabel(preferred.textContent);
      if (t) return t;
    }
    return '';
  }

  // Track the most recently clicked audio row/card so unattached `new Audio(url)`
  // picks up the real human track title displayed in the UI.
  document.addEventListener(
    'click',
    (ev) => {
      const label = findRowLabel(ev.target);
      if (label) {
        lastClickedLabel = label;
        lastClickedAt = Date.now();
      }
    },
    true
  );

  function getActiveHint() {
    if (lastClickedLabel && Date.now() - lastClickedAt < 4000) {
      return lastClickedLabel;
    }
    // Check an active playing row in the DOM if present
    const pauseBtn = document.querySelector('button[aria-label="pause" i], [data-testid="PlayPauseButton"][aria-label="pause" i]');
    if (pauseBtn) {
      return findRowLabel(pauseBtn);
    }
    return '';
  }

  function emit(rawUrl, source) {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    const trimmed = rawUrl.trim();
    if (!trimmed || /^(data:|blob:|javascript:)/i.test(trimmed)) return;
    try {
      const abs = new URL(trimmed, location.href).href;
      if (source === 'js-audio' || source === 'media-src' || AUDIO_EXT_RE.test(abs)) {
        window.postMessage(
          {
            __audioCatcher: true,
            url: abs,
            source,
            labelHint: getActiveHint(),
          },
          '*'
        );
      }
    } catch {
      // ignore invalid URLs
    }
  }

  // Hook `new Audio(src)`
  const NativeAudio = window.Audio;
  if (typeof NativeAudio === 'function') {
    const WrappedAudio = function (src) {
      if (src) emit(String(src), 'js-audio');
      return arguments.length ? new NativeAudio(src) : new NativeAudio();
    };
    WrappedAudio.prototype = NativeAudio.prototype;
    Object.setPrototypeOf(WrappedAudio, NativeAudio);
    try {
      window.Audio = WrappedAudio;
    } catch {
      // read-only environment
    }
  }

  // Hook `HTMLMediaElement.prototype.src` setter
  const srcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  if (srcDesc && typeof srcDesc.set === 'function') {
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      configurable: true,
      enumerable: srcDesc.enumerable,
      get: srcDesc.get,
      set(val) {
        if (val) emit(String(val), 'media-src');
        return srcDesc.set.call(this, val);
      },
    });
  }

  // Hook `fetch()` passively (never alters request or response)
  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function (input) {
      try {
        const u = typeof input === 'string' ? input : input?.url;
        if (u && AUDIO_EXT_RE.test(String(u))) {
          emit(String(u), 'js-fetch');
        }
      } catch {
        // ignore
      }
      return nativeFetch.apply(this, arguments);
    };
  }
})();
