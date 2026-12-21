# Audio Catcher

Catch direct audio files from webpages, preview them inline, and download individually or as a ZIP — styled with a frosted slate and warm orange glass UI.

## 1. Browser Extension (Recommended — Works on Any Site, No CORS / 403)

Works directly inside your browser session as pages load or play audio — including JavaScript-loaded audio, logged-in pages, and sites that block external fetches (`403` / CORS).

- **Firefox Add-ons (AMO — Free, \$0):** [`audio-catcher-firefox-v1.0.0.zip`](./audio-catcher-firefox-v1.0.0.zip) — validated with `addons-linter` (`0` errors, `0` warnings). See [`FIREFOX_AMO.md`](./FIREFOX_AMO.md).
- **Chromium (Chrome / Edge / Brave / Opera):** [`audio-catcher-extension-v1.0.0.zip`](./audio-catcher-extension-v1.0.0.zip) (22 KB). See [`CHROMEWEBSTORE.md`](./CHROMEWEBSTORE.md).
- **Store graphics:** [`store-assets/`](./store-assets) (`logo-300.png`, `promo-small-440x280.png`, `promo-large-1400x560.png`, `screenshot-1-1280x800.png`)
- **Privacy Policy (live):** https://ex0skeleton.github.io/audio-downloader/privacy.html
- **Rebuild Firefox ZIP:** `python build-firefox.py`

### Install Unpacked (No Store Required)
1. Download and unzip [`audio-catcher-extension.zip`](https://ex0skeleton.github.io/audio-downloader/audio-catcher-extension.zip) (or use the `extension/` folder).
2. Open `edge://extensions` or `chrome://extensions`.
3. Enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`.

## 2. Web App (GitHub Pages)

**Live:** https://ex0skeleton.github.io/audio-downloader/

- **Scan URL:** Direct `fetch()` with public CORS-proxy fallbacks.
- **Paste HTML:** Paste page source (`Ctrl+U`) to extract audio URLs 100% locally in your browser.
- Built-in client-side ZIP bundling (no external CDN dependencies).

## 3. Local Server (`npm start`)

```bash
npm install
npm start
```

Open `http://127.0.0.1:3000` for server-side scanning, range-seeking audio preview proxy, and downloads.

## Supported Formats

`.mp3`, `.wav`, `.m4a`, `.ogg`, `.flac`, `.aac`, `.opus`, `.wma`, `.aiff`, `.weba`
