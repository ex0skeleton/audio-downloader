const http = require('node:http');
const path = require('node:path');
const { Readable } = require('node:stream');
const express = require('express');
const cheerio = require('cheerio');
const { ZipArchive } = require('archiver');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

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

const MAX_TRACKS_HEAD_CHECK = 60;
const HEAD_CONCURRENCY = 8;
const MAX_ZIP_TRACKS = 100;
const MAX_FILE_BYTES = 200 * 1024 * 1024; // 200 MB per file

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Basic security headers for the local UI
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, mode: 'local' });
});

app.get('/', (req, res) => {
  res.sendFile('index.html', { root: __dirname });
});
app.get('/styles.css', (req, res) => {
  res.sendFile('styles.css', { root: __dirname });
});
app.get('/app.js', (req, res) => {
  res.sendFile('app.js', { root: __dirname });
});

function parseHttpUrl(raw, base) {
  if (!raw || typeof raw !== 'string') return null;
  let trimmed = raw.trim();
  if (!trimmed) return null;

  // Handle protocol-relative URLs
  if (trimmed.startsWith('//') && base) {
    try {
      trimmed = new URL(base).protocol + trimmed;
    } catch {
      return null;
    }
  }

  try {
    const parsed = base ? new URL(trimmed, base) : new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    parsed.hash = '';
    return parsed;
  } catch {
    return null;
  }
}

function getExtensionFromUrl(urlString) {
  try {
    const u = new URL(urlString);
    const pathname = u.pathname;
    const match = pathname.match(/\.([a-z0-9]+)$/i);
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

function isAudioContentType(contentType) {
  if (!contentType) return false;
  const mime = contentType.split(';')[0].trim().toLowerCase();
  return mime.startsWith('audio/');
}

function decodeHtmlEntitiesLightweight(str) {
  return str
    .replace(/\\u0026/gi, '&')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\//g, '/')
    .replace(/&amp;/gi, '&');
}

function sanitizeFilename(name, fallbackExt = 'mp3') {
  let clean = String(name || '').trim();
  // Remove URL query/hash if accidentally passed
  clean = clean.split('?')[0].split('#')[0];
  // Decode percent-encoding safely
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // keep raw if malformed percent sequence
  }
  // Strip any directory components
  clean = clean.replace(/^.*[\\/]/, '');
  // Replace control chars and Windows-forbidden chars
  clean = clean
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[. ]+|[. ]+$/g, '');

  if (!clean) clean = 'audio-track';

  // Ensure valid length
  if (clean.length > 140) {
    const extMatch = clean.match(/(\.[a-z0-9]{1,8})$/i);
    const ext = extMatch ? extMatch[1] : '';
    clean = clean.slice(0, 140 - ext.length).trim() + ext;
  }

  // Ensure an extension
  const hasAudioExt = new RegExp(`\\.(${AUDIO_EXTENSIONS.join('|')})$`, 'i').test(clean);
  if (!hasAudioExt && fallbackExt) {
    const safeExt = fallbackExt.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp3';
    clean = `${clean}.${safeExt}`;
  }

  // Avoid Windows reserved device names
  const baseOnly = clean.replace(/\.[^.]+$/, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(baseOnly)) {
    clean = `track-${clean}`;
  }

  return clean;
}

function deriveTitleAndFilename(urlString, labelHint, extHint) {
  let rawBasename = '';
  try {
    const u = new URL(urlString);
    rawBasename = u.pathname.split('/').filter(Boolean).pop() || '';
    try {
      rawBasename = decodeURIComponent(rawBasename);
    } catch {
      // keep raw
    }
  } catch {
    // ignore
  }

  const ext = (extHint || getExtensionFromUrl(urlString) || '').toLowerCase();
  const baseNoExt = rawBasename
    ? rawBasename.replace(new RegExp(`\\.(${AUDIO_EXTENSIONS.join('|')})$`, 'i'), '')
    : '';
  const cleanedLabel = (labelHint || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  const humanFromFile = baseNoExt
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const title = cleanedLabel || humanFromFile || rawBasename || 'Audio Track';
  const filenameBase = cleanedLabel || rawBasename || 'audio-track';
  const filename = sanitizeFilename(filenameBase, ext || 'mp3');

  return { title, filename, format: ext || 'audio' };
}

function contentDispositionHeader(filename) {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function buildFetchHeaders(refererUrl, rangeHeader) {
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: '*/*',
  };
  if (refererUrl) {
    const parsedRef = parseHttpUrl(refererUrl);
    if (parsedRef) {
      headers.Referer = parsedRef.href;
    }
  }
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }
  return headers;
}

