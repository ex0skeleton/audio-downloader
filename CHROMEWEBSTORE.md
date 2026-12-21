# Store Listing — Audio Catcher (Microsoft Edge Add-ons)

> Last Updated: 2026-12-21
> Primary Target: Microsoft Edge Add-ons Store (`partner.microsoft.com/dashboard/microsoftedge` — Free developer account)

## Store Listing

**Extension Name** [REQUIRED]
<!-- Must match manifest.json "name". Max 75 characters. -->
Audio Catcher

**Short Description** [REQUIRED]
<!-- Max 132 characters. Matches manifest.json "description". -->
Catch direct audio files loaded or embedded on any webpage, preview them inline, and download individually or as a ZIP.

**Detailed Description** [REQUIRED]
Audio Catcher detects direct audio files on any webpage you visit, lets you preview them inside a compact player, and saves them individually or bundled into a single ZIP file.

Key Features
Detects direct audio files automatically as pages load and play sound
Finds embedded audio links, players, and dynamically loaded audio resources
Supports MP3, WAV, M4A, OGG, FLAC, AAC, OPUS, WMA, AIFF, and WEBA formats
Displays file format, detection source, and file size when available
Filters tracks by format or search keyword
Built-in preview player with play, pause, and seek controls
One-click copy link, single-file download, batch download, and ZIP export
Badge counter shows how many audio files were caught on the active tab

How to Use
1. Pin Audio Catcher to your browser toolbar.
2. Visit a webpage that contains or plays audio.
3. Play a sound or open the Audio Catcher popup and click Rescan.
4. Preview any track, select the files you want, and click Download or Save ZIP.

Privacy
Audio Catcher runs completely locally inside your browser. Detected audio links are stored only temporarily in memory for each open tab and are cleared when the tab navigates, closes, or when you click Clear. No browsing history, personal data, or analytics are collected or sent to any developer server.

Support
For questions, bug reports, or feedback, visit https://github.com/ex0skeleton/audio-downloader/issues or email iscreaminpain000@gmail.com.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Detects direct audio files on the active webpage so users can preview and download them.

**Primary Language** [REQUIRED]
English

---

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Logo [REQUIRED — Edge] | 300×300 PNG | ✅ Ready | `store-assets/logo-300.png` |
| Extension Icon | 128×128 PNG | ✅ Ready | `extension/icons/icon-128.png` |
| Extension Icon | 48×48 PNG | ✅ Ready | `extension/icons/icon-48.png` |
| Extension Icon | 16×16 PNG | ✅ Ready | `extension/icons/icon-16.png` |
| Screenshot 1 [RECOMMENDED] | 1280×800 PNG | ✅ Ready | `store-assets/screenshot-1-1280x800.png` |
| Small Promo Tile [RECOMMENDED] | 440×280 PNG | ✅ Ready | `store-assets/promo-small-440x280.png` |
| Large Promo Tile [RECOMMENDED] | 1400×560 PNG | ✅ Ready | `store-assets/promo-large-1400x560.png` |

---

## Permissions Justification

Copy each justification into the **Notes for certification** field during Microsoft Edge Partner Center submission:

| Permission | Type | Justification |
|------------|------|---------------|
| `tabs` | permissions | Reads the active tab ID and hostname to display the current site in the popup, target audio scans to the active tab, and automatically clear captured items when a tab navigates to a new page. |
| `webRequest` | permissions | Observes response headers (`Content-Type`, `Content-Length`, `Content-Range`, `Content-Disposition`) for direct audio files loaded by open tabs so dynamically played audio files can be listed with their format, size, and filename. No request bodies are collected or transmitted off-device. |
| `scripting` | permissions | Runs the on-demand page scanner script on the active tab when the user opens the popup or clicks Rescan to detect embedded `<audio>`, `<source>`, `<link>`, `<meta>`, `<a>`, `data-*`, inline script, and performance resource audio URLs. |
| `downloads` | permissions | Saves user-selected audio files or locally generated ZIP archives to the user's downloads folder when they click Download or Save ZIP. |
| `storage` | permissions | Temporarily stores each open tab's captured audio list in `chrome.storage.session` (in-memory only, cleared on tab close or browser restart) so captured items persist while the background worker sleeps. |
| `<all_urls>` | host_permissions | Users can visit any website containing direct audio files. Host access is required so audio response headers and embedded audio tags can be detected on whatever webpage the user chooses to inspect. |

