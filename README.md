# KeepVault

A local-first Android bookmarking app built with **Expo (React Native + TypeScript)** that receives shared posts from **Instagram, Threads, Facebook, YouTube, GitHub, and any website**, stores screenshots + captions + comments **forever on your device**, summarizes them with **Gemini AI**, and backs up / restores everything to **Google Drive**.

## Features

- **Native Android Share Sheet (`expo-share-intent`)**: Share links, captions, or screenshots straight from Instagram, Threads, Facebook, YouTube, Chrome, or any app.
- **Smart Automated Fetcher**:
  - **YouTube**: Pulls title, channel, best-res thumbnail, description, and (with optional free YouTube Data API v3 key) top comments.
  - **GitHub**: Pulls stars, language, license, topics, social preview image, and README excerpt.
  - **Instagram / Threads / Facebook / Websites**: Pulls public Open Graph previews & captions. For login-walled posts, use **Snap Browser** (in-app browser with persistent login cookies + **Snap Screenshot** + **Grab Text**) or attach screenshots from your gallery.
- **Permanent Offline Storage**: SQLite (`expo-sqlite`) + images saved under app documents (`keepvault_media/`) so links never rot.
- **Multimodal Gemini AI Summarizer**: Calls `POST /v1/interactions` (`gemini-helium` by default, switchable to `gemini-3.5-flash-lite` or `gemini-3.1-flash-lite`) with the caption, comments, notes, AND up to 3 saved screenshots (OCR + visual understanding) to generate:
  - Concise summary
  - Key bullet takeaways
  - Comment insights (gotchas, alternatives, tips)
  - Extracted links / tool names / GitHub repos
  - Category & searchable tags
- **Google Drive Backup & Restore**:
  - **Instant ZIP Backup** (no setup required): Export `keepvault-backup-YYYY-MM-DD.zip` containing `data.json` + all screenshots and choose **Save to Drive**; restore anytime on a new phone via **Restore ZIP**.
  - **One-Tap Google Drive Sync**: Connect with your Google OAuth Client ID to upload, list, and restore archives directly from a `KeepVault Backups` folder in your Google Drive.

## Build & Install on Your Android Phone

Because `expo-share-intent` registers native Android Share Sheet intent filters, you need an **APK build** (EAS Build cloud build works directly from Windows with no Android Studio required):

```bash
npm install
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

When the build finishes, EAS prints a download link / QR code—open it on your Android phone to install `KeepVault.apk`.

### Quick UI Preview (without native Share Sheet)

```bash
npx expo start
```

Open with **Expo Go** on Android to test adding links via the `+` button, Gemini summarization, in-app browser snapshots, search, and ZIP backups.

### Pushing Quick JS/UI Updates Without Rebuilding (OTA)

Once this APK is installed (`channel: preview`), any future changes to screens, AI prompts, fetchers, or styles can be pushed straight to your phone in ~30 seconds:

```bash
eas update --branch preview --message "Describe update"
```

## Setup Inside the App (Backup & AI Tab)

1. **Gemini API Key (Free tier)**:
   - Visit https://aistudio.google.com/apikey and create a key.
   - Paste it in **Backup & AI → Gemini AI Summarizer → Save Key** and tap **Test**.
2. **YouTube Top Comments (Optional, Free)**:
   - In Google Cloud Console, enable **YouTube Data API v3** and create an API key.
   - Paste it in **Backup & AI → YouTube Comments**.
3. **Direct Google Drive Sync (Optional)**:
   - In Google Cloud Console, enable **Google Drive API**.
   - Configure **OAuth consent screen** (External → add your email as Test User).
   - Create an **OAuth Client ID** for Android (package name `com.keepvault.app`) with redirect scheme `keepvault`.
   - Paste the Client ID in **Backup & AI → One-Tap Google Drive Sync** and tap **Connect Google Drive**.
   - *(Tip: Even without OAuth setup, **Export ZIP → Save to Drive** works immediately!)*

## Type Check

```bash
npx tsc --noEmit
```