function findNearbyLabel($, el) {
  const $el = $(el);
  const direct =
    $el.attr('title') ||
    $el.attr('aria-label') ||
    $el.attr('data-title') ||
    $el.attr('data-name') ||
    $el.attr('download');
  if (direct && direct.trim()) return direct.trim();

  const text = $el.text().replace(/\s+/g, ' ').trim();
  if (text && text.length <= 120) return text;

  const $figure = $el.closest('figure');
  if ($figure.length) {
    const caption = $figure.find('figcaption').first().text().replace(/\s+/g, ' ').trim();
    if (caption && caption.length <= 120) return caption;
  }

  return '';
}

function extractAudioTracks(html, pageUrl) {
  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().replace(/\s+/g, ' ').trim();
  const seen = new Map();

  function addTrack(rawUrl, source, labelHint, typeHint) {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    const cleaned = decodeHtmlEntitiesLightweight(rawUrl.trim());
    if (!cleaned || /^(data:|blob:|javascript:|mailto:)/i.test(cleaned)) return;

    const parsed = parseHttpUrl(cleaned, pageUrl);
    if (!parsed) return;

    const urlExt = getExtensionFromUrl(parsed.href);
    const typeExt = getExtensionFromContentType(typeHint);
    const isExplicitAudioElement =
      source === '<audio>' || source === '<source>' || source === '<meta>' || source === '<link>';
    const looksLikeAudio = Boolean(urlExt || typeExt || isAudioContentType(typeHint));

    if (!looksLikeAudio && !isExplicitAudioElement) return;
    // Skip obvious non-audio media extensions even if inside <source>
    if (source === '<source>' && /\.(mp4|m4v|mov|avi|mkv|webm|ogv|jpg|jpeg|png|webp|gif|svg|css|js|html?|php)(\?|$)/i.test(parsed.pathname) && !isAudioContentType(typeHint)) {
      return;
    }

    const key = parsed.href;
    if (seen.has(key)) {
      const existing = seen.get(key);
      if (!existing.labelHint && labelHint) {
        existing.labelHint = labelHint;
      }
      if (!existing.mimeType && typeHint && isAudioContentType(typeHint)) {
        existing.mimeType = typeHint.split(';')[0].trim().toLowerCase();
      }
      return;
    }

    const ext = urlExt || typeExt || '';
    seen.set(key, {
      url: parsed.href,
      source,
      labelHint: labelHint || '',
      format: ext || 'audio',
      mimeType: typeHint ? typeHint.split(';')[0].trim().toLowerCase() : '',
    });
  }

  // 1. <audio> elements
  $('audio').each((_, el) => {
    const $el = $(el);
    const label = findNearbyLabel($, el);
    for (const attr of ['src', 'data-src', 'data-audio', 'data-url', 'data-file', 'data-mp3']) {
      const val = $el.attr(attr);
      if (val) addTrack(val, '<audio>', label, $el.attr('type'));
    }
    $el.find('source').each((__, srcEl) => {
      const $src = $(srcEl);
      const srcLabel = findNearbyLabel($, srcEl) || label;
      const val = $src.attr('src') || $src.attr('data-src');
      if (val) addTrack(val, '<source>', srcLabel, $src.attr('type'));
    });
  });

  // 2. Standalone <source> elements with audio type or audio extension
  $('source').each((_, el) => {
    const $el = $(el);
    const val = $el.attr('src') || $el.attr('data-src');
    const type = $el.attr('type') || '';
    if (val && (isAudioContentType(type) || AUDIO_EXT_REGEX.test(val))) {
      addTrack(val, '<source>', findNearbyLabel($, el), type);
    }
  });

  // 3. <a> anchor links pointing to direct audio files
  $('a[href]').each((_, el) => {
    const $el = $(el);
    const href = $el.attr('href');
    if (href && AUDIO_EXT_REGEX.test(href)) {
      addTrack(href, '<a>', findNearbyLabel($, el), $el.attr('type'));
    }
  });

  // 4. <link> preload/alternate audio tags
  $('link[href]').each((_, el) => {
    const $el = $(el);
    const href = $el.attr('href');
    const asAttr = ($el.attr('as') || '').toLowerCase();
    const typeAttr = $el.attr('type') || '';
    if (
      href &&
      (asAttr === 'audio' || isAudioContentType(typeAttr) || AUDIO_EXT_REGEX.test(href))
    ) {
      addTrack(href, '<link>', $el.attr('title') || '', typeAttr);
    }
  });

  // 5. <meta> tags (Open Graph audio, Twitter player stream)
  $(
    'meta[property="og:audio"], meta[property="og:audio:url"], meta[property="og:audio:secure_url"], meta[name="twitter:player:stream"]'
  ).each((_, el) => {
    const $el = $(el);
    const content = $el.attr('content');
    if (content) {
      const ogType = $('meta[property="og:audio:type"]').attr('content') || '';
      addTrack(content, '<meta>', pageTitle, ogType);
    }
  });

  // 6. data-* attributes on any element referencing audio files
  $('*').each((_, el) => {
    const attribs = el.attribs || {};
    for (const [attrName, attrVal] of Object.entries(attribs)) {
      if (attrName.startsWith('data-') && attrVal && AUDIO_EXT_REGEX.test(attrVal)) {
        addTrack(attrVal, 'data-attr', findNearbyLabel($, el), '');
      }
    }
  });

  // 7. Inline scripts & JSON-LD (plus raw HTML text for embedded audio URLs)
  const textBlobs = [];
  $('script').each((_, el) => {
    const content = $(el).html();
    if (content) textBlobs.push(content);
  });
  textBlobs.push(html);

  for (const blob of textBlobs) {
    const normalized = decodeHtmlEntitiesLightweight(blob);
    let match;
    ABSOLUTE_AUDIO_URL_REGEX.lastIndex = 0;
    while ((match = ABSOLUTE_AUDIO_URL_REGEX.exec(normalized)) !== null) {
      addTrack(match[0], 'script/html', '', '');
    }
    RELATIVE_AUDIO_URL_REGEX.lastIndex = 0;
    while ((match = RELATIVE_AUDIO_URL_REGEX.exec(normalized)) !== null) {
      addTrack(match[1], 'script/html', '', '');
    }
  }

  // Build final track objects
  const tracks = [];
  const usedFilenames = new Map();
  for (const raw of seen.values()) {
    const derived = deriveTitleAndFilename(raw.url, raw.labelHint, raw.format);
    let uniqueFilename = derived.filename;
    const lower = uniqueFilename.toLowerCase();
    if (usedFilenames.has(lower)) {
      const count = usedFilenames.get(lower) + 1;
      usedFilenames.set(lower, count);
      const extMatch = uniqueFilename.match(/(\.[^.]+)$/);
      const ext = extMatch ? extMatch[1] : '';
      const base = ext ? uniqueFilename.slice(0, -ext.length) : uniqueFilename;
      uniqueFilename = `${base} (${count})${ext}`;
    } else {
      usedFilenames.set(lower, 1);
    }

    tracks.push({
      id: `trk_${tracks.length + 1}`,
      url: raw.url,
      title: derived.title,
      filename: uniqueFilename,
      format: derived.format,
      source: raw.source,
      mimeType: raw.mimeType || '',
      sizeBytes: null,
      status: 'detected',
    });
  }

  return { pageTitle, tracks };
}