---

## Privacy & Data Use

**Does the extension collect user data?** No

| Data Type | Collected? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
|-----------|-----------|------------------------|---------|---------------------------|
| Personally identifiable info | No | No | N/A | No |
| Health info | No | No | N/A | No |
| Financial info | No | No | N/A | No |
| Authentication info | No | No | N/A | No |
| Personal communications | No | No | N/A | No |
| Location | No | No | N/A | No |
| Web history | No | No | N/A | No |
| User activity | No | No | N/A | No |
| Website content | Local session only | No | Detecting direct audio URLs on the active tab | No |

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

---

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
`https://ex0skeleton.github.io/audio-downloader/privacy.html`

Source file: [`privacy.html`](./privacy.html) (hosted live via GitHub Pages).

---

## Distribution

- **Visibility**: Public (or Unlisted if you only want link-based installs)
- **Regions**: All regions

## Developer Info

- **Publisher Name**: `ex0skeleton` (use your Microsoft Partner Center publisher display name)
- **Contact Email**: `iscreaminpain000@gmail.com` (update in Partner Center and `privacy.html` if you prefer another email)
- **Support URL**: `https://github.com/ex0skeleton/audio-downloader/issues`
- **Homepage URL**: `https://ex0skeleton.github.io/audio-downloader/`

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.0.0 | 2026-12-21 | Initial Microsoft Edge Add-ons submission package with live network detection, DOM scanning, inline preview player, single/batch downloads, and client-side ZIP export. | Draft |

---

## Notes for Certification (Copy-Paste Ready)

> Audio Catcher detects direct audio files (.mp3, .wav, .m4a, .ogg, .flac, .aac, .opus, .wma, .aiff, .weba) loaded or embedded on the active tab, lets users preview them inside the popup, and saves them via browser downloads or a locally built ZIP archive. All data stays strictly in memory (`chrome.storage.session`) on the user's device — no data is sent to any external server, and no analytics, ads, or remote code are used. To test: open any webpage with an `<audio>` element or direct `.mp3`/`.wav` link, click the Audio Catcher toolbar icon, play a track or press Rescan, and click Download or Save ZIP.

## Step-by-Step Edge Partner Center Submission

1. Sign up (free, \$0) at https://partner.microsoft.com/dashboard/microsoftedge using a Microsoft account.
2. Click **Create new extension**.
3. Upload **`audio-catcher-extension-v1.0.0.zip`** (or `audio-catcher-extension.zip`).
4. Under **Availability**, choose **Public** (searchable in Edge Add-ons) or **Unlisted** (installable only by your direct link).
5. Under **Properties**, select category **Productivity**, and paste:
   - Website: `https://ex0skeleton.github.io/audio-downloader/`
   - Support contact: `iscreaminpain000@gmail.com`
   - Privacy policy URL: `https://ex0skeleton.github.io/audio-downloader/privacy.html`
6. Under **Store listings** → **English**, upload:
   - Logo: `store-assets/logo-300.png` (300×300)
   - Screenshot: `store-assets/screenshot-1-1280x800.png` (1280×800)
   - Small promotional tile: `store-assets/promo-small-440x280.png` (440×280)
   - Large promotional tile: `store-assets/promo-large-1400x560.png` (1400×560)
   - Paste the **Detailed Description** from above.
7. Under **Notes for certification**, paste the **Permissions Justification** and **Notes for Certification** above.
8. Click **Publish**. Review typically takes a few business days.
