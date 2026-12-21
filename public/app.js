(() => {
  'use strict';

  const state = {
    pageUrl: '',
    pageTitle: '',
    tracks: [],
    selectedIds: new Set(),
    activeFormat: 'all',
    searchQuery: '',
    sortMode: 'order', // 'order' | 'name' | 'size'
    hasScanned: false,
    isScanning: false,
    playingId: null,
  };

  // Elements
  const backdrop = document.getElementById('backdrop');
  const statusPill = document.getElementById('statusPill');
  const scanForm = document.getElementById('scanForm');
  const urlInput = document.getElementById('urlInput');
  const urlError = document.getElementById('urlError');
  const scanBtn = document.getElementById('scanBtn');
  const scanBtnLabel = scanBtn.querySelector('.btn-label');
  const scanBtnSpinner = scanBtn.querySelector('.btn-spinner');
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

  function isValidUrlInput(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return false;
    const schemeMatch = trimmed.match(/^([a-z][a-z0-9+.-]*):/i);
    let candidate = trimmed;
    if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
      const rest = trimmed.slice(schemeMatch[0].length);
      if (!/^\d+(?:\/|$)/.test(rest)) return false;
      candidate = `http://${trimmed}`;
    } else if (!/^https?:\/\//i.test(trimmed)) {
      candidate = `https://${trimmed}`;
    }
    try {
      const u = new URL(candidate);
      return (
        (u.protocol === 'http:' || u.protocol === 'https:') &&
        (u.hostname === 'localhost' || u.hostname.includes('.') || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname))
      );
    } catch {
      return false;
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

    // Keep max 4 toasts
    while (toastCorner.children.length > 4) {
      toastCorner.firstElementChild.remove();
    }

    setTimeout(() => {
      item.remove();
    }, 4500);
  }

  function getFormatTone(format) {
    const f = String(format || '').toLowerCase();
    if (f === 'mp3' || f === 'aac' || f === 'm4a') return 'orange';
    if (f === 'wav' || f === 'flac' || f === 'aiff') return 'emerald';
    if (f === 'ogg' || f === 'opus' || f === 'weba') return 'sky';
    return 'teal';
  }

  function buildProxyUrl(track) {
    const params = new URLSearchParams({ url: track.url });
    if (state.pageUrl) params.set('page', state.pageUrl);
    return `/api/proxy?${params.toString()}`;
  }

  function buildDownloadUrl(track) {
    const params = new URLSearchParams({
      url: track.url,
      filename: track.filename || 'audio.mp3',
    });
    if (state.pageUrl) params.set('page', state.pageUrl);
    return `/api/download?${params.toString()}`;
  }

  // -------------------------------------------------------------------
  // Sliding Pill Switchers
  // -------------------------------------------------------------------
  function positionSlidingPill(trackEl) {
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
      btn.addEventListener('click', () => {
        applyTheme(btn.dataset.theme, true);
      });
    });

    requestAnimationFrame(() => positionSlidingPill(track));
    window.addEventListener('resize', () => {
      positionSlidingPill(track);
      positionSlidingPill(formatTrack);
    });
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
    if (persist) {
      localStorage.setItem('ac_theme', valid);
    }
  }

  // -------------------------------------------------------------------
  // Filtering & Sorting
  // -------------------------------------------------------------------
  function getVisibleTracks() {
    const q = state.searchQuery.trim().toLowerCase();
    let list = state.tracks.filter((t) => {
      if (state.activeFormat !== 'all' && t.format !== state.activeFormat) {
        return false;
      }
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
    // Clear existing buttons while keeping the sliding pill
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

    filterBar.hidden = tabs.length <= 2; // show when multiple formats exist
    requestAnimationFrame(() => positionSlidingPill(formatTrack));
  }

  // -------------------------------------------------------------------
  // Render UI
  // -------------------------------------------------------------------
  function updateKpis() {
    if (!state.hasScanned) {
      kpiSection.hidden = true;
      return;
    }
    kpiSection.hidden = false;
    scannedPageLink.textContent = state.pageTitle
      ? `${state.pageTitle} — ${state.pageUrl}`
      : state.pageUrl;
    scannedPageLink.href = state.pageUrl || '#';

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
      const r1 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r1.setAttribute('x', '6');
      r1.setAttribute('y', '4');
      r1.setAttribute('width', '4');
      r1.setAttribute('height', '16');
      r1.setAttribute('rx', '1');
      const r2 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r2.setAttribute('x', '14');
      r2.setAttribute('y', '4');
      r2.setAttribute('width', '4');
      r2.setAttribute('height', '16');
      r2.setAttribute('rx', '1');
      svg.append(r1, r2);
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
          'Paste a webpage URL above and press Scan Page to catch all direct audio files.';
        clearFiltersBtn.hidden = true;
      } else if (state.tracks.length === 0) {
        emptyTitle.textContent = 'No direct audio files found';
        emptyDesc.textContent =
          'This page did not expose direct .mp3, .wav, .m4a, .ogg, .flac, or .aac URLs in its HTML. Pages that load audio exclusively with JavaScript or streaming manifests may not appear here.';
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

      // Checkbox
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

      // Play button
      const tdPlay = document.createElement('td');
      tdPlay.className = 'col-play';
      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = `${isPlayingThis ? 'btn-active' : 'btn-passive'} play-row-btn`;
      playBtn.setAttribute('aria-label', isPlayingThis ? `Pause ${track.title}` : `Play ${track.title}`);
      playBtn.append(createPlaySvg(isPlayingThis));
      playBtn.addEventListener('click', () => togglePlayTrack(track));
      tdPlay.append(playBtn);

      // Track title + filename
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

      // Format
      const tdFmt = document.createElement('td');
      tdFmt.className = 'col-format';
      const fmtPill = document.createElement('span');
      fmtPill.className = `status-pill pill-xs pill-${getFormatTone(track.format)}`;
      fmtPill.textContent = (track.format || 'audio').toUpperCase();
      tdFmt.append(fmtPill);

      // Source
      const tdSource = document.createElement('td');
      tdSource.className = 'col-source';
      const srcBadge = document.createElement('span');
      srcBadge.className = 'section-id-badge';
      srcBadge.textContent = track.source;
      tdSource.append(srcBadge);

      // Size
      const tdSize = document.createElement('td');
      tdSize.className = 'col-size mono tabular-nums';
      tdSize.style.color = track.sizeBytes ? '#e2e8f0' : '#94a3b8';
      tdSize.textContent = formatBytes(track.sizeBytes);

      // Actions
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
      dlLink.textContent = 'Download';
      dlLink.addEventListener('click', () => {
        spawnToast('Download started', track.filename, 'orange');
      });

      actWrap.append(copyBtn, dlLink);
      tdActions.append(actWrap);

      tr.append(tdCheck, tdPlay, tdTrack, tdFmt, tdSource, tdSize, tdActions);
      fragment.append(tr);
    }

    tracksTbody.append(fragment);
    updateKpis();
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
    audioEl.src = buildProxyUrl(track);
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
      spawnToast('Playback error', 'The remote server blocked streaming preview. Direct download may still work.', 'error');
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
  // Scanning & ZIP Download
  // -------------------------------------------------------------------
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

    const raw = urlInput.value.trim();
    if (!isValidUrlInput(raw)) {
      setUrlInvalid(true, 'Enter a valid website URL (for example, https://example.com/audio).');
      scanForm.classList.remove('shake');
      void scanForm.offsetWidth;
      scanForm.classList.add('shake');
      urlInput.focus();
      return;
    }

    setUrlInvalid(false);
    setScanningUi(true);

    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || `Scan failed (HTTP ${response.status}).`);
      }

      state.pageUrl = data.pageUrl || raw;
      state.pageTitle = data.pageTitle || '';
      state.tracks = Array.isArray(data.tracks) ? data.tracks : [];
      state.selectedIds = new Set(state.tracks.map((t) => t.id));
      state.activeFormat = 'all';
      state.searchQuery = '';
      searchInput.value = '';
      state.hasScanned = true;

      scannedPageMeta.textContent = state.pageTitle
        ? `Scanned: ${state.pageTitle}`
        : `Scanned: ${state.pageUrl}`;

      if (state.tracks.length > 0) {
        setStatus(`${state.tracks.length} found`, 'emerald');
        spawnToast(
          'Scan complete',
          `Caught ${state.tracks.length} direct audio file${state.tracks.length === 1 ? '' : 's'}.`,
          'success'
        );
      } else {
        setStatus('0 found', 'teal');
        spawnToast('No audio found', 'No direct audio links were detected on this page.', 'orange');
      }

      renderFormatTabs();
      renderTracks();
    } catch (err) {
      setStatus('Scan error', 'rose');
      setUrlInvalid(true, err.message || 'Could not scan that website.');
      spawnToast('Scan failed', err.message || 'Network error while fetching page.', 'error');
    } finally {
      setScanningUi(false);
    }
  });

  urlInput.addEventListener('input', () => {
    if (urlInput.classList.contains('is-invalid') && isValidUrlInput(urlInput.value)) {
      setUrlInvalid(false);
    }
  });

  urlInput.addEventListener('blur', () => {
    if (urlInput.value.trim() && !isValidUrlInput(urlInput.value)) {
      setUrlInvalid(true, 'Enter a valid website URL (for example, https://example.com/audio).');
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
    if (allSelected) {
      visible.forEach((t) => state.selectedIds.delete(t.id));
    } else {
      visible.forEach((t) => state.selectedIds.add(t.id));
    }
    renderTracks();
  }

  selectVisibleBtn.addEventListener('click', toggleSelectAllVisible);
  masterCheckbox.addEventListener('change', () => {
    const visible = getVisibleTracks();
    if (masterCheckbox.checked) {
      visible.forEach((t) => state.selectedIds.add(t.id));
    } else {
      visible.forEach((t) => state.selectedIds.delete(t.id));
    }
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

    try {
      const host = (() => {
        try {
          return new URL(state.pageUrl).hostname.replace(/^www\./, '');
        } catch {
          return 'audio-tracks';
        }
      })();
      const zipName = `${host}-audio`;

      const res = await fetch('/api/download-zip', {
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

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${zipName}.zip`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      setStatus(`${state.tracks.length} found`, 'emerald');
      spawnToast('ZIP ready', `Downloaded ${selected.length} track${selected.length === 1 ? '' : 's'} as ${zipName}.zip.`, 'success');
    } catch (err) {
      setStatus('ZIP error', 'rose');
      spawnToast('ZIP failed', err.message || 'Could not create ZIP archive.', 'error');
    } finally {
      downloadZipBtn.disabled = state.selectedIds.size === 0;
      zipBtnLabel.textContent = prevText;
      updateKpis();
    }
  });

  // Initialize
  updateSliderFill(playerSeek);
  updateSliderFill(playerVolume);
  initThemeSwitcher();
  renderTracks();
})();
