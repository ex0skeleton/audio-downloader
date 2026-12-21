// Passive MAIN-world hook to catch audio URLs constructed via `new Audio(url)`
// or assigned to media elements even before the user presses Play.
(() => {
  'use strict';
  if (window.__audioCatcherHooked) return;
  window.__audioCatcherHooked = true;

  const AUDIO_EXT_RE = /\.(mp3|wav|m4a|ogg|flac|aac|opus|wma|aiff?|weba|mp4a)(?:[?#]|$)/i;

  function emit(rawUrl, source) {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    const trimmed = rawUrl.trim();
    if (!trimmed || /^(data:|blob:|javascript:)/i.test(trimmed)) return;
    try {
      const abs = new URL(trimmed, location.href).href;
      if (source === 'js-audio' || source === 'media-src' || AUDIO_EXT_RE.test(abs)) {
        window.postMessage(
          { __audioCatcher: true, url: abs, source },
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
    window.fetch = function (input, init) {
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
