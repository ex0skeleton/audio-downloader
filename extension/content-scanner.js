(() => {
  'use strict';

  const AUDIO_EXTENSIONS = [
    'mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'opus', 'wma', 'aiff', 'aif', 'weba', 'mp4a',
  ];
  const AUDIO_EXT_SET = new Set(AUDIO_EXTENSIONS);
  const AUDIO_EXT_REGEX = new RegExp(`\\.(${AUDIO_EXTENSIONS.join('|')})(?:[?#][^"'\\s<>)]*)?$`, 'i');
  const ABS_AUDIO_REGEX = new RegExp(
    `https?:\\/\\/[^"'\\s<>\\\\)]+\\.(${AUDIO_EXTENSIONS.join('|')})(?:\\?[^"'\\s<>\\\\)]*)?`,
    'gi'
  );
  const REL_AUDIO_REGEX = new RegExp(
    `(?:["'(])((?:\\/\\/|\\/|\\.\\/|\\.\\.\\/|[a-zA-Z0-9_-]+\\/)[^"'\\s<>\\\\)]+\\.(${AUDIO_EXTENSIONS.join('|')})(?:\\?[^"'\\s<>\\\\)]*)?)`,
    'gi'
  );

  // Matches common human-readable title keys inside inline JSON / Next.js RSC payloads
  const JSON_TITLE_KEY_RE =
    /"(?:songName|sfxName|trackName|displayName|display_name|audioTitle|audioName|title|name|label)"\s*:\s*"([^"\\]{2,120})"/gi;

  const JUNK_LABELS = new Set([
    'play', 'pause', 'stop', 'mute', 'unmute', 'download', 'save', 'listen',
    'audio', 'sound', 'sounds', 'music', 'track', 'song', 'mp3', 'wav', 'm4a',
    'ogg', 'flac', 'aac', 'fx', 'sfx', 'click', 'open', 'close', 'share',
    'copy', 'link', 'preview', 'more', 'menu', 'button', 'btn', 'icon', 'play audio',
    'download audio', 'play sound', 'toggle', 'volume', 'replay',
  ]);

  const pageUrl = location.href;
  const reportedUrls = new Set();

  // Multi-pass unescape handles Next.js App Router double-escaped RSC payloads
  // e.g. self.__next_f.push([1, "{\"url\":\"https:\\/\\/cdn...aac\"}"])
  function decodeDeep(str) {
    let out = String(str || '');
    for (let pass = 0; pass < 2; pass++) {
      const next = out
        .replace(/\\u0026/gi, '&')
        .replace(/\\u003d/gi, '=')
        .replace(/\\u002f/gi, '/')
        .replace(/\\u0022/gi, '"')
        .replace(/\\\//g, '/')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\')
        .replace(/&amp;/gi, '&');
      if (next === out) break;
      out = next;
    }
    return out;
  }

  function getExt(urlString) {
    try {
      const m = new URL(urlString).pathname.match(/\.([a-z0-9]+)$/i);
      if (m && AUDIO_EXT_SET.has(m[1].toLowerCase())) return m[1].toLowerCase();
    } catch {
      // ignore
    }
    return '';
  }

  function isAudioType(t) {
    return Boolean(t && t.split(';')[0].trim().toLowerCase().startsWith('audio/'));
  }

  function cleanLabel(text) {
    const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length < 2 || cleaned.length > 100) return '';
    if (JUNK_LABELS.has(cleaned.toLowerCase())) return '';
    if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(cleaned) || /^\d+$/.test(cleaned)) return '';
    // Ignore URLs or bare filenames when looking for human labels
    if (/^https?:\/\//i.test(cleaned)) return '';
    return cleaned;
  }

  function extractJsonTitleNearUrl(text, matchIndex) {
    // Look within the closest surrounding object slice (up to ~700 chars before/after)
    const start = Math.max(0, matchIndex - 700);
    const end = Math.min(text.length, matchIndex + 700);
    // Narrow to the innermost {...} around the URL if braces exist
    const slice = text.slice(start, end);
    const relIdx = matchIndex - start;

    let bestTitle = '';
    let bestDist = Infinity;
    JSON_TITLE_KEY_RE.lastIndex = 0;
    let m;
    while ((m = JSON_TITLE_KEY_RE.exec(slice)) !== null) {
      const candidate = cleanLabel(m[1]);
      if (!candidate || AUDIO_EXT_REGEX.test(candidate)) continue;
      // Ignore obvious technical keys/URLs/slugs
      if (/^[a-z0-9_-]{32,}$/i.test(candidate) || candidate.includes('/')) continue;
      const dist = Math.abs(m.index - relIdx);
      // Prefer titles declared right before the URL inside the same JSON object
      const weightedDist = m.index < relIdx ? dist * 0.75 : dist;
      if (weightedDist < bestDist) {
        bestDist = weightedDist;
        bestTitle = candidate;
      }
    }
    return bestTitle;
  }

  function getContextLabel(el) {
    if (!el || !el.getAttribute) return '';
    for (const attr of ['data-title', 'data-track-name', 'data-track', 'data-name', 'download', 'title', 'aria-label']) {
      const val = cleanLabel(el.getAttribute(attr));
      if (val && !AUDIO_EXT_REGEX.test(val)) return val;
    }
    const text = cleanLabel(el.textContent);
    if (text) return text;
    const card = el.closest?.('tr, [role="row"], figure, article, li, [class*="track"], [class*="sound"], [class*="audio"], [class*="item"], [class*="card"]');
    if (card) {
      const heading = card.querySelector(
        '[data-testid="audio-name"], [data-testid="track-title"], figcaption, h1, h2, h3, h4, h5, [class*="title"], [class*="name"]'
      );
      if (heading) {
        const hText = cleanLabel(heading.textContent);
        if (hText) return hText;
      }
    }
    return '';
  }

  function scanTextBlob(rawText, source, addTrack) {
    if (!rawText || rawText.length > 3_000_000) return;
    const norm = decodeDeep(rawText);
    let m;
    ABS_AUDIO_REGEX.lastIndex = 0;
    while ((m = ABS_AUDIO_REGEX.exec(norm)) !== null) {
      const titleHint = extractJsonTitleNearUrl(norm, m.index);
      addTrack(m[0], source, titleHint, '');
    }
    REL_AUDIO_REGEX.lastIndex = 0;
    while ((m = REL_AUDIO_REGEX.exec(norm)) !== null) {
      const titleHint = extractJsonTitleNearUrl(norm, m.index);
      addTrack(m[1], source, titleHint, '');
    }
  }

  function collectFromRoot(root, seen, addTrack) {
    if (!root || !root.querySelectorAll) return;

    root.querySelectorAll('audio').forEach((el) => {
      const label = getContextLabel(el);
      if (el.currentSrc) addTrack(el.currentSrc, '<audio>', label, el.getAttribute('type') || '');
      for (const attr of ['src', 'data-src', 'data-audio', 'data-url', 'data-file', 'data-mp3', 'data-sound']) {
        const v = el.getAttribute(attr);
        if (v) addTrack(v, '<audio>', label, el.getAttribute('type') || '');
      }
      el.querySelectorAll('source').forEach((s) => {
        const v = s.getAttribute('src') || s.getAttribute('data-src');
        if (v) addTrack(v, '<source>', getContextLabel(s) || label, s.getAttribute('type') || '');
      });
    });

    root.querySelectorAll('source').forEach((el) => {
      const v = el.getAttribute('src') || el.getAttribute('data-src');
      const t = el.getAttribute('type') || '';
      if (v && (isAudioType(t) || AUDIO_EXT_REGEX.test(v))) {
        addTrack(v, '<source>', getContextLabel(el), t);
      }
    });

    root.querySelectorAll('a[href]').forEach((el) => {
      const href = el.getAttribute('href');
      if (href && AUDIO_EXT_REGEX.test(href)) {
        addTrack(href, '<a>', getContextLabel(el), el.getAttribute('type') || '');
      }
    });

    root.querySelectorAll('link[href]').forEach((el) => {
      const href = el.getAttribute('href');
      const asAttr = (el.getAttribute('as') || '').toLowerCase();
      const t = el.getAttribute('type') || '';
      if (href && (asAttr === 'audio' || isAudioType(t) || AUDIO_EXT_REGEX.test(href))) {
        addTrack(href, '<link>', cleanLabel(el.getAttribute('title')), t);
      }
    });

    root.querySelectorAll(
      'meta[property="og:audio"], meta[property="og:audio:url"], meta[property="og:audio:secure_url"], meta[name="twitter:player:stream"]'
    ).forEach((el) => {
      const c = el.getAttribute('content');
      if (c) addTrack(c, '<meta>', '', '');
    });

    root.querySelectorAll('*').forEach((el) => {
      const attrs = el.attributes;
      if (attrs) {
        for (let i = 0; i < attrs.length; i++) {
          const attr = attrs[i];
          const val = attr.value;
          if (!val || val.length > 4000) continue;
          if (val.includes('.')) {
            if (AUDIO_EXT_REGEX.test(val) && !/\s/.test(val.trim())) {
              addTrack(val, attr.name.startsWith('data-') ? 'data-attr' : 'attr', getContextLabel(el), '');
            } else if (attr.name === 'onclick' || attr.name.startsWith('data-') || attr.name === 'style') {
              scanTextBlob(val, attr.name.startsWith('data-') ? 'data-attr' : 'attr', (u, s, h, t) =>
                addTrack(u, s, h || getContextLabel(el), t)
              );
            }
          }
        }
      }
      if (el.shadowRoot) {
        collectFromRoot(el.shadowRoot, seen, addTrack);
      }
    });

    // Inline scripts & Next.js App Router RSC payloads (`self.__next_f.push(...)`)
    root.querySelectorAll('script:not([src])').forEach((s) => {
      scanTextBlob(s.textContent, 'script', addTrack);
    });
  }

  function scanDocument({ includeScripts = false } = {}) {
    const seen = new Map();

    function addTrack(rawUrl, source, labelHint, typeHint) {
      if (!rawUrl || typeof rawUrl !== 'string') return;
      const cleaned = decodeDeep(rawUrl.trim().replace(/^['"]|['"]$/g, ''));
      if (!cleaned || /^(data:|blob:|javascript:|mailto:)/i.test(cleaned)) return;

      let parsed;
      try {
        parsed = new URL(cleaned, pageUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
        parsed.hash = '';
      } catch {
        return;
      }

      const ext = getExt(parsed.href);
      const explicit = ['<audio>', '<source>', '<meta>', '<link>', 'js-audio', 'media-src'].includes(source);
      if (!ext && !isAudioType(typeHint) && !explicit) return;

      if (
        source === '<source>' &&
        /\.(mp4|m4v|mov|avi|mkv|webm|ogv|jpg|jpeg|png|webp|gif|svg|css|js|html?|php)(\?|$)/i.test(parsed.pathname) &&
        !isAudioType(typeHint)
      ) {
        return;
      }

      if (seen.has(parsed.href)) {
        const existing = seen.get(parsed.href);
        if (!existing.labelHint && labelHint) existing.labelHint = labelHint;
        return;
      }

      seen.set(parsed.href, {
        url: parsed.href,
        source,
        format: ext || 'audio',
        mimeType: typeHint ? typeHint.split(';')[0].trim().toLowerCase() : '',
        labelHint: labelHint || '',
      });
    }

    collectFromRoot(document, seen, addTrack);

    try {
      for (const entry of performance.getEntriesByType('resource')) {
        if (entry && entry.name && AUDIO_EXT_REGEX.test(entry.name)) {
          addTrack(entry.name, 'perf', '', '');
        }
      }
    } catch {
      // ignore
    }

    const syncTracks = Array.from(seen.values());
    if (!includeScripts) return Promise.resolve(syncTracks);

    return (async () => {
      const origin = location.origin;
      const scripts = Array.from(document.querySelectorAll('script[src]'))
        .map((s) => s.src)
        .filter((u) => {
          try {
            return new URL(u).origin === origin;
          } catch {
            return false;
          }
        })
        .slice(0, 12);

      for (const scriptUrl of scripts) {
        try {
          const res = await fetch(scriptUrl, { cache: 'force-cache', credentials: 'same-origin' });
          if (!res.ok) continue;
          const text = await res.text();
          scanTextBlob(text, 'script', addTrack);
        } catch {
          // ignore
        }
      }
      return Array.from(seen.values());
    })();
  }

  function sendTracks(tracks) {
    const fresh = tracks.filter((t) => {
      const key = `${t.url}|${t.labelHint || ''}`;
      if (reportedUrls.has(key)) return false;
      reportedUrls.add(key);
      return true;
    });
    if (fresh.length === 0) return;
    try {
      chrome.runtime.sendMessage({ type: 'reportTracks', tracks: fresh }).catch(() => {});
    } catch {
      // extension context may have been reloaded
    }
  }

  if (!window.__audioCatcherScannerReady) {
    window.__audioCatcherScannerReady = true;

    window.addEventListener('message', (event) => {
      if (event.source !== window || !event.data || event.data.__audioCatcher !== true) return;
      const { url, source, labelHint } = event.data;
      if (!url || typeof url !== 'string') return;
      sendTracks([
        {
          url,
          source: source || 'js-audio',
          format: getExt(url) || 'audio',
          mimeType: '',
          labelHint: typeof labelHint === 'string' ? labelHint : '',
        },
      ]);
    });

    // Auto-scan immediately on page load so users don't have to press Play first
    scanDocument({ includeScripts: false }).then(sendTracks).catch(() => {});

    let mutateTimer = null;
    const observer = new MutationObserver(() => {
      clearTimeout(mutateTimer);
      mutateTimer = setTimeout(() => {
        scanDocument({ includeScripts: false }).then(sendTracks).catch(() => {});
      }, 900);
    });
    if (document.documentElement) {
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'href', 'data-src', 'data-audio', 'data-url', 'data-mp3'],
      });
    }

    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'deepScanFrame') {
        (async () => {
          const tracks = await scanDocument({ includeScripts: true });
          sendTracks(tracks);
          sendResponse({ ok: true, count: tracks.length });
        })();
        return true;
      }
      return false;
    });
  } else {
    scanDocument({ includeScripts: true }).then(sendTracks).catch(() => {});
  }
})();
