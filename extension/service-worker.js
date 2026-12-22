'use strict';

const AUDIO_EXTENSIONS = [
  'mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'opus', 'wma', 'aiff', 'aif', 'weba', 'mp4a',
];
const AUDIO_EXT_SET = new Set(AUDIO_EXTENSIONS);
const BADGE_COLOR = '#ff7e33';
const MAX_TRACKS_PER_TAB = 300;

const GENERIC_FILENAMES = new Set([
  'audio', 'sound', 'track', 'song', 'file', 'download', 'stream', 'media', 'play', 'output', 'index',
]);

// Serializes concurrent read-modify-write operations on chrome.storage.session
let storageQueue = Promise.resolve();
function withStorageLock(fn) {
  const next = storageQueue.then(fn, fn);
  storageQueue = next.catch(() => {});
  return next;
}

function tabKey(tabId) {
  return `tab_${tabId}`;
}

function getHeader(headers, name) {
  if (!Array.isArray(headers)) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => h.name && h.name.toLowerCase() === target);
  return found && found.value ? String(found.value) : '';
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

function isAudioContentType(contentType) {
  if (!contentType) return false;
  return contentType.split(';')[0].trim().toLowerCase().startsWith('audio/');
}

function parseTotalBytes(headers) {
  const contentRange = getHeader(headers, 'content-range');
  if (contentRange) {
    const match = contentRange.match(/\/(\d+)\s*$/);
    if (match) return Number(match[1]);
  }
  const contentLength = getHeader(headers, 'content-length');
  if (contentLength && /^\d+$/.test(contentLength.trim())) {
    return Number(contentLength.trim());
  }
  return null;
}

function parseFilenameFromContentDisposition(cd) {
  if (!cd) return '';
  const utfMatch = cd.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\r\n]+)/);
  if (utfMatch) {
    try {
      return decodeURIComponent(utfMatch[1].trim().replace(/^["']|["']$/g, ''));
    } catch {
      // fall through
    }
  }
  const plainMatch = cd.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\r\n]+)/i);
  if (plainMatch) {
    return (plainMatch[1] || plainMatch[2] || '').trim();
  }
  return '';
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
    const safeExt = fallbackExt.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'mp3';
    clean = `${clean}.${safeExt}`;
  }
  if (clean.length > 140) {
    const extMatch = clean.match(/(\.[a-z0-9]{1,8})$/i);
    const ext = extMatch ? extMatch[1] : '';
    clean = clean.slice(0, 140 - ext.length).trim() + ext;
  }
  return clean;
}

function stripExt(name) {
  return String(name || '').replace(new RegExp(`\\.(${AUDIO_EXTENSIONS.join('|')})$`, 'i'), '').trim();
}

function isMeaningfulName(name) {
  const base = stripExt(name).toLowerCase();
  if (!base || base.length < 2) return false;
  if (GENERIC_FILENAMES.has(base)) return false;
  return true;
}

// Keep BOTH the real audio filename AND the human-readable page/JSON title
// so the user can toggle between them cleanly inside the popup!
function deriveTrackMeta(urlString, serverFilename, contextLabel, extHint) {
  let urlBasename = '';
  try {
    urlBasename = new URL(urlString).pathname.split('/').filter(Boolean).pop() || '';
    try {
      urlBasename = decodeURIComponent(urlBasename);
    } catch {
      // keep raw
    }
  } catch {
    // ignore
  }

  const ext = (extHint || getExtensionFromUrl(urlString) || '').toLowerCase();
  const cleanServer = serverFilename ? sanitizeFilename(serverFilename, ext || 'mp3') : '';
  const cleanUrlFile = urlBasename ? sanitizeFilename(urlBasename, ext || 'mp3') : '';
  const cleanCtx = String(contextLabel || '').replace(/\s+/g, ' ').trim().slice(0, 100);

  let rawFilename = '';
  if (cleanServer && isMeaningfulName(cleanServer)) {
    rawFilename = cleanServer;
  } else if (cleanUrlFile && isMeaningfulName(cleanUrlFile)) {
    rawFilename = cleanUrlFile;
  } else if (cleanCtx) {
    rawFilename = sanitizeFilename(cleanCtx, ext || 'mp3');
  } else {
    rawFilename = cleanServer || cleanUrlFile || sanitizeFilename('audio-track', ext || 'mp3');
  }

  const displayTitle = cleanCtx || rawFilename;
  const titledFilename = cleanCtx ? sanitizeFilename(cleanCtx, ext || 'mp3') : rawFilename;

  return {
    title: displayTitle,
    rawFilename,
    titledFilename,
    subtitle: cleanCtx && stripExt(rawFilename).toLowerCase() !== cleanCtx.toLowerCase() ? rawFilename : '',
    filename: rawFilename,
    format: ext || 'audio',
  };
}

function normalizeTrackUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.hash = '';
    return u.href;
  } catch {
    return '';
  }
}

async function updateBadge(tabId, count) {
  if (!Number.isInteger(tabId) || tabId < 0) return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR });
    await chrome.action.setBadgeText({
      tabId,
      text: count > 0 ? (count > 99 ? '99+' : String(count)) : '',
    });
  } catch {
    // tab may have been closed
  }
}

async function getStoredTracks(tabId) {
  const key = tabKey(tabId);
  const data = await chrome.storage.session.get(key);
  return Array.isArray(data[key]) ? data[key] : [];
}

async function upsertTracks(tabId, incoming) {
  if (!Number.isInteger(tabId) || tabId < 0 || !Array.isArray(incoming) || incoming.length === 0) {
    return [];
  }
  return withStorageLock(async () => {
    const key = tabKey(tabId);
    const current = await getStoredTracks(tabId);
    const byUrl = new Map(current.map((t) => [t.url, t]));
    let changed = false;

    for (const raw of incoming) {
      const url = normalizeTrackUrl(raw?.url);
      if (!url) continue;
      const ext = (raw.format || getExtensionFromUrl(url) || '').toLowerCase();
      const meta = deriveTrackMeta(url, raw.serverFilename || '', raw.labelHint || '', ext);

      if (byUrl.has(url)) {
        const existing = byUrl.get(url);
        if (raw.sizeBytes && (!existing.sizeBytes || raw.sizeBytes > existing.sizeBytes)) {
          existing.sizeBytes = raw.sizeBytes;
          changed = true;
        }
        if (raw.mimeType && !existing.mimeType) {
          existing.mimeType = raw.mimeType;
          changed = true;
        }
        if (existing.format === 'audio' && meta.format !== 'audio') {
          existing.format = meta.format;
          existing.rawFilename = meta.rawFilename;
          existing.filename = meta.rawFilename;
          changed = true;
        }
        if (raw.labelHint && (!existing.labelHint || existing.labelHint.length < 2)) {
          const updated = deriveTrackMeta(url, raw.serverFilename || existing.rawFilename, raw.labelHint, existing.format);
          existing.labelHint = raw.labelHint;
          existing.title = updated.title;
          existing.titledFilename = updated.titledFilename;
          existing.subtitle = updated.subtitle;
          changed = true;
        }
        if (raw.serverFilename && isMeaningfulName(raw.serverFilename)) {
          const updated = deriveTrackMeta(url, raw.serverFilename, existing.labelHint || '', existing.format);
          if (existing.rawFilename !== updated.rawFilename) {
            existing.rawFilename = updated.rawFilename;
            existing.filename = updated.rawFilename;
            existing.subtitle = updated.subtitle;
            changed = true;
          }
        }
        if (raw.source === 'network' && existing.source !== 'network') {
          existing.source = 'network';
          changed = true;
        }
        continue;
      }

      if (byUrl.size >= MAX_TRACKS_PER_TAB) break;

      byUrl.set(url, {
        id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        url,
        title: meta.title,
        subtitle: meta.subtitle,
        rawFilename: meta.rawFilename,
        titledFilename: meta.titledFilename,
        filename: meta.rawFilename,
        labelHint: raw.labelHint || '',
        format: meta.format,
        source: raw.source || 'network',
        mimeType: raw.mimeType || '',
        sizeBytes: raw.sizeBytes || null,
        addedAt: Date.now(),
      });
      changed = true;
    }

    const updated = Array.from(byUrl.values());
    if (changed) {
      await chrome.storage.session.set({ [key]: updated });
      await updateBadge(tabId, updated.length);
    }
    return updated;
  });
}

