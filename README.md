# Audio Catcher

Catch direct audio files from webpages, preview them inline, and download individually or as a ZIP — styled with a frosted slate and warm orange glass UI.

## 1. Browser Extension (Brave / Chrome / Edge / Opera) — Recommended

Works directly inside your browser as pages load or play audio — including JavaScript-loaded audio, logged-in pages, and sites that block external fetches (`403` / CORS).

**Download:** [`audio-catcher-extension-v1.2.0.zip`](https://ex0skeleton.github.io/audio-downloader/audio-catcher-extension-v1.2.0.zip) (or latest [`audio-catcher-extension.zip`](https://ex0skeleton.github.io/audio-downloader/audio-catcher-extension.zip))

### Install (Free — No Store Account Needed)
1. Download and unzip `audio-catcher-extension-v1.2.0.zip` into a **permanent folder** you won't move or delete (for example, `C:\Users\<you>\Extensions\audio-catcher\`).
2. Open `brave://extensions`, `chrome://extensions`, or `edge://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder containing `manifest.json`.
5. Pin **Audio Catcher**, open your website, play a sound (or click **Rescan**), and download tracks individually or as a ZIP.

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
