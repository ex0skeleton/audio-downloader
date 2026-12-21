# Firefox Add-ons (AMO) Submission Guide — Audio Catcher

> Last Updated: 2026-12-21
> Portal: https://addons.mozilla.org/developers/ (Free — \$0, no company required)

## Package Ready to Upload
- **File:** `audio-catcher-firefox-v1.0.0.zip` (22 KB, MV3, `strict_min_version: 142.0`)
- **Add-on ID:** `audio-catcher@ex0skeleton.github.io`
- **Data Collection Declaration:** `data_collection_permissions.required: ["none"]` (built into `manifest.json`)

## Step-by-Step Submission

1. Go to **https://addons.mozilla.org/developers/** and sign in (or create a free Mozilla account using `hasan.abid469@gmail.com`).
2. Click **Submit a New Add-on**.
3. Choose distribution:
   - **On this site** (Public — listed on `addons.mozilla.org` with auto-updates)
   - **On your own** (Unlisted — Mozilla signs it privately and gives you a permanent `.xpi` file you can install anywhere in Firefox without a public listing!)
4. Upload **`audio-catcher-firefox-v1.0.0.zip`**.
5. When asked **"Do you need to submit source code?"**, select **No** (all JS/CSS/HTML in the ZIP is plain, unminified, and readable).
6. Fill out the listing details below:

### Listing Fields (Copy-Paste Ready)

- **Name:** `Audio Catcher`
- **Summary (≤ 250 chars):**
  `Catch direct audio files loaded or embedded on any webpage, preview them inline, and download individually or as a ZIP.`
- **Description:**
  ```
  Audio Catcher detects direct audio files on any webpage you visit, lets you preview them inside a compact player, and saves them individually or bundled into a single ZIP file.

  Key Features
  - Detects direct audio files automatically as pages load and play sound
  - Finds embedded audio links, players, and dynamically loaded audio resources
  - Supports MP3, WAV, M4A, OGG, FLAC, AAC, OPUS, WMA, AIFF, and WEBA formats
  - Shows format, detection source, and file size when available
  - Filters tracks by format or search keyword
  - Built-in preview player with play, pause, and seek controls
  - Copy link, single-file download, batch download, and ZIP export
  - Live badge counter showing captured tracks on the active tab

  Privacy
  Audio Catcher runs 100% locally inside your browser. Detected audio lists stay only temporarily in memory for each open tab and are cleared when the tab navigates, closes, or when you click Clear. Zero tracking, analytics, ads, or remote servers.
  ```
- **Categories:** `Download Management` (and/or `Other` / `Music`)
- **Support email:** `hasan.abid469@gmail.com`
- **Support site:** `https://github.com/ex0skeleton/audio-downloader/issues`
- **Homepage:** `https://ex0skeleton.github.io/audio-downloader/`
- **Privacy Policy:** `https://ex0skeleton.github.io/audio-downloader/privacy.html`
- **License:** MIT (or your preferred license)

### Notes to Reviewer (Copy-Paste Ready)
> Audio Catcher detects direct audio files (.mp3, .wav, .m4a, .ogg, .flac, .aac, .opus, .wma, .aiff, .weba) loaded or embedded on the active tab, lets users preview them inside the popup, and downloads them via browser downloads or a locally built ZIP archive. All code is plain, unminified JavaScript. Captured URLs stay strictly in temporary session storage (`storage.session`) on the user's device and are never sent off-device.

### Graphics (Optional on AMO, Recommended for Public Listings)
- **Icon:** `extension/icons/icon-128.png` (128×128) or `store-assets/logo-300.png`
- **Screenshot:** `store-assets/screenshot-1-1280x800.png` (1280×800)

## Rebuilding the Firefox ZIP
If you ever edit files in `extension/`, rebuild with:
```powershell
python build-firefox.py
```