async function clearTabTracks(tabId) {
  return withStorageLock(async () => {
    const key = tabKey(tabId);
    await chrome.storage.session.remove(key);
    await updateBadge(tabId, 0);
  });
}

// Observe real audio network responses (including extensionless audio/* streams)
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const url = normalizeTrackUrl(details.url);
    if (!url) return;

    const ct = getHeader(details.responseHeaders, 'content-type');
    const urlExt = getExtensionFromUrl(url);
    const mimeExt = getExtensionFromContentType(ct);
    const isAudio = isAudioContentType(ct) || Boolean(urlExt);

    if (!isAudio) return;
    if (ct && /^(text\/html|application\/json|image\/|text\/css|application\/javascript)/i.test(ct.trim())) {
      return;
    }

    const cd = getHeader(details.responseHeaders, 'content-disposition');
    const cdName = parseFilenameFromContentDisposition(cd);
    const sizeBytes = parseTotalBytes(details.responseHeaders);

    upsertTracks(details.tabId, [
      {
        url,
        source: 'network',
        format: urlExt || mimeExt || 'audio',
        mimeType: ct ? ct.split(';')[0].trim().toLowerCase() : '',
        sizeBytes,
        serverFilename: cdName || '',
      },
    ]).catch((err) => console.error('Failed to store audio track:', err));
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await clearTabTracks(tabId);
  await chrome.storage.session.remove(`last_url_${tabId}`);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.url) {
    const key = `last_url_${tabId}`;
    const prev = await chrome.storage.session.get(key);
    const nextNoHash = changeInfo.url.split('#')[0];
    if (prev[key] && prev[key] !== nextNoHash) {
      await clearTabTracks(tabId);
    }
    await chrome.storage.session.set({ [key]: nextNoHash });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      const tabId = Number.isInteger(Number(message?.tabId))
        ? Number(message.tabId)
        : sender?.tab?.id;

      if (message?.type === 'reportTracks') {
        if (Number.isInteger(tabId) && tabId >= 0 && Array.isArray(message.tracks)) {
          await upsertTracks(tabId, message.tracks);
        }
        sendResponse({ ok: true });
        return;
      }

      if (message?.type === 'getTracks') {
        const tracks = Number.isInteger(tabId) && tabId >= 0 ? await getStoredTracks(tabId) : [];
        sendResponse({ ok: true, tracks });
        return;
      }

      if (message?.type === 'clearTracks') {
        if (Number.isInteger(tabId) && tabId >= 0) await clearTabTracks(tabId);
        sendResponse({ ok: true, tracks: [] });
        return;
      }

      if (message?.type === 'scanTab') {
        if (!Number.isInteger(tabId) || tabId < 0) {
          sendResponse({ ok: false, error: 'Invalid tab.' });
          return;
        }
        try {
          await chrome.scripting.executeScript({
            target: { tabId, allFrames: true },
            files: ['content-scanner.js'],
          });
        } catch {
          // Restricted pages cannot be injected — still return stored tracks
        }
        await new Promise((r) => setTimeout(r, 300));
        const tracks = await getStoredTracks(tabId);
        sendResponse({ ok: true, tracks });
        return;
      }

      if (message?.type === 'downloadTrack') {
        const url = normalizeTrackUrl(message?.url);
        if (!url) {
          sendResponse({ ok: false, error: 'Invalid audio URL.' });
          return;
        }
        const ext = getExtensionFromUrl(url) || 'mp3';
        const filename = sanitizeFilename(message?.filename || 'audio-track', ext);
        const downloadId = await chrome.downloads.download({
          url,
          filename,
          conflictAction: 'uniquify',
        });
        sendResponse({ ok: true, downloadId });
        return;
      }

      sendResponse({ ok: false, error: 'Unknown message type.' });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || 'Unexpected extension error.' });
    }
  })();
  return true;
});
