(() => {
  'use strict';

  const state = {
    tabId: null,
    tabUrl: '',
    tracks: [],
    selectedIds: new Set(),
    activeFormat: 'all',
    searchQuery: '',
    nameMode: 'title', // 'title' | 'file'
    overlayEnabled: true,
    playingId: null,
    activeBlobUrl: null,
    previewFallbackTried: false,
  };

  const countBadge = document.getElementById('countBadge');
  const tabHost = document.getElementById('tabHost');
  const rescanBtn = document.getElementById('rescanBtn');
  const clearBtn = document.getElementById('clearBtn');
  const searchInput = document.getElementById('searchInput');
  const nameModeBtn = document.getElementById('nameModeBtn');
  const overlayToggleBtn = document.getElementById('overlayToggleBtn');
  const formatBar = document.getElementById('formatBar');
  const formatTrack = document.getElementById('formatTrack');
  const trackList = document.getElementById('trackList');
  const emptyState = document.getElementById('emptyState');
  const emptyTitle = document.getElementById('emptyTitle');
  const emptyDesc = document.getElementById('emptyDesc');
  const selectAllCheckbox = document.getElementById('selectAllCheckbox');
  const selectionSummary = document.getElementById('selectionSummary');
  const downloadSelectedBtn = document.getElementById('downloadSelectedBtn');
  const zipSelectedBtn = document.getElementById('zipSelectedBtn');

  const playerBar = document.getElementById('playerBar');
  const playerToggleBtn = document.getElementById('playerToggleBtn');
  const playIcon = document.getElementById('playIcon');
  const pauseIcon = document.getElementById('pauseIcon');
  const playerTitle = document.getElementById('playerTitle');
  const playerCurrent = document.getElementById('playerCurrent');
  const playerDuration = document.getElementById('playerDuration');
  const playerSeek = document.getElementById('playerSeek');
  const playerCloseBtn = document.getElementById('playerCloseBtn');
  const audioEl = document.getElementById('audioEl');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2600);
  }

  function formatBytes(bytes) {
    if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let v = bytes;
    while (v >= 1024 && i < units.length - 1) {
      v /= 1024;
      i++;
    }
    return `${v < 10 && i > 0 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const t = Math.floor(sec);
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  }

  function updateSlider(el) {
    const min = parseFloat(el.min || '0');
    const max = parseFloat(el.max || '100');
    const val = parseFloat(el.value || '0');
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--progress', `${Math.max(0, Math.min(100, pct))}%`);
  }

  function getFormatTone(fmt) {
    const f = String(fmt || '').toLowerCase();
    if (f === 'mp3' || f === 'aac' || f === 'm4a') return 'orange';
    if (f === 'wav' || f === 'flac' || f === 'aiff') return 'emerald';
    if (f === 'ogg' || f === 'opus' || f === 'weba') return 'sky';
    return 'teal';
  }

  // Zero-dependency CRC32 + STORE ZIP builder
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildStoreZip(entries) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const data = entry.data;
      const crc = crc32(data);
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      localParts.push(local, data);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);
      offset += local.length + data.length;
    }
    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' });
  }

  function makeSvg(paths, viewBox = '0 0 24 24', fill = 'none', size = 13) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('fill', fill);
    if (fill === 'none') {
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
    }
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of paths) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      svg.append(el);
    }
    return svg;
  }

  function getDisplayName(track) {
    if (state.nameMode === 'file') return track.rawFilename || track.filename || track.title;
    return track.title || track.rawFilename || track.filename;
  }

  function getDownloadFilename(track) {
    if (state.nameMode === 'file') return track.rawFilename || track.filename || track.title;
    return track.titledFilename || track.rawFilename || track.filename;
  }

  function getSubtitle(track) {
    const primary = getDisplayName(track);
    if (state.nameMode === 'file') {
      return track.labelHint && track.labelHint !== primary ? track.labelHint : '';
    }
    return track.subtitle && track.subtitle !== primary ? track.subtitle : '';
  }

  function getVisibleTracks() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.tracks.filter((t) => {
      if (state.activeFormat !== 'all' && t.format !== state.activeFormat) return false;
      if (q) {
        const hay = `${t.title} ${t.subtitle || ''} ${t.rawFilename || ''} ${t.filename} ${t.format} ${t.source} ${t.url}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function positionPill() {
    const pill = formatTrack.querySelector('.sliding-pill');
    const selected = formatTrack.querySelector('.sliding-tab-btn.is-selected');
    if (!pill || !selected) return;
    pill.style.width = `${selected.offsetWidth}px`;
    pill.style.transform = `translateX(${selected.offsetLeft}px)`;
  }

  function renderFormats() {
    formatTrack.querySelectorAll('.sliding-tab-btn').forEach((b) => b.remove());
    if (state.tracks.length === 0) {
      formatBar.hidden = true;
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
    if (!tabs.some((tab) => tab.key === state.activeFormat)) state.activeFormat = 'all';

    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sliding-tab-btn';
      if (tab.key === state.activeFormat) btn.classList.add('is-selected');
      btn.dataset.format = tab.key;
      btn.textContent = tab.label;
      btn.addEventListener('click', () => {
        state.activeFormat = tab.key;
        formatTrack.querySelectorAll('.sliding-tab-btn').forEach((b) => {
          b.classList.toggle('is-selected', b.dataset.format === tab.key);
        });
        positionPill();
        render();
      });
      formatTrack.append(btn);
    }
    formatBar.hidden = tabs.length <= 2;
    requestAnimationFrame(positionPill);
  }

  function render() {
    countBadge.textContent = `${state.tracks.length} found`;
    const visible = getVisibleTracks();

    // Keep selection clean when tracks change
    const validIds = new Set(state.tracks.map((t) => t.id));
    for (const id of Array.from(state.selectedIds)) {
      if (!validIds.has(id)) state.selectedIds.delete(id);
    }

    const selCount = state.selectedIds.size;
    selectionSummary.textContent = `${selCount} selected`;
    downloadSelectedBtn.disabled = selCount === 0;
    zipSelectedBtn.disabled = selCount === 0;
    zipSelectedBtn.textContent = selCount > 0 ? `Save ZIP (${selCount})` : 'Save ZIP';

    trackList.replaceChildren();
    if (visible.length === 0) {
      trackList.hidden = true;
      emptyState.hidden = false;
      selectAllCheckbox.checked = false;
      selectAllCheckbox.indeterminate = false;
      if (state.tracks.length === 0) {
        emptyTitle.textContent = 'No audio caught yet';
        emptyDesc.textContent =
          'Play a sound on this page or click Rescan to catch embedded and network audio files.';
      } else {
        emptyTitle.textContent = 'No matches';
        emptyDesc.textContent = 'Clear your search or switch the format filter.';
      }
      return;
    }

    trackList.hidden = false;
    emptyState.hidden = true;
    const allVis = visible.every((t) => state.selectedIds.has(t.id));
    const someVis = visible.some((t) => state.selectedIds.has(t.id));
    selectAllCheckbox.checked = allVis;
    selectAllCheckbox.indeterminate = !allVis && someVis;

    const frag = document.createDocumentFragment();
    for (const track of visible) {
      const row = document.createElement('div');
      const isPlaying = state.playingId === track.id && !audioEl.paused;
      row.className = `track-row${state.playingId === track.id ? ' is-playing' : ''}`;

      const primary = getDisplayName(track);
      const secondary = getSubtitle(track);
      const dlFilename = getDownloadFilename(track);

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'glass-check';
      cb.checked = state.selectedIds.has(track.id);
      cb.setAttribute('aria-label', `Select ${primary}`);
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedIds.add(track.id);
        else state.selectedIds.delete(track.id);
        render();
      });

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = `${isPlaying ? 'btn-active' : 'btn-passive'} play-circle`;
      playBtn.setAttribute('aria-label', isPlaying ? `Pause ${primary}` : `Play ${primary}`);
      playBtn.append(
        makeSvg(
          isPlaying
            ? [['rect', { x: '6', y: '4', width: '4', height: '16', rx: '1' }], ['rect', { x: '14', y: '4', width: '4', height: '16', rx: '1' }]]
            : [['polygon', { points: '7 4 20 12 7 20 7 4' }]],
          '0 0 24 24',
          'currentColor',
          11
        )
      );
      playBtn.addEventListener('click', () => togglePlay(track));

      const info = document.createElement('div');
      info.className = 'track-info';
      const title = document.createElement('div');
      title.className = 'track-title';
      title.textContent = primary;
      title.title = [primary, secondary, track.url].filter(Boolean).join('\n');

      info.append(title);
      if (secondary) {
        const sub = document.createElement('div');
        sub.className = 'track-subtitle';
        sub.textContent = secondary;
        sub.title = secondary;
        info.append(sub);
      }

      const meta = document.createElement('div');
      meta.className = 'track-meta';
      const fmtPill = document.createElement('span');
      fmtPill.className = `pill pill-${getFormatTone(track.format)}`;
      fmtPill.textContent = (track.format || 'audio').toUpperCase();
      const srcPill = document.createElement('span');
      srcPill.className = 'pill pill-teal';
      srcPill.textContent = track.source;
      meta.append(fmtPill, srcPill);
      const sz = formatBytes(track.sizeBytes);
      if (sz) {
        const sizeEl = document.createElement('span');
        sizeEl.className = 'size-text';
        sizeEl.textContent = sz;
        meta.append(sizeEl);
      }
      info.append(meta);

      const actions = document.createElement('div');
      actions.className = 'row-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn-passive icon-btn-sm';
      copyBtn.title = 'Copy URL';
      copyBtn.setAttribute('aria-label', `Copy URL for ${track.title}`);
      copyBtn.append(
        makeSvg([
          ['rect', { x: '9', y: '9', width: '13', height: '13', rx: '2' }],
          ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }],
        ], '0 0 24 24', 'none', 12)
      );
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(track.url);
          showToast('Copied audio URL');
        } catch {
          showToast('Copy failed');
        }
      });

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn-active-tinted icon-btn-sm';
      dlBtn.title = `Download ${dlFilename}`;
      dlBtn.setAttribute('aria-label', `Download ${primary}`);
      dlBtn.append(
        makeSvg([
          ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
          ['polyline', { points: '7 10 12 15 17 10' }],
          ['line', { x1: '12', y1: '15', x2: '12', y2: '3' }],
        ], '0 0 24 24', 'none', 12)
      );
      dlBtn.addEventListener('click', async () => {
        const res = await chrome.runtime.sendMessage({
          type: 'downloadTrack',
          url: track.url,
          filename: dlFilename,
        });
        showToast(res?.ok ? `Saving ${dlFilename}` : res?.error || 'Download failed');
      });

      actions.append(copyBtn, dlBtn);
      row.append(cb, playBtn, info, actions);
      frag.append(row);
    }
    trackList.append(frag);
  }

  function revokeActiveBlob() {
    if (state.activeBlobUrl) {
      URL.revokeObjectURL(state.activeBlobUrl);
      state.activeBlobUrl = null;
    }
  }

  async function tryBlobPreviewFallback(track) {
    if (!track || state.previewFallbackTried || state.playingId !== track.id) return false;
    state.previewFallbackTried = true;
    try {
      // Omit credentials by default so wildcard CORS (`Access-Control-Allow-Origin: *`) succeeds
      const res = await fetch(track.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (state.playingId !== track.id) return false;
      revokeActiveBlob();
      const blobUrl = URL.createObjectURL(blob);
      state.activeBlobUrl = blobUrl;
      audioEl.src = blobUrl;
      await audioEl.play();
      return true;
    } catch {
      showToast('Host blocks external preview — play it on the page');
      return false;
    }
  }

  function togglePlay(track) {
    if (state.playingId === track.id) {
      if (audioEl.paused) {
        audioEl.play().catch(() => tryBlobPreviewFallback(track));
      } else {
        audioEl.pause();
      }
      return;
    }
    revokeActiveBlob();
    state.playingId = track.id;
    state.previewFallbackTried = false;
    playerTitle.textContent = getDisplayName(track);
    playerCurrent.textContent = '0:00';
    playerDuration.textContent = '0:00';
    playerSeek.value = '0';
    updateSlider(playerSeek);
    playerBar.hidden = false;
    audioEl.src = track.url;
    audioEl.play().catch(() => tryBlobPreviewFallback(track));
    render();
  }

  playerToggleBtn.addEventListener('click', () => {
    if (!state.playingId) return;
    if (audioEl.paused) audioEl.play().catch(() => {});
    else audioEl.pause();
  });

  playerCloseBtn.addEventListener('click', () => {
    audioEl.pause();
    audioEl.removeAttribute('src');
    revokeActiveBlob();
    state.playingId = null;
    state.previewFallbackTried = false;
    playerBar.hidden = true;
    render();
  });

  audioEl.addEventListener('play', () => {
    playIcon.hidden = true;
    pauseIcon.hidden = false;
    render();
  });

  audioEl.addEventListener('pause', () => {
    playIcon.hidden = false;
    pauseIcon.hidden = true;
    render();
  });

  audioEl.addEventListener('loadedmetadata', () => {
    if (Number.isFinite(audioEl.duration)) playerDuration.textContent = formatTime(audioEl.duration);
  });

  audioEl.addEventListener('timeupdate', () => {
    if (!Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
    playerSeek.value = String((audioEl.currentTime / audioEl.duration) * 100);
    updateSlider(playerSeek);
    playerCurrent.textContent = formatTime(audioEl.currentTime);
  });

  audioEl.addEventListener('error', () => {
    if (!state.playingId) return;
    const current = state.tracks.find((t) => t.id === state.playingId);
    if (current && !state.previewFallbackTried) {
      tryBlobPreviewFallback(current);
    } else {
      showToast('Host blocks external preview — play it on the page');
    }
  });

  playerSeek.addEventListener('input', () => {
    updateSlider(playerSeek);
    if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
      audioEl.currentTime = (parseFloat(playerSeek.value) / 100) * audioEl.duration;
    }
  });

  searchInput.addEventListener('input', () => {
    state.searchQuery = searchInput.value;
    render();
  });

  nameModeBtn.addEventListener('click', () => {
    state.nameMode = state.nameMode === 'title' ? 'file' : 'title';
    nameModeBtn.textContent = state.nameMode === 'title' ? 'Name: Title' : 'Name: File';
    render();
  });

  function syncOverlayBtn() {
    overlayToggleBtn.textContent = state.overlayEnabled ? 'Float: On' : 'Float: Off';
    overlayToggleBtn.setAttribute('aria-pressed', state.overlayEnabled ? 'true' : 'false');
    overlayToggleBtn.className = `${state.overlayEnabled ? 'btn-active-tinted' : 'btn-passive'} name-mode-btn`;
  }

  overlayToggleBtn.addEventListener('click', async () => {
    state.overlayEnabled = !state.overlayEnabled;
    syncOverlayBtn();
    await chrome.storage.local.set({ overlayEnabled: state.overlayEnabled });
    showToast(state.overlayEnabled ? 'Floating download bar enabled' : 'Floating download bar hidden');
  });

  selectAllCheckbox.addEventListener('change', () => {
    const visible = getVisibleTracks();
    for (const t of visible) {
      if (selectAllCheckbox.checked) state.selectedIds.add(t.id);
      else state.selectedIds.delete(t.id);
    }
    render();
  });

  rescanBtn.addEventListener('click', async () => {
    if (!state.tabId) return;
    rescanBtn.disabled = true;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'scanTab', tabId: state.tabId });
      if (res?.ok) {
        applyTracks(res.tracks || [], false);
        showToast(`Rescanned · ${state.tracks.length} track${state.tracks.length === 1 ? '' : 's'} total`);
      } else {
        showToast(res?.error || 'Cannot scan this page');
      }
    } finally {
      rescanBtn.disabled = false;
    }
  });

  clearBtn.addEventListener('click', async () => {
    if (!state.tabId) return;
    await chrome.runtime.sendMessage({ type: 'clearTracks', tabId: state.tabId });
    state.tracks = [];
    state.selectedIds.clear();
    renderFormats();
    render();
    showToast('Cleared captured tracks');
  });

  downloadSelectedBtn.addEventListener('click', async () => {
    const selected = state.tracks.filter((t) => state.selectedIds.has(t.id));
    if (selected.length === 0) return;
    let started = 0;
    for (const t of selected) {
      const res = await chrome.runtime.sendMessage({
        type: 'downloadTrack',
        url: t.url,
        filename: getDownloadFilename(t),
      });
      if (res?.ok) started++;
    }
    showToast(`Started ${started}/${selected.length} download${selected.length === 1 ? '' : 's'}`);
  });

  zipSelectedBtn.addEventListener('click', async () => {
    const selected = state.tracks.filter((t) => state.selectedIds.has(t.id));
    if (selected.length === 0) return;

    zipSelectedBtn.disabled = true;
    const orig = zipSelectedBtn.textContent;
    const entries = [];
    const used = new Map();
    const failed = [];

    try {
      for (let i = 0; i < selected.length; i++) {
        const track = selected[i];
        zipSelectedBtn.textContent = `Fetching ${i + 1}/${selected.length}...`;
        try {
          const res = await fetch(track.url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = new Uint8Array(await res.arrayBuffer());
          let name = getDownloadFilename(track) || `track-${i + 1}.${track.format || 'mp3'}`;
          const lower = name.toLowerCase();
          if (used.has(lower)) {
            const count = used.get(lower) + 1;
            used.set(lower, count);
            const m = name.match(/(\.[^.]+)$/);
            const ext = m ? m[1] : '';
            name = `${ext ? name.slice(0, -ext.length) : name} (${count})${ext}`;
          } else {
            used.set(lower, 1);
          }
          entries.push({ name, data });
        } catch (err) {
          failed.push(`${track.url} (${err?.message || 'failed'})`);
        }
      }

      if (entries.length === 0) {
        showToast('ZIP failed — try Download button');
        return;
      }
      if (failed.length > 0) {
        entries.push({
          name: 'DOWNLOAD_ERRORS.txt',
          data: new TextEncoder().encode(`Failed tracks:\n\n${failed.join('\n')}\n`),
        });
      }

      const blob = buildStoreZip(entries);
      const blobUrl = URL.createObjectURL(blob);
      let host = 'audio';
      try {
        host = new URL(state.tabUrl).hostname.replace(/^www\./, '');
      } catch {
        // ignore
      }
      await chrome.downloads.download({
        url: blobUrl,
        filename: `${host}-audio.zip`,
        conflictAction: 'uniquify',
      });
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      showToast(`Saved ${host}-audio.zip (${entries.length} files)`);
    } catch (err) {
      showToast(err?.message || 'ZIP failed');
    } finally {
      zipSelectedBtn.disabled = state.selectedIds.size === 0;
      zipSelectedBtn.textContent = orig;
    }
  });

  function applyTracks(tracks, selectNew) {
    const prevIds = new Set(state.tracks.map((t) => t.id));
    state.tracks = Array.isArray(tracks) ? tracks : [];
    if (selectNew) {
      for (const t of state.tracks) {
        if (!prevIds.has(t.id)) state.selectedIds.add(t.id);
      }
    }
    renderFormats();
    render();
  }

  async function init() {
    updateSlider(playerSeek);
    try {
      const prefs = await chrome.storage.local.get({ overlayEnabled: true });
      state.overlayEnabled = prefs.overlayEnabled !== false;
      syncOverlayBtn();

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !Number.isInteger(tab.id)) {
        tabHost.textContent = 'No active tab';
        return;
      }
      state.tabId = tab.id;
      state.tabUrl = tab.url || '';
      try {
        tabHost.textContent = state.tabUrl ? new URL(state.tabUrl).hostname : 'Active tab';
      } catch {
        tabHost.textContent = 'Active tab';
      }

      const existing = await chrome.runtime.sendMessage({ type: 'getTracks', tabId: tab.id });
      applyTracks(existing?.tracks || [], true);

      // Auto-scan the live DOM & performance entries when opening the popup
      if (/^https?:\/\//i.test(state.tabUrl)) {
        const scanned = await chrome.runtime.sendMessage({ type: 'scanTab', tabId: tab.id });
        if (scanned?.ok) applyTracks(scanned.tracks || [], true);
      }

      // Live updates as new audio streams in while popup is open
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'session') return;
        const key = `tab_${state.tabId}`;
        if (changes[key]) {
          applyTracks(changes[key].newValue || [], true);
        }
      });
    } catch (err) {
      tabHost.textContent = 'Unable to inspect tab';
      showToast(err?.message || 'Error loading tab');
    }
  }

  init();
})();