async function fetchTrackMetadata(track, refererUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(track.url, {
      method: 'HEAD',
      redirect: 'follow',
      headers: buildFetchHeaders(refererUrl),
      signal: controller.signal,
    });
    if (res.ok) {
      const cl = res.headers.get('content-length');
      const ct = res.headers.get('content-type');
      if (cl && /^\d+$/.test(cl)) {
        track.sizeBytes = Number(cl);
      }
      if (ct) {
        const mime = ct.split(';')[0].trim().toLowerCase();
        track.mimeType = mime;
        const ext = getExtensionFromContentType(mime);
        if (ext && (!track.format || track.format === 'audio')) {
          track.format = ext;
          track.filename = sanitizeFilename(track.filename, ext);
        }
      }
      track.status = 'verified';
    } else {
      track.status = `http_${res.status}`;
    }
  } catch {
    track.status = 'unverified';
  } finally {
    clearTimeout(timer);
  }
}

async function enrichTracksWithMetadata(tracks, refererUrl) {
  const subset = tracks.slice(0, MAX_TRACKS_HEAD_CHECK);
  let idx = 0;
  async function worker() {
    while (idx < subset.length) {
      const current = subset[idx++];
      await fetchTrackMetadata(current, refererUrl);
    }
  }
  const workers = Array.from(
    { length: Math.min(HEAD_CONCURRENCY, subset.length) },
    () => worker()
  );
  await Promise.all(workers);
}

