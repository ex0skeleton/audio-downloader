# Audio Catcher

A frosted-glass web app that scans a webpage for direct audio files, lets you preview them inline, and downloads tracks individually or as a ZIP archive.

**Live web app (GitHub Pages):** https://ex0skeleton.github.io/audio-downloader/

## Modes

- **Browser / GitHub Pages (`web` mode):** Works directly from static hosting with no backend required.
  - **Scan URL:** Attempts direct `fetch()` first, then falls back to public read-only CORS proxies.
  - **Paste HTML:** Paste page source (`Ctrl+U`) to extract all direct audio links 100% locally in your browser — works even on private or CORS-blocked pages.
  - Built-in client-side ZIP bundling (no external CDN dependencies).
- **Local Server (`local` mode):** Run the included Express server for full server-side scanning, range-seeking audio preview proxy, and CORS-free downloads & ZIP archives.

## Supported Audio Formats

`.mp3`, `.wav`, `.m4a`, `.ogg`, `.flac`, `.aac`, `.opus`, `.wma`, `.aiff`, `.weba`

## Run Locally

```bash
npm install
npm start
```

Open `http://127.0.0.1:3000` in your browser.
