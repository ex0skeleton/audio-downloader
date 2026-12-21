# Audio Catcher

Catch direct audio files from webpages, preview them inline, and download individually or as a ZIP — styled with a frosted slate and warm orange glass UI.

## 1. Chrome / Edge Extension (Recommended — Works on Any Site, No CORS / 403)

The browser extension lives in [`extension/`](./extension) and catches audio directly inside your browser as pages load or play it — including JavaScript-loaded audio, logged-in pages, and sites that block external fetches (`403` / CORS).

### Install Locally (Unpacked)
1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder inside this repo.
4. Pin **Audio Catcher**, open your website, play any audio (or click **Rescan**), and download tracks individually or as a ZIP.

## 2. Web App (GitHub Pages)

**Live:** https://ex0skeleton.github.io/audio-downloader/

- **Scan URL:** Uses direct `fetch()` with public CORS-proxy fallbacks.
- **Paste HTML:** Paste page source (`Ctrl+U`) to extract direct audio URLs 100% locally in your browser.
- Built-in client-side ZIP bundling (no external CDN dependencies).

## 3. Local Server (`npm start`)

```bash
npm install
npm start
```

Open `http://127.0.0.1:3000` for server-side scanning, range-seeking audio preview proxy, and downloads.

## Supported Formats

`.mp3`, `.wav`, `.m4a`, `.ogg`, `.flac`, `.aac`, `.opus`, `.wma`, `.aiff`, `.weba`