app.post('/api/scan', async (req, res) => {
  const rawUrl = req.body?.url;
  let normalizedInput = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!normalizedInput) {
    return res.status(400).json({ error: 'Please enter a website URL.' });
  }
  // Reject explicit non-http(s) schemes (allow host:port like localhost:3000)
  const schemeMatch = normalizedInput.match(/^([a-z][a-z0-9+.-]*):/i);
  if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
    const rest = normalizedInput.slice(schemeMatch[0].length);
    if (!/^\d+(?:\/|$)/.test(rest)) {
      return res.status(400).json({
        error: 'Only http:// and https:// URLs are supported.',
      });
    }
    normalizedInput = 'http://' + normalizedInput;
  } else if (!/^https?:\/\//i.test(normalizedInput)) {
    normalizedInput = 'https://' + normalizedInput;
  }

  const parsedTarget = parseHttpUrl(normalizedInput);
  if (!parsedTarget) {
    return res.status(400).json({
      error: 'Please enter a valid http:// or https:// URL.',
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(parsedTarget.href, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,audio/*;q=0.8,*/*;q=0.7',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return res.status(502).json({
        error: `Could not load the website (HTTP ${response.status} ${response.statusText}).`,
      });
    }

    const finalUrl = response.url || parsedTarget.href;
    const contentType = response.headers.get('content-type') || '';

    // Direct audio URL pasted directly
    if (isAudioContentType(contentType)) {
      const ext = getExtensionFromContentType(contentType) || getExtensionFromUrl(finalUrl) || 'mp3';
      const derived = deriveTitleAndFilename(finalUrl, '', ext);
      const cl = response.headers.get('content-length');
      // Cancel body download since we only needed headers
      if (response.body) {
        response.body.cancel().catch(() => {});
      }
      return res.json({
        pageUrl: finalUrl,
        pageTitle: derived.title,
        tracks: [
          {
            id: 'trk_1',
            url: finalUrl,
            title: derived.title,
            filename: derived.filename,
            format: derived.format,
            source: 'direct',
            mimeType: contentType.split(';')[0].trim().toLowerCase(),
            sizeBytes: cl && /^\d+$/.test(cl) ? Number(cl) : null,
            status: 'verified',
          },
        ],
      });
    }

    const html = await response.text();
    const { pageTitle, tracks } = extractAudioTracks(html, finalUrl);

    if (tracks.length > 0) {
      await enrichTracksWithMetadata(tracks, finalUrl);
    }

    return res.json({
      pageUrl: finalUrl,
      pageTitle: pageTitle || new URL(finalUrl).hostname,
      tracks,
    });
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    return res.status(502).json({
      error: isAbort
        ? 'Scanning timed out after 20 seconds. Make sure the URL is reachable.'
        : `Could not fetch that URL: ${err?.message || 'Network error.'}`,
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.get('/api/proxy', async (req, res) => {
  const target = parseHttpUrl(req.query.url);
  if (!target) {
    return res.status(400).json({ error: 'Invalid audio URL.' });
  }

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const upstream = await fetch(target.href, {
      method: 'GET',
      redirect: 'follow',
      headers: buildFetchHeaders(req.query.page, req.headers.range),
      signal: controller.signal,
    });

    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status).end();
    }

    res.status(upstream.status);
    for (const h of ['content-type', 'content-length', 'accept-ranges', 'content-range']) {
      const val = upstream.headers.get(h);
      if (val) res.setHeader(h, val);
    }
    if (!upstream.headers.get('content-type')) {
      res.setHeader('Content-Type', 'audio/mpeg');
    }

    if (!upstream.body) return res.end();
    const nodeStream = Readable.fromWeb(upstream.body);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502);
      res.end();
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ error: 'Failed to stream audio preview.' });
    } else {
      res.end();
    }
  }
});

app.get('/api/download', async (req, res) => {
  const target = parseHttpUrl(req.query.url);
  if (!target) {
    return res.status(400).json({ error: 'Invalid audio URL.' });
  }

  const ext = getExtensionFromUrl(target.href) || 'mp3';
  const requestedName = typeof req.query.filename === 'string' ? req.query.filename : '';
  const filename = sanitizeFilename(
    requestedName || deriveTitleAndFilename(target.href, '', ext).filename,
    ext
  );

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const upstream = await fetch(target.href, {
      method: 'GET',
      redirect: 'follow',
      headers: buildFetchHeaders(req.query.page),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: `Failed to download track (HTTP ${upstream.status}).`,
      });
    }

    const ct = upstream.headers.get('content-type') || 'application/octet-stream';
    const cl = upstream.headers.get('content-length');
    const derivedExt = getExtensionFromContentType(ct) || ext;
    const finalName = sanitizeFilename(filename, derivedExt);

    res.setHeader('Content-Type', ct);
    res.setHeader('Content-Disposition', contentDispositionHeader(finalName));
    if (cl && /^\d+$/.test(cl)) {
      res.setHeader('Content-Length', cl);
    }

    if (!upstream.body) return res.end();
    const nodeStream = Readable.fromWeb(upstream.body);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502);
      res.end();
    });
    nodeStream.pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(502).json({ error: err?.message || 'Failed to download audio.' });
    } else {
      res.end();
    }
  }
});

