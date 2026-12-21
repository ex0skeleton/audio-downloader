# Audio Catcher

A local web app that scans a webpage for direct audio files, lets you preview them inline, and downloads tracks individually or as a ZIP archive.

## Features

- Scans a single page URL (or direct audio link) for `.mp3`, `.wav`, `.m4a`, `.ogg`, `.flac`, `.aac`, `.opus`, `.wma`, `.aiff`, and `.weba` files
- Extracts audio URLs from `<audio>`, `<source>`, `<a>`, `<link>`, `<meta>`, `data-*` attributes, and inline `<script>` / HTML content
- Checks file size and MIME type with parallel `HEAD` requests
- Built-in audio preview player with range-seeking proxy (`/api/proxy`)
- Individual downloads (`/api/download`) and batch ZIP bundling (`/api/download-zip`)
- Frosted slate and warm orange glass UI with `Dusk`, `Sky`, and `Night` backdrop themes

## Getting Started

```bash
npm install
npm start
```

Open `http://127.0.0.1:3000` in your browser.
