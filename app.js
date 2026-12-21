(() => {
  'use strict';

  const AUDIO_EXTENSIONS = [
    'mp3',
    'wav',
    'm4a',
    'ogg',
    'flac',
    'aac',
    'opus',
    'wma',
    'aiff',
    'aif',
    'weba',
    'mp4a',
  ];
  const AUDIO_EXT_SET = new Set(AUDIO_EXTENSIONS);
  const AUDIO_EXT_REGEX = new RegExp(
    `\\.(${AUDIO_EXTENSIONS.join('|')})(?:[?#][^"'\\s<>)]*)?$`,
    'i'
  );
  const ABSOLUTE_AUDIO_URL_REGEX = new RegExp(
    `https?:\\/\\/[^"'\\s<>\\\\)]+\\.(${AUDIO_EXTENSIONS.join('|')})(?:\\?[^"'\\s<>\\\\)]*)?`,
    'gi'
  );
  const RELATIVE_AUDIO_URL_REGEX = new RegExp(
    `(?:["'(])((?:\\/\\/|\\/|\\.\\/|\\.\\.\\/|[a-zA-Z0-9_-]+\\/)[^"'\\s<>\\\\)]+\\.(${AUDIO_EXTENSIONS.join('|')})(?:\\?[^"'\\s<>\\\\)]*)?)`,
    'gi'
  );

  const state = {
    mode: 'static', // 'local' (Node backend available) | 'static' (GitHub Pages / browser-only)
    inputMode: 'url', // 'url' | 'html'
    pageUrl: '',
    pageTitle: '',
    tracks: [],
    selectedIds: new Set(),
    activeFormat: 'all',
    searchQuery: '',
    sortMode: 'order',
    hasScanned: false,
    isScanning: false,
    playingId: null,
  };

  // Elements
  const backdrop = document.getElementById('backdrop');
  const modeBadge = document.getElementById('modeBadge');
  const statusPill = document.getElementById('statusPill');

  const scanForm = document.getElementById('scanForm');
  const urlInput = document.getElementById('urlInput');
  const urlError = document.getElementById('urlError');
  const scanBtn = document.getElementById('scanBtn');
  const scanBtnLabel = scanBtn.querySelector('.btn-label');
  const scanBtnSpinner = scanBtn.querySelector('.btn-spinner');

  const htmlForm = document.getElementById('htmlForm');
  const baseUrlInput = document.getElementById('baseUrlInput');
  const htmlInput = document.getElementById('htmlInput');
  const htmlError = document.getElementById('htmlError');

  const scannedPageMeta = document.getElementById('scannedPageMeta');

  const kpiSection = document.getElementById('kpiSection');
  const scannedPageLink = document.getElementById('scannedPageLink');
  const kpiTotalCount = document.getElementById('kpiTotalCount');
  const kpiVerifiedPct = document.getElementById('kpiVerifiedPct');
  const kpiFoundBar = document.getElementById('kpiFoundBar');
  const kpiTotalSize = document.getElementById('kpiTotalSize');
  const kpiSizeMeta = document.getElementById('kpiSizeMeta');
  const kpiSizeBar = document.getElementById('kpiSizeBar');
  const kpiSelectedCount = document.getElementById('kpiSelectedCount');
  const kpiSelectedPct = document.getElementById('kpiSelectedPct');
  const kpiSelectedSize = document.getElementById('kpiSelectedSize');
  const kpiSelectedBar = document.getElementById('kpiSelectedBar');

  const filteredBadge = document.getElementById('filteredBadge');
  const searchInput = document.getElementById('searchInput');
  const sortBtn = document.getElementById('sortBtn');
  const selectVisibleBtn = document.getElementById('selectVisibleBtn');
  const downloadZipBtn = document.getElementById('downloadZipBtn');
  const zipBtnLabel = document.getElementById('zipBtnLabel');

  const filterBar = document.getElementById('filterBar');
  const formatTrack = document.getElementById('formatTrack');
  const tableScroll = document.getElementById('tableScroll');
  const masterCheckbox = document.getElementById('masterCheckbox');
  const tracksTbody = document.getElementById('tracksTbody');

  const emptyState = document.getElementById('emptyState');
  const emptyTitle = document.getElementById('emptyTitle');
  const emptyDesc = document.getElementById('emptyDesc');
  const clearFiltersBtn = document.getElementById('clearFiltersBtn');

  const playerBar = document.getElementById('playerBar');
  const playerToggleBtn = document.getElementById('playerToggleBtn');
  const playerPlayIcon = document.getElementById('playerPlayIcon');
  const playerPauseIcon = document.getElementById('playerPauseIcon');
  const playerTitle = document.getElementById('playerTitle');
  const playerFormat = document.getElementById('playerFormat');
  const playerCurrent = document.getElementById('playerCurrent');
  const playerDuration = document.getElementById('playerDuration');
  const playerSeek = document.getElementById('playerSeek');
  const playerVolume = document.getElementById('playerVolume');
  const playerDownloadLink = document.getElementById('playerDownloadLink');
  const playerCloseBtn = document.getElementById('playerCloseBtn');
  const audioEl = document.getElementById('audioEl');

  const toastCorner = document.getElementById('toast-corner');

  // -------------------------------------------------------------------
  // Mode Detection (local Express server vs GitHub Pages static web app)
  // -------------------------------------------------------------------
  async function detectBackendMode() {
    if (location.protocol === 'file:') {
      applyMode('static');
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch('./api/health', { signal: controller.signal });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data && data.ok) {
          applyMode('local');
          return;
        }
      }
    } catch {
      // ignore — run in browser static mode
    } finally {
      clearTimeout(timer);
    }
    applyMode('static');
  }

  function applyMode(mode) {
    state.mode = mode;
    if (mode === 'local') {
      modeBadge.textContent = 'local';
      modeBadge.title = 'Connected to local Node.js scanner & proxy server';
    } else {
      modeBadge.textContent = 'web';
      modeBadge.title = 'Running directly in your browser (supports direct URL, CORS fallback & Paste HTML)';
    }
  }

  // -------------------------------------------------------------------
  // Utilities
  // -------------------------------------------------------------------
  function formatBytes(bytes) {
    if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return '—';
    const units = ['B', 'KB', 'MB', 'GB'];
    let idx = 0;
    let val = bytes;
    while (val >= 1024 && idx < units.length - 1) {
      val /= 1024;
      idx++;
    }
    return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function updateSliderFill(el) {
    const min = parseFloat(el.min || '0');
    const max = parseFloat(el.max || '100');
    const val = parseFloat(el.value || '0');
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--progress', `${Math.max(0, Math.min(100, pct))}%`);
  }

  function setStatus(text, tone = 'teal') {
    statusPill.textContent = text;
    statusPill.className = `status-pill pill-${tone}`;
  }

  function normalizeHttpUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    const schemeMatch = trimmed.match(/^([a-z][a-z0-9+.-]*):/i);
    let candidate = trimmed;
    if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
      const rest = trimmed.slice(schemeMatch[0].length);
      if (!/^\d+(?:\/|$)/.test(rest)) return null;
      candidate = `http://${trimmed}`;
    } else if (!/^https?:\/\//i.test(trimmed)) {
      candidate = `https://${trimmed}`;
    }
    try {
      const u = new URL(candidate);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (
        u.hostname !== 'localhost' &&
        !u.hostname.includes('.') &&
        !/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)
      ) {
        return null;
      }
      u.hash = '';
      return u.href;
    } catch {
      return null;
    }
  }

  function parseWithBase(raw, base) {
    if (!raw || typeof raw !== 'string') return null;
    let trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('//') && base) {
      try {
        trimmed = new URL(base).protocol + trimmed;
      } catch {
        return null;
      }
    }
    try {
      const parsed = base ? new URL(trimmed, base) : new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      parsed.hash = '';
      return parsed;
    } catch {
      return null;
    }
  }

  function setUrlInvalid(invalid, message) {
    urlInput.classList.toggle('is-invalid', invalid);
    urlInput.setAttribute('aria-invalid', invalid ? 'true' : 'false');
    if (invalid) {
      if (message) urlError.textContent = message;
      urlError.hidden = false;
      urlInput.setAttribute('aria-describedby', 'urlError');
    } else {
      urlError.hidden = true;
      urlInput.removeAttribute('aria-describedby');
    }
  }

  function spawnToast(title, message, tone = 'orange') {
    const item = document.createElement('div');
    item.className = 'popup-surface anim-corner-toast toast-item';

    const body = document.createElement('div');
    const tEl = document.createElement('div');
    tEl.className = 'toast-title';
    tEl.textContent = title;
    if (tone === 'error') tEl.style.color = '#fecdd3';
    if (tone === 'success') tEl.style.color = '#a7f3d0';

    const mEl = document.createElement('div');
    mEl.className = 'toast-msg';
    mEl.textContent = message;

    body.append(tEl, mEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => item.remove());

    item.append(body, closeBtn);
    toastCorner.append(item);

    while (toastCorner.children.length > 4) {
      toastCorner.firstElementChild.remove();
    }

    setTimeout(() => item.remove(), 4500);
  }

  function getFormatTone(format) {
    const f = String(format || '').toLowerCase();
    if (f === 'mp3' || f === 'aac' || f === 'm4a') return 'orange';
    if (f === 'wav' || f === 'flac' || f === 'aiff') return 'emerald';
    if (f === 'ogg' || f === 'opus' || f === 'weba') return 'sky';
    return 'teal';
  }

  function getExtensionFromUrl(urlString) {
    try {
      const u = new URL(urlString);
      const match = u.pathname.match(/\.([a-z0-9]+)$/i);
      if (match && AUDIO_EXT_SET.has(match[1].toLowerCase())) {
        return match[1].toLowerCase();
      }
    } catch {
      // ignore
    }
    return '';
  }

  function getExtensionFromContentType(contentType) {
    if (!contentType) return '';
    const mime = contentType.split(';')[0].trim().toLowerCase();
    const map = {
      'audio/mpeg': 'mp3',
      'audio/mp3': 'mp3',
      'audio/wav': 'wav',
      'audio/wave': 'wav',
      'audio/x-wav': 'wav',
      'audio/mp4': 'm4a',
      'audio/x-m4a': 'm4a',
      'audio/m4a': 'm4a',
      'audio/aac': 'aac',
      'audio/ogg': 'ogg',
      'audio/opus': 'opus',
      'audio/flac': 'flac',
      'audio/x-flac': 'flac',
      'audio/webm': 'weba',
      'audio/aiff': 'aiff',
      'audio/x-aiff': 'aiff',
      'audio/x-ms-wma': 'wma',
    };
    return map[mime] || '';
  }

  function isAudioContentType(ct) {
    return Boolean(ct && ct.split(';')[0].trim().toLowerCase().startsWith('audio/'));
  }

  function decodeLightweight(str) {
    return String(str || '')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '=')
      .replace(/\\u002f/gi, '/')
      .replace(/\\\//g, '/')
      .replace(/&amp;/gi, '&');
  }

  function sanitizeFilename(name, fallbackExt = 'mp3') {
    let clean = String(name || '').trim().split('?')[0].split('#')[0];
    try {
      clean = decodeURIComponent(clean);
    } catch {
      // keep raw
    }
    clean = clean
      .replace(/^.*[\\/]/, '')
      .replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[. ]+|[. ]+$/g, '');
    if (!clean) clean = 'audio-track';
    const hasAudioExt = new RegExp(`\\.(${AUDIO_EXTENSIONS.join('|')})$`, 'i').test(clean);
    if (!hasAudioExt && fallbackExt) {
      clean = `${clean}.${fallbackExt.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp3'}`;
    }
    return clean;
  }

  function deriveTitleAndFilename(urlString, labelHint, extHint) {
    let rawBasename = '';
    try {
      rawBasename = new URL(urlString).pathname.split('/').filter(Boolean).pop() || '';
      try {
        rawBasename = decodeURIComponent(rawBasename);
      } catch {
        // ignore
      }
    } catch {
      // ignore
    }
    const ext = (extHint || getExtensionFromUrl(urlString) || '').toLowerCase();
    const baseNoExt = rawBasename.replace(new RegExp(`\\.(${AUDIO_EXTENSIONS.join('|')})$`, 'i'), '');
    const cleanedLabel = (labelHint || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const human = baseNoExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const title = cleanedLabel || human || rawBasename || 'Audio Track';
    const filename = sanitizeFilename(cleanedLabel || rawBasename || 'audio-track', ext || 'mp3');
    return { title, filename, format: ext || 'audio' };
  }

  function buildPreviewUrl(track) {
    if (state.mode === 'local') {
      const params = new URLSearchParams({ url: track.url });
      if (state.pageUrl) params.set('page', state.pageUrl);
      return `./api/proxy?${params.toString()}`;
    }
    return track.url;
  }

  function buildDownloadUrl(track) {
    if (state.mode === 'local') {
      const params = new URLSearchParams({
        url: track.url,
        filename: track.filename || 'audio.mp3',
      });
      if (state.pageUrl) params.set('page', state.pageUrl);
      return `./api/download?${params.toString()}`;
    }
    return track.url;
  }

  // -------------------------------------------------------------------
  // Client-side HTML Audio Extractor (used on GitHub Pages & Paste HTML)
  // -------------------------------------------------------------------
  function getLabelForElement(el) {
    const direct =
      el.getAttribute('title') ||
      el.getAttribute('aria-label') ||
      el.getAttribute('data-title') ||
      el.getAttribute('data-name') ||
      el.getAttribute('download');
    if (direct && direct.trim()) return direct.trim();
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text && text.length <= 120) return text;
    const fig = el.closest?.('figure');
    const cap = fig?.querySelector('figcaption')?.textContent?.replace(/\s+/g, ' ').trim();
    if (cap && cap.length <= 120) return cap;
    return '';
  }

  function extractAudioTracksInBrowser(html, pageUrl) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const pageTitle = (doc.querySelector('title')?.textContent || '').replace(/\s+/g, ' ').trim();
    const seen = new Map();

    function addTrack(rawUrl, source, labelHint, typeHint) {
      if (!rawUrl || typeof rawUrl !== 'string') return;
      const cleaned = decodeLightweight(rawUrl.trim());
      if (!cleaned || /^(data:|blob:|javascript:|mailto:)/i.test(cleaned)) return;
      const parsed = parseWithBase(cleaned, pageUrl || undefined);
      if (!parsed) return;

      const urlExt = getExtensionFromUrl(parsed.href);
      const typeExt = getExtensionFromContentType(typeHint);
      const explicit = ['<audio>', '<source>', '<meta>', '<link>'].includes(source);
      const looksAudio = Boolean(urlExt || typeExt || isAudioContentType(typeHint));
      if (!looksAudio && !explicit) return;
      if (
        source === '<source>' &&
        /\.(mp4|m4v|mov|avi|mkv|webm|ogv|jpg|jpeg|png|webp|gif|svg|css|js|html?|php)(\?|$)/i.test(
          parsed.pathname
        ) &&
        !isAudioContentType(typeHint)
      ) {
        return;
      }

      const key = parsed.href;
      if (seen.has(key)) {
        const existing = seen.get(key);
        if (!existing.labelHint && labelHint) existing.labelHint = labelHint;
        return;
      }
      seen.set(key, {
        url: parsed.href,
        source,
        labelHint: labelHint || '',
        format: urlExt || typeExt || '',
        mimeType: typeHint ? typeHint.split(';')[0].trim().toLowerCase() : '',
      });
    }

    doc.querySelectorAll('audio').forEach((el) => {
      const label = getLabelForElement(el);
      for (const attr of ['src', 'data-src', 'data-audio', 'data-url', 'data-file', 'data-mp3']) {
        const v = el.getAttribute(attr);
        if (v) addTrack(v, '<audio>', label, el.getAttribute('type') || '');
      }
      el.querySelectorAll('source').forEach((s) => {
        const v = s.getAttribute('src') || s.getAttribute('data-src');
        if (v) addTrack(v, '<source>', getLabelForElement(s) || label, s.getAttribute('type') || '');
      });
    });

    doc.querySelectorAll('source').forEach((el) => {
      const v = el.getAttribute('src') || el.getAttribute('data-src');
      const t = el.getAttribute('type') || '';
      if (v && (isAudioContentType(t) || AUDIO_EXT_REGEX.test(v))) {
        addTrack(v, '<source>', getLabelForElement(el), t);
      }
    });

    doc.querySelectorAll('a[href]').forEach((el) => {
      const href = el.getAttribute('href');
      if (href && AUDIO_EXT_REGEX.test(href)) {
        addTrack(href, '<a>', getLabelForElement(el), el.getAttribute('type') || '');
      }
    });

    doc.querySelectorAll('link[href]').forEach((el) => {
      const href = el.getAttribute('href');
      const asAttr = (el.getAttribute('as') || '').toLowerCase();
      const t = el.getAttribute('type') || '';
      if (href && (asAttr === 'audio' || isAudioContentType(t) || AUDIO_EXT_REGEX.test(href))) {
        addTrack(href, '<link>', el.getAttribute('title') || '', t);
      }
    });

    doc
      .querySelectorAll(
        'meta[property="og:audio"], meta[property="og:audio:url"], meta[property="og:audio:secure_url"], meta[name="twitter:player:stream"]'
      )
      .forEach((el) => {
        const c = el.getAttribute('content');
        const ogType = doc.querySelector('meta[property="og:audio:type"]')?.getAttribute('content') || '';
        if (c) addTrack(c, '<meta>', pageTitle, ogType);
      });

    doc.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes || [])) {
        if (attr.name.startsWith('data-') && attr.value && AUDIO_EXT_REGEX.test(attr.value)) {
          addTrack(attr.value, 'data-attr', getLabelForElement(el), '');
        }
      }
    });

    const blobs = [];
    doc.querySelectorAll('script').forEach((s) => {
      if (s.textContent) blobs.push(s.textContent);
    });
    blobs.push(html);

    for (const blob of blobs) {
      const norm = decodeLightweight(blob);
      let m;
      ABSOLUTE_AUDIO_URL_REGEX.lastIndex = 0;
      while ((m = ABSOLUTE_AUDIO_URL_REGEX.exec(norm)) !== null) {
        addTrack(m[0], 'script/html', '', '');
      }
      RELATIVE_AUDIO_URL_REGEX.lastIndex = 0;
      while ((m = RELATIVE_AUDIO_URL_REGEX.exec(norm)) !== null) {
        addTrack(m[1], 'script/html', '', '');
      }
    }

    const tracks = [];
    const used = new Map();
    for (const raw of seen.values()) {
      const derived = deriveTitleAndFilename(raw.url, raw.labelHint, raw.format);
      let unique = derived.filename;
      const lower = unique.toLowerCase();
      if (used.has(lower)) {
        const count = used.get(lower) + 1;
        used.set(lower, count);
        const em = unique.match(/(\.[^.]+)$/);
        const ext = em ? em[1] : '';
        unique = `${ext ? unique.slice(0, -ext.length) : unique} (${count})${ext}`;
      } else {
        used.set(lower, 1);
      }
      tracks.push({
        id: `trk_${tracks.length + 1}`,
        url: raw.url,
        title: derived.title,
        filename: unique,
        format: derived.format,
        source: raw.source,
        mimeType: raw.mimeType,
        sizeBytes: null,
        status: 'detected',
      });
    }

    return { pageTitle, tracks };
  }

  async function fetchHtmlInStaticMode(targetUrl) {
    // 1. Direct fetch (works if target URL allows CORS)
    try {
      const res = await fetch(targetUrl);
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (isAudioContentType(ct)) {
          return { directAudio: true, contentType: ct, url: res.url || targetUrl, size: res.headers.get('content-length') };
        }
        return { html: await res.text(), url: res.url || targetUrl, via: 'direct' };
      }
    } catch {
      // fall through to public CORS read proxies
    }

    const proxies = [
      {
        name: 'allorigins',
        url: `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
      },
      {
        name: 'corsproxy',
        url: `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`,
      },
    ];

    for (const proxy of proxies) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      try {
        const res = await fetch(proxy.url, { signal: controller.signal });
        if (res.ok) {
          const text = await res.text();
          if (text && text.length > 0) {
            return { html: text, url: targetUrl, via: proxy.name };
          }
        }
      } catch {
        // try next proxy
      } finally {
        clearTimeout(timer);
      }
    }

    throw new Error(
      'This site blocks browser requests (CORS). Switch to "Paste HTML" above and paste the page source (Ctrl+U) to scan it offline.'
    );
  }

  async function enrichStaticMetadata(tracks) {
    const subset = tracks.slice(0, 20);
    await Promise.all(
      subset.map(async (track) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
        try {
          const res = await fetch(track.url, { method: 'HEAD', signal: controller.signal });
          if (res.ok) {
            const cl = res.headers.get('content-length');
            if (cl && /^\d+$/.test(cl)) track.sizeBytes = Number(cl);
            track.status = 'verified';
          }
        } catch {
          // CORS blocked HEAD — leave detected
        } finally {
          clearTimeout(timer);
        }
      })
    );
  }

  // -------------------------------------------------------------------
  // Zero-dependency Client-Side ZIP Builder (CRC32 + STORE method)
  // -------------------------------------------------------------------
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildStoreZip(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name);
      const data = entry.data;
      const crc = crc32(data);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true); // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      localParts.push(local, data);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      centralParts.push(central);
      offset += local.length + data.length;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' });
  }

  // -------------------------------------------------------------------
  // Sliding Pill Switchers
  // -------------------------------------------------------------------
  function positionSlidingPill(trackEl) {
    if (!trackEl) return;
    const pill = trackEl.querySelector('.sliding-pill');
    const selected = trackEl.querySelector('.sliding-tab-btn.is-selected');
    if (!pill || !selected) return;
    pill.style.width = `${selected.offsetWidth}px`;
    pill.style.transform = `translateX(${selected.offsetLeft}px)`;
  }

  function initThemeSwitcher() {
    const track = document.querySelector('[data-sliding-group="theme"]');
    if (!track) return;
    const saved = localStorage.getItem('ac_theme') || 'dusk';
    applyTheme(saved, false);
    track.querySelectorAll('.sliding-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyTheme(btn.dataset.theme, true));
    });
    requestAnimationFrame(() => positionSlidingPill(track));
  }

  function applyTheme(theme, persist) {
    const valid = ['dusk', 'sky', 'night'].includes(theme) ? theme : 'dusk';
    backdrop.className = `sky-backdrop theme-${valid}`;
    const track = document.querySelector('[data-sliding-group="theme"]');
    if (track) {
      track.querySelectorAll('.sliding-tab-btn').forEach((btn) => {
        btn.classList.toggle('is-selected', btn.dataset.theme === valid);
      });
      requestAnimationFrame(() => positionSlidingPill(track));
    }
    if (persist) localStorage.setItem('ac_theme', valid);
  }

  function initModeSwitcher() {
    const track = document.querySelector('[data-sliding-group="input-mode"]');
    if (!track) return;
    track.querySelectorAll('.sliding-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        state.inputMode = mode;
        track.querySelectorAll('.sliding-tab-btn').forEach((b) => {
          const active = b.dataset.mode === mode;
          b.classList.toggle('is-selected', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        scanForm.hidden = mode !== 'url';
        htmlForm.hidden = mode !== 'html';
        positionSlidingPill(track);
      });
    });
    requestAnimationFrame(() => positionSlidingPill(track));
  }

  window.addEventListener('resize', () => {
    document.querySelectorAll('.sliding-track').forEach(positionSlidingPill);
  });

  // -------------------------------------------------------------------
  // Filtering, Sorting & Rendering
  // -------------------------------------------------------------------
  function getVisibleTracks() {
    const q = state.searchQuery.trim().toLowerCase();
    let list = state.tracks.filter((t) => {
      if (state.activeFormat !== 'all' && t.format !== state.activeFormat) return false;
      if (q) {
        const hay = `${t.title} ${t.filename} ${t.format} ${t.source} ${t.url}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (state.sortMode === 'name') {
      list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    } else if (state.sortMode === 'size') {
      list = [...list].sort((a, b) => (b.sizeBytes || -1) - (a.sizeBytes || -1));
    }
    return list;
  }

  function renderFormatTabs() {
    formatTrack.querySelectorAll('.sliding-tab-btn').forEach((b) => b.remove());
    if (state.tracks.length === 0) {
      filterBar.hidden = true;
      return;
    }

    const counts = new Map();
    for (const t of state.tracks) {
      const f = (t.format || 'audio').toLowerCase();
      counts.set(f, (counts.get(f) || 0) + 1);
    }

    const tabs = [{ key: 'all', label: `All (${state.tracks.length})` }];
    for (const [fmt, cnt] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
      tabs.push({ key: fmt, label: `${fmt.toUpperCase()} (${cnt})` });
    }

    if (!tabs.some((tab) => tab.key === state.activeFormat)) {
      state.activeFormat = 'all';
    }

    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sliding-tab-btn';
      if (tab.key === state.activeFormat) btn.classList.add('is-selected');
      btn.dataset.format = tab.key;
      btn.textContent = tab.label;
      btn.addEventListener('click', () => {
        state.activeFormat = tab.key;
        formatTrack.querySelectorAll('.sliding-tab-btn').forEach((el) => {
          el.classList.toggle('is-selected', el.dataset.format === tab.key);
        });
        positionSlidingPill(formatTrack);
        renderTracks();
      });
      formatTrack.append(btn);
    }

    filterBar.hidden = tabs.length <= 2;
    requestAnimationFrame(() => positionSlidingPill(formatTrack));
  }

  function updateKpis() {
    if (!state.hasScanned) {
      kpiSection.hidden = true;
      return;
    }
    kpiSection.hidden = false;
    scannedPageLink.textContent = state.pageTitle
      ? `${state.pageTitle}${state.pageUrl ? ` — ${state.pageUrl}` : ''}`
      : state.pageUrl || 'Pasted HTML';
    if (state.pageUrl) {
      scannedPageLink.href = state.pageUrl;
      scannedPageLink.hidden = false;
    } else {
      scannedPageLink.removeAttribute('href');
    }

    const total = state.tracks.length;
    const verified = state.tracks.filter((t) => t.status === 'verified').length;
    const verifiedPct = total > 0 ? Math.round((verified / total) * 100) : 0;

    kpiTotalCount.textContent = String(total);
    kpiVerifiedPct.textContent = `${verifiedPct}% verified`;
    kpiFoundBar.style.width = total > 0 ? `${Math.max(12, verifiedPct)}%` : '0%';

    const sizedTracks = state.tracks.filter((t) => t.sizeBytes != null && t.sizeBytes > 0);
    const totalBytes = sizedTracks.reduce((acc, t) => acc + t.sizeBytes, 0);
    kpiTotalSize.textContent = totalBytes > 0 ? formatBytes(totalBytes) : '—';
    kpiSizeMeta.textContent = `${sizedTracks.length}/${total} sized`;
    kpiSizeBar.style.width = total > 0 ? `${Math.round((sizedTracks.length / total) * 100)}%` : '0%';

    const selectedTracks = state.tracks.filter((t) => state.selectedIds.has(t.id));
    const selCount = selectedTracks.length;
    const selPct = total > 0 ? Math.round((selCount / total) * 100) : 0;
    const selBytes = selectedTracks.reduce((acc, t) => acc + (t.sizeBytes || 0), 0);

    kpiSelectedCount.textContent = String(selCount);
    kpiSelectedPct.textContent = `${selPct}%`;
    kpiSelectedSize.textContent = selBytes > 0 ? `tracks · ~${formatBytes(selBytes)}` : 'tracks';
    kpiSelectedBar.style.width = `${selPct}%`;

    downloadZipBtn.disabled = selCount === 0;
    zipBtnLabel.textContent = selCount > 0 ? `Download ZIP (${selCount})` : 'Download ZIP';
  }

  function createPlaySvg(playing) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    if (playing) {
      for (const x of ['6', '14']) {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', x);
        r.setAttribute('y', '4');
        r.setAttribute('width', '4');
        r.setAttribute('height', '16');
        r.setAttribute('rx', '1');
        svg.append(r);
      }
    } else {
      const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      poly.setAttribute('points', '7 4 20 12 7 20 7 4');
      svg.append(poly);
    }
    return svg;
  }

  function createCopySvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', '9');
    rect.setAttribute('y', '9');
    rect.setAttribute('width', '13');
    rect.setAttribute('height', '13');
    rect.setAttribute('rx', '2');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');
    svg.append(rect, path);
    return svg;
  }

  function renderTracks() {
    const visible = getVisibleTracks();
    filteredBadge.textContent = `${visible.length} shown`;
    tracksTbody.replaceChildren();

    if (visible.length === 0) {
      tableScroll.hidden = true;
      emptyState.hidden = false;
      selectVisibleBtn.disabled = true;
      masterCheckbox.checked = false;
      masterCheckbox.indeterminate = false;

      if (!state.hasScanned) {
        emptyTitle.textContent = 'No audio scanned yet';
        emptyDesc.textContent =
          'Paste a webpage URL above and press Scan Page — or switch to Paste HTML to extract audio offline.';
        clearFiltersBtn.hidden = true;
      } else if (state.tracks.length === 0) {
        emptyTitle.textContent = 'No direct audio files found';
        emptyDesc.textContent =
          'No direct .mp3, .wav, .m4a, .ogg, .flac, or .aac URLs were found in the HTML. If the site loads audio via JavaScript, try copying the rendered HTML from DevTools into Paste HTML.';
        clearFiltersBtn.hidden = true;
      } else {
        emptyTitle.textContent = 'No tracks match your filter';
        emptyDesc.textContent = 'Try adjusting the format filter or search term.';
        clearFiltersBtn.hidden = false;
      }
      updateKpis();
      return;
    }

    tableScroll.hidden = false;
    emptyState.hidden = true;
    selectVisibleBtn.disabled = false;

    const allVisibleSelected = visible.every((t) => state.selectedIds.has(t.id));
    const someVisibleSelected = visible.some((t) => state.selectedIds.has(t.id));
    masterCheckbox.checked = allVisibleSelected;
    masterCheckbox.indeterminate = !allVisibleSelected && someVisibleSelected;
    selectVisibleBtn.textContent = allVisibleSelected ? 'Deselect All' : 'Select All';

    const fragment = document.createDocumentFragment();
    for (const track of visible) {
      const tr = document.createElement('tr');
      const isPlayingThis = state.playingId === track.id && !audioEl.paused;
      if (state.playingId === track.id) tr.classList.add('is-playing');

      const tdCheck = document.createElement('td');
      tdCheck.className = 'col-check';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'glass-check';
      cb.checked = state.selectedIds.has(track.id);
      cb.setAttribute('aria-label', `Select ${track.title}`);
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedIds.add(track.id);
        else state.selectedIds.delete(track.id);
        renderTracks();
      });
      tdCheck.append(cb);

      const tdPlay = document.createElement('td');
      tdPlay.className = 'col-play';
      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = `${isPlayingThis ? 'btn-active' : 'btn-passive'} play-row-btn`;
      playBtn.setAttribute('aria-label', isPlayingThis ? `Pause ${track.title}` : `Play ${track.title}`);
      playBtn.append(createPlaySvg(isPlayingThis));
      playBtn.addEventListener('click', () => togglePlayTrack(track));
      tdPlay.append(playBtn);

      const tdTrack = document.createElement('td');
      const titleDiv = document.createElement('div');
      titleDiv.className = 'track-title';
      titleDiv.textContent = track.title;
      titleDiv.title = track.url;
      const subDiv = document.createElement('div');
      subDiv.className = 'track-sub';
      subDiv.textContent = track.filename;
      subDiv.title = track.url;
      tdTrack.append(titleDiv, subDiv);

      const tdFmt = document.createElement('td');
      tdFmt.className = 'col-format';
      const fmtPill = document.createElement('span');
      fmtPill.className = `status-pill pill-xs pill-${getFormatTone(track.format)}`;
      fmtPill.textContent = (track.format || 'audio').toUpperCase();
      tdFmt.append(fmtPill);

      const tdSource = document.createElement('td');
      tdSource.className = 'col-source';
      const srcBadge = document.createElement('span');
      srcBadge.className = 'section-id-badge';
      srcBadge.textContent = track.source;
      tdSource.append(srcBadge);

      const tdSize = document.createElement('td');
      tdSize.className = 'col-size mono tabular-nums';
      tdSize.style.color = track.sizeBytes ? '#e2e8f0' : '#94a3b8';
      tdSize.textContent = formatBytes(track.sizeBytes);

      const tdActions = document.createElement('td');
      tdActions.className = 'col-actions';
      const actWrap = document.createElement('div');
      actWrap.className = 'row-actions-wrap';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn-passive icon-btn';
      copyBtn.title = 'Copy audio URL';
      copyBtn.setAttribute('aria-label', `Copy URL for ${track.title}`);
      copyBtn.append(createCopySvg());
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(track.url);
          spawnToast('Link copied', track.filename, 'success');
        } catch {
          spawnToast('Copy failed', track.url, 'error');
        }
      });

      const dlLink = document.createElement('a');
      dlLink.className = 'btn-active-tinted dl-row-btn';
      dlLink.href = buildDownloadUrl(track);
      dlLink.download = track.filename;
      if (state.mode === 'static') {
        dlLink.target = '_blank';
        dlLink.rel = 'noopener noreferrer';
      }
      dlLink.textContent = 'Download';
      dlLink.addEventListener('click', async (e) => {
        if (state.mode === 'static') {
          e.preventDefault();
          await downloadSingleStatic(track);
        } else {
          spawnToast('Download started', track.filename, 'orange');
        }
      });

      actWrap.append(copyBtn, dlLink);
      tdActions.append(actWrap);

      tr.append(tdCheck, tdPlay, tdTrack, tdFmt, tdSource, tdSize, tdActions);
      fragment.append(tr);
    }

    tracksTbody.append(fragment);
    updateKpis();
  }

  async function downloadSingleStatic(track) {
    try {
      const res = await fetch(track.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = track.filename;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      spawnToast('Download started', track.filename, 'success');
    } catch {
      window.open(track.url, '_blank', 'noopener,noreferrer');
      spawnToast('Opened audio file', 'Use Ctrl+S / Save Audio As if the host blocks direct cross-origin download.', 'orange');
    }
  }

  // -------------------------------------------------------------------
  // Audio Preview Player
  // -------------------------------------------------------------------
  function syncPlayerIcons() {
    const isPlaying = !audioEl.paused;
    playerPlayIcon.hidden = isPlaying;
    playerPauseIcon.hidden = !isPlaying;
  }

  function togglePlayTrack(track) {
    if (state.playingId === track.id) {
      if (audioEl.paused) {
        audioEl.play().catch((err) => {
          spawnToast('Playback failed', err.message || 'Could not preview this file.', 'error');
        });
      } else {
        audioEl.pause();
      }
      return;
    }

    state.playingId = track.id;
    playerTitle.textContent = track.title;
    playerFormat.textContent = (track.format || 'audio').toUpperCase();
    playerFormat.className = `status-pill pill-xs pill-${getFormatTone(track.format)}`;
    playerDownloadLink.href = buildDownloadUrl(track);
    playerDownloadLink.download = track.filename;
    playerCurrent.textContent = '0:00';
    playerDuration.textContent = '0:00';
    playerSeek.value = '0';
    updateSliderFill(playerSeek);

    playerBar.hidden = false;
    audioEl.src = buildPreviewUrl(track);
    audioEl.volume = parseFloat(playerVolume.value);
    audioEl.play().catch(() => {
      spawnToast('Preview unavailable', 'Try downloading the file directly instead.', 'error');
    });
    renderTracks();
  }

  playerToggleBtn.addEventListener('click', () => {
    if (!state.playingId) return;
    if (audioEl.paused) audioEl.play().catch(() => {});
    else audioEl.pause();
  });

  playerCloseBtn.addEventListener('click', () => {
    audioEl.pause();
    audioEl.removeAttribute('src');
    state.playingId = null;
    playerBar.hidden = true;
    renderTracks();
  });

  audioEl.addEventListener('play', () => {
    syncPlayerIcons();
    renderTracks();
  });

  audioEl.addEventListener('pause', () => {
    syncPlayerIcons();
    renderTracks();
  });

  audioEl.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(audioEl.duration)) {
      playerDuration.textContent = formatTime(audioEl.duration);
    }
  });

  audioEl.addEventListener('timeupdate', () => {
    if (!Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
    const pct = (audioEl.currentTime / audioEl.duration) * 100;
    playerSeek.value = String(pct);
    updateSliderFill(playerSeek);
    playerCurrent.textContent = formatTime(audioEl.currentTime);
  });

  audioEl.addEventListener('error', () => {
    if (state.playingId) {
      spawnToast('Playback error', 'The remote server blocked streaming preview. Try downloading directly.', 'error');
    }
  });

  playerSeek.addEventListener('input', () => {
    updateSliderFill(playerSeek);
    if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
      audioEl.currentTime = (parseFloat(playerSeek.value) / 100) * audioEl.duration;
    }
  });

  playerVolume.addEventListener('input', () => {
    audioEl.volume = parseFloat(playerVolume.value);
    updateSliderFill(playerVolume);
  });

  // -------------------------------------------------------------------
  // Scan Actions
  // -------------------------------------------------------------------
  function applyScanResults(pageUrl, pageTitle, tracks, metaNote) {
    state.pageUrl = pageUrl;
    state.pageTitle = pageTitle;
    state.tracks = tracks;
    state.selectedIds = new Set(tracks.map((t) => t.id));
    state.activeFormat = 'all';
    state.searchQuery = '';
    searchInput.value = '';
    state.hasScanned = true;

    scannedPageMeta.textContent = metaNote || (pageTitle ? `Scanned: ${pageTitle}` : `Scanned: ${pageUrl}`);

    if (tracks.length > 0) {
      setStatus(`${tracks.length} found`, 'emerald');
      spawnToast(
        'Scan complete',
        `Caught ${tracks.length} direct audio file${tracks.length === 1 ? '' : 's'}.`,
        'success'
      );
    } else {
      setStatus('0 found', 'teal');
      spawnToast('No audio found', 'No direct audio links were detected on this page.', 'orange');
    }

    renderFormatTabs();
    renderTracks();
  }

  function setScanningUi(scanning) {
    state.isScanning = scanning;
    scanBtn.disabled = scanning;
    urlInput.disabled = scanning;
    scanBtnLabel.textContent = scanning ? 'Scanning...' : 'Scan Page';
    scanBtnSpinner.hidden = !scanning;
    if (scanning) setStatus('Scanning...', 'orange');
  }

  scanForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.isScanning) return;

    const normalized = normalizeHttpUrl(urlInput.value);
    if (!normalized) {
      setUrlInvalid(true, 'Enter a valid http:// or https:// website URL.');
      scanForm.classList.remove('shake');
      void scanForm.offsetWidth;
      scanForm.classList.add('shake');
      urlInput.focus();
      return;
    }

    setUrlInvalid(false);
    setScanningUi(true);

    try {
      if (state.mode === 'local') {
        const response = await fetch('./api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: normalized }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || `Scan failed (HTTP ${response.status}).`);
        applyScanResults(data.pageUrl || normalized, data.pageTitle || '', data.tracks || []);
      } else {
        const fetched = await fetchHtmlInStaticMode(normalized);
        if (fetched.directAudio) {
          const ext = getExtensionFromContentType(fetched.contentType) || getExtensionFromUrl(fetched.url) || 'mp3';
          const derived = deriveTitleAndFilename(fetched.url, '', ext);
          applyScanResults(fetched.url, derived.title, [
            {
              id: 'trk_1',
              url: fetched.url,
              title: derived.title,
              filename: derived.filename,
              format: derived.format,
              source: 'direct',
              mimeType: fetched.contentType.split(';')[0].trim().toLowerCase(),
              sizeBytes: fetched.size && /^\d+$/.test(fetched.size) ? Number(fetched.size) : null,
              status: 'verified',
            },
          ]);
        } else {
          const { pageTitle, tracks } = extractAudioTracksInBrowser(fetched.html, fetched.url);
          if (tracks.length > 0) await enrichStaticMetadata(tracks);
          const note = fetched.via === 'direct'
            ? `Scanned directly: ${pageTitle || fetched.url}`
            : `Scanned via ${fetched.via} proxy: ${pageTitle || fetched.url}`;
          applyScanResults(fetched.url, pageTitle, tracks, note);
        }
      }
    } catch (err) {
      setStatus('Scan error', 'rose');
      setUrlInvalid(true, err.message || 'Could not scan that website.');
      spawnToast('Scan failed', err.message || 'Network error while fetching page.', 'error');
    } finally {
      setScanningUi(false);
    }
  });

  htmlForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawHtml = htmlInput.value.trim();
    if (!rawHtml) {
      htmlError.hidden = false;
      htmlInput.classList.add('is-invalid');
      htmlInput.setAttribute('aria-invalid', 'true');
      htmlInput.focus();
      return;
    }
    htmlError.hidden = true;
    htmlInput.classList.remove('is-invalid');
    htmlInput.setAttribute('aria-invalid', 'false');

    const base = normalizeHttpUrl(baseUrlInput.value) || '';
    const { pageTitle, tracks } = extractAudioTracksInBrowser(rawHtml, base);
    if (tracks.length > 0 && state.mode === 'static') {
      enrichStaticMetadata(tracks).then(() => renderTracks());
    }
    applyScanResults(base, pageTitle || 'Pasted HTML', tracks, `Extracted from pasted HTML (${tracks.length} found)`);
  });

  urlInput.addEventListener('input', () => {
    if (urlInput.classList.contains('is-invalid') && normalizeHttpUrl(urlInput.value)) {
      setUrlInvalid(false);
    }
  });

  urlInput.addEventListener('blur', () => {
    if (urlInput.value.trim() && !normalizeHttpUrl(urlInput.value)) {
      setUrlInvalid(true, 'Enter a valid http:// or https:// website URL.');
    }
  });

  htmlInput.addEventListener('input', () => {
    if (htmlInput.value.trim()) {
      htmlError.hidden = true;
      htmlInput.classList.remove('is-invalid');
      htmlInput.setAttribute('aria-invalid', 'false');
    }
  });

  searchInput.addEventListener('input', () => {
    state.searchQuery = searchInput.value;
    renderTracks();
  });

  sortBtn.addEventListener('click', () => {
    const order = ['order', 'name', 'size'];
    const labels = { order: 'Order', name: 'Name', size: 'Size' };
    const next = order[(order.indexOf(state.sortMode) + 1) % order.length];
    state.sortMode = next;
    sortBtn.textContent = `Sort: ${labels[next]} ⇅`;
    renderTracks();
  });

  function toggleSelectAllVisible() {
    const visible = getVisibleTracks();
    if (visible.length === 0) return;
    const allSelected = visible.every((t) => state.selectedIds.has(t.id));
    visible.forEach((t) => {
      if (allSelected) state.selectedIds.delete(t.id);
      else state.selectedIds.add(t.id);
    });
    renderTracks();
  }

  selectVisibleBtn.addEventListener('click', toggleSelectAllVisible);
  masterCheckbox.addEventListener('change', () => {
    const visible = getVisibleTracks();
    visible.forEach((t) => {
      if (masterCheckbox.checked) state.selectedIds.add(t.id);
      else state.selectedIds.delete(t.id);
    });
    renderTracks();
  });

  clearFiltersBtn.addEventListener('click', () => {
    state.searchQuery = '';
    searchInput.value = '';
    state.activeFormat = 'all';
    renderFormatTabs();
    renderTracks();
  });

  downloadZipBtn.addEventListener('click', async () => {
    const selected = state.tracks.filter((t) => state.selectedIds.has(t.id));
    if (selected.length === 0) return;

    downloadZipBtn.disabled = true;
    const prevText = zipBtnLabel.textContent;
    zipBtnLabel.textContent = `Bundling ${selected.length}...`;
    setStatus('Building ZIP...', 'orange');

    const host = (() => {
      try {
        return new URL(state.pageUrl).hostname.replace(/^www\./, '');
      } catch {
        return 'audio-tracks';
      }
    })();
    const zipName = `${host}-audio`;

    try {
      let blob;
      if (state.mode === 'local') {
        const res = await fetch('./api/download-zip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tracks: selected.map((t) => ({ url: t.url, filename: t.filename })),
            pageUrl: state.pageUrl,
            zipName,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `ZIP download failed (HTTP ${res.status}).`);
        }
        blob = await res.blob();
      } else {
        const entries = [];
        const failed = [];
        const used = new Map();
        for (let i = 0; i < selected.length; i++) {
          const track = selected[i];
          zipBtnLabel.textContent = `Fetching ${i + 1}/${selected.length}...`;
          try {
            const res = await fetch(track.url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buf = new Uint8Array(await res.arrayBuffer());
            let name = sanitizeFilename(track.filename, track.format || 'mp3');
            const lower = name.toLowerCase();
            if (used.has(lower)) {
              const count = used.get(lower) + 1;
              used.set(lower, count);
              const em = name.match(/(\.[^.]+)$/);
              const ext = em ? em[1] : '';
              name = `${ext ? name.slice(0, -ext.length) : name} (${count})${ext}`;
            } else {
              used.set(lower, 1);
            }
            entries.push({ name, data: buf });
          } catch (err) {
            failed.push(`${track.url} (${err?.message || 'CORS or network error'})`);
          }
        }
        if (entries.length === 0) {
          throw new Error('Could not fetch audio bytes directly due to CORS. Download tracks individually or run locally with npm start.');
        }
        if (failed.length > 0) {
          entries.push({
            name: 'DOWNLOAD_ERRORS.txt',
            data: new TextEncoder().encode(
              `Some tracks could not be downloaded in browser mode:\n\n${failed.map((f) => `- ${f}`).join('\n')}\n`
            ),
          });
        }
        blob = buildStoreZip(entries);
      }

      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${zipName}.zip`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      setStatus(`${state.tracks.length} found`, 'emerald');
      spawnToast('ZIP ready', `Downloaded ${zipName}.zip.`, 'success');
    } catch (err) {
      setStatus('ZIP error', 'rose');
      spawnToast('ZIP failed', err.message || 'Could not create ZIP archive.', 'error');
    } finally {
      downloadZipBtn.disabled = state.selectedIds.size === 0;
      zipBtnLabel.textContent = prevText;
      updateKpis();
    }
  });

  // Init
  updateSliderFill(playerSeek);
  updateSliderFill(playerVolume);
  initThemeSwitcher();
  initModeSwitcher();
  renderTracks();
  detectBackendMode();
})();