app.post('/api/download-zip', async (req, res) => {
  const incoming = Array.isArray(req.body?.tracks) ? req.body.tracks : [];
  const pageUrl = typeof req.body?.pageUrl === 'string' ? req.body.pageUrl : '';
  const rawZipName = typeof req.body?.zipName === 'string' ? req.body.zipName : 'audio-tracks';

  if (incoming.length === 0) {
    return res.status(400).json({ error: 'No tracks selected for ZIP download.' });
  }
  if (incoming.length > MAX_ZIP_TRACKS) {
    return res.status(400).json({
      error: `Please select at most ${MAX_ZIP_TRACKS} tracks per ZIP download.`,
    });
  }

  const validTracks = [];
  for (const item of incoming) {
    const parsed = parseHttpUrl(item?.url);
    if (!parsed) continue;
    validTracks.push({
      url: parsed.href,
      filename: typeof item?.filename === 'string' ? item.filename : '',
    });
  }

  if (validTracks.length === 0) {
    return res.status(400).json({ error: 'No valid audio URLs provided.' });
  }

  const safeZipBase = sanitizeFilename(rawZipBaseName(rawZipName), '').replace(/\.[^.]+$/, '');
  const zipFilename = `${safeZipBase || 'audio-tracks'}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', contentDispositionHeader(zipFilename));

  const archive = new ZipArchive({ zlib: { level: 5 } });
  const failed = [];
  const usedNames = new Map();

  archive.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    } else {
      res.destroy(err);
    }
  });

  archive.pipe(res);

  let addedCount = 0;

  for (const track of validTracks) {
    if (res.writableEnded || res.destroyed) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const upstream = await fetch(track.url, {
        method: 'GET',
        redirect: 'follow',
        headers: buildFetchHeaders(pageUrl),
        signal: controller.signal,
      });

      if (!upstream.ok || !upstream.body) {
        failed.push(`${track.url} (HTTP ${upstream.status})`);
        continue;
      }

      const cl = upstream.headers.get('content-length');
      if (cl && /^\d+$/.test(cl) && Number(cl) > MAX_FILE_BYTES) {
        if (upstream.body) upstream.body.cancel().catch(() => {});
        failed.push(`${track.url} (exceeds 200 MB limit)`);
        continue;
      }

      const ct = upstream.headers.get('content-type') || '';
      const ext = getExtensionFromUrl(track.url) || getExtensionFromContentType(ct) || 'mp3';
      let entryName = sanitizeFilename(
        track.filename || deriveTitleAndFilename(track.url, '', ext).filename,
        ext
      );

      const lower = entryName.toLowerCase();
      if (usedNames.has(lower)) {
        const count = usedNames.get(lower) + 1;
        usedNames.set(lower, count);
        const extMatch = entryName.match(/(\.[^.]+)$/);
        const e = extMatch ? extMatch[1] : '';
        const base = e ? entryName.slice(0, -e.length) : entryName;
        entryName = `${base} (${count})${e}`;
      } else {
        usedNames.set(lower, 1);
      }

      const buffer = await readBodyWithLimit(upstream.body, MAX_FILE_BYTES);
      archive.append(buffer, { name: entryName });
      addedCount++;
    } catch (err) {
      failed.push(`${track.url} (${err?.message || 'download failed'})`);
    } finally {
      clearTimeout(timer);
    }
  }

  if (failed.length > 0) {
    archive.append(
      `Some tracks could not be downloaded:\n\n${failed.map((f) => `- ${f}`).join('\n')}\n`,
      { name: 'DOWNLOAD_ERRORS.txt' }
    );
  } else if (addedCount === 0) {
    archive.append('No audio files could be retrieved.\n', { name: 'DOWNLOAD_ERRORS.txt' });
  }

  await archive.finalize();
});

function rawZipBaseName(name) {
  return String(name || 'audio-tracks')
    .replace(/\.zip$/i, '')
    .replace(/[^a-z0-9._ -]+/gi, '-')
    .trim();
}

async function readBodyWithLimit(webStream, maxBytes) {
  const reader = webStream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('File exceeds 200 MB limit');
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, total);
  } finally {
    reader.releaseLock();
  }
}

function startServer() {
  const server = http.createServer(app);
  server.listen(PORT, HOST, () => {
    console.log(`Audio Catcher running at http://${HOST}:${PORT}`);
  });
  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer, extractAudioTracks, sanitizeFilename };
