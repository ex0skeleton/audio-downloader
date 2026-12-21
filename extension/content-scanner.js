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

  const pageUrl = location.href;
  const seen = new Map();

  function decodeLightweight(str) {
    return String(str || '')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=')
      .replace(/\\u002f/gi, '/')
      .replace(/\\\//g, '/')
      .replace(/&amp;/gi, '&');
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

  function getLabel(el) {
    if (!el || !el.getAttribute) return '';
    const direct =
      el.getAttribute('title') ||
      el.getAttribute('aria-label') ||
      el.getAttribute('data-title') ||
      el.getAttribute('data-name') ||
      el.getAttribute('download');
    if (direct && direct.trim()) return direct.trim();
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt && txt.length <= 120) return txt;
    const fig = el.closest?.('figure');
    const cap = fig?.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim();
    if (cap && cap.length <= 120) return cap;
    return '';
  }

  function addTrack(rawUrl, source, labelHint, typeHint) {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    const cleaned = decodeLightweight(rawUrl.trim());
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
    const explicit = ['<audio>', '<source>', '<meta>', '<link>'].includes(source);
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

  // 1. Live <audio> elements (including JS-assigned currentSrc!)
  document.querySelectorAll('audio').forEach((el) => {
    const label = getLabel(el);
    if (el.currentSrc) addTrack(el.currentSrc, '<audio>', label, el.getAttribute('type') || '');
    for (const attr of ['src', 'data-src', 'data-audio', 'data-url', 'data-file', 'data-mp3']) {
      const v = el.getAttribute(attr);
      if (v) addTrack(v, '<audio>', label, el.getAttribute('type') || '');
    }
    el.querySelectorAll('source').forEach((s) => {
      const v = s.getAttribute('src') || s.getAttribute('data-src');
      if (v) addTrack(v, '<source>', getLabel(s) || label, s.getAttribute('type') || '');
    });
  });

  // 2. Standalone <source> elements
  document.querySelectorAll('source').forEach((el) => {
    const v = el.getAttribute('src') || el.getAttribute('data-src');
    const t = el.getAttribute('type') || '';
    if (v && (isAudioType(t) || AUDIO_EXT_REGEX.test(v))) {
      addTrack(v, '<source>', getLabel(el), t);
    }
  });

  // 3. <a> links
  document.querySelectorAll('a[href]').forEach((el) => {
    const href = el.getAttribute('href');
    if (href && AUDIO_EXT_REGEX.test(href)) {
      addTrack(href, '<a>', getLabel(el), el.getAttribute('type') || '');
    }
  });

  // 4. <link> preload/alternate audio & <meta> Open Graph audio
  document.querySelectorAll('link[href]').forEach((el) => {
    const href = el.getAttribute('href');
    const asAttr = (el.getAttribute('as') || '').toLowerCase();
    const t = el.getAttribute('type') || '';
    if (href && (asAttr === 'audio' || isAudioType(t) || AUDIO_EXT_REGEX.test(href))) {
      addTrack(href, '<link>', el.getAttribute('title') || '', t);
    }
  });

  document
    .querySelectorAll(
      'meta[property="og:audio"], meta[property="og:audio:url"], meta[property="og:audio:secure_url"], meta[name="twitter:player:stream"]'
    )
    .forEach((el) => {
      const c = el.getAttribute('content');
      if (c) addTrack(c, '<meta>', document.title, '');
    });

  // 5. data-* attributes across rendered DOM
  document.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes || [])) {
      if (attr.name.startsWith('data-') && attr.value && AUDIO_EXT_REGEX.test(attr.value)) {
        addTrack(attr.value, 'data-attr', getLabel(el), '');
      }
    }
  });

  // 6. Performance resource entries (catches JS-loaded audio requests!)
  try {
    for (const entry of performance.getEntriesByType('resource')) {
      if (entry && entry.name && AUDIO_EXT_REGEX.test(entry.name)) {
        addTrack(entry.name, 'perf', '', '');
      }
    }
  } catch {
    // ignore
  }

  // 7. Inline scripts & page markup
  const blobs = [];
  document.querySelectorAll('script:not([src])').forEach((s) => {
    if (s.textContent) blobs.push(s.textContent);
  });
  for (const blob of blobs) {
    const norm = decodeLightweight(blob);
    let m;
    ABS_AUDIO_REGEX.lastIndex = 0;
    while ((m = ABS_AUDIO_REGEX.exec(norm)) !== null) {
      addTrack(m[0], 'script', '', '');
    }
    REL_AUDIO_REGEX.lastIndex = 0;
    while ((m = REL_AUDIO_REGEX.exec(norm)) !== null) {
      addTrack(m[1], 'script', '', '');
    }
  }

  return { tracks: Array.from(seen.values()) };
})();
