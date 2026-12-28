# KeepVault

A local-first, **AMOLED black** Android bookmarking app built with **Expo SDK 58 (React Native + TypeScript)** that lets you share posts from **Instagram, Threads, Facebook, YouTube, GitHub, and any website**, keep screenshots + captions + comments **forever on your device**, summarize & query them with **Gemini AI**, and back up / restore everything via **Google Drive**.

## Features (v1.1.0)

- **Native Android Share Sheet (`expo-share-intent`)**: Share links, captions, or screenshots straight from Instagram, Threads, Facebook, YouTube, Chrome, or any app.
- **Multi-Link Background Queue + Auto-Retry**: Share links back-to-back (or paste multiple links at once) without waiting. Links save immediately and summarize in the background; any failed links automatically cool down and retry after the rest of the batch finishes, with a one-tap **Retry banner** for offline failures.
- **Smart Link Fetcher**:
  - **YouTube**: Pulls title, channel, best-res thumbnail, description, and (with an optional free YouTube Data API v3 key) **top comments**.
  - **GitHub**: Pulls stars, language, license, topics, preview card, and **README excerpt**.
  - **Instagram / Threads / Facebook / Websites**: Pulls public Open Graph previews & captions. For login-walled posts, use **Snap Browser** (in-app browser with persistent login cookies + **Snap Screenshot** + **Grab Text**) or attach screenshots from your gallery.
- **Multimodal Gemini AI Summarizer**: Calls `POST /v1/interactions` (`gemini-3.5-flash-lite` default; switchable to `gemini-3.1-flash-lite` or `gemini-helium`) using caption, comments, notes, and saved screenshots (OCR + vision) to generate:
  - Crisp summary & key takeaways
  - Comment insights (gotchas, alternatives, tips)
  - Extracted tool names, URLs & GitHub repos
  - **Dynamic AI Categories** (reuses existing categories or invents a new 1–3 word category; editable anytime)
  - Searchable tags
- **Ask AI (Chat With Your Vault)**: Ask natural-language questions across all your saved posts and jump directly into clickable matched saves.
- **Collections / Folders & Related Saves**: Group posts into custom colored folders with thumbnail mosaics (synced in backups!), and discover **Related Saves** automatically offline inside every post.
- **AMOLED Black UI + Custom Accents**: Pure `#000000` background with 6 switchable accent colors (`Indigo`, `Emerald`, `Rose`, `Cyan`, `Amber`, `Violet`), **List & 2-column Grid views**, **swipe left/right** between saved cards (with counter & end-of-cards toast), **long-press Quick Actions**, and proper Android hardware **Back** navigation.
- **Revisiting Reminders (`expo-notifications`)**: Optional local **Daily / Every 3 days / Weekly** digest notifications that resurface older forgotten saves—tap to open directly.
- **Google Drive Backup & Restore**:
  - **One-Tap Native Google Sign-In (`@react-native-google-signin/google-signin`)**: Uploads, lists, and restores full archives (`data.json` + screenshots + collections) in a `KeepVault Backups` folder on your Drive.
  - **Instant ZIP Backup**: Export / restore `keepvault-backup-YYYY-MM-DD.zip` anytime via the Android share sheet & file picker.
- **OTA Updates (`expo-updates`)**: Push future JS/UI/AI updates over the air without rebuilding the APK.

## Build & Install

### Install prebuilt APK
Download `KeepVault-v1.1.0.apk` from **Releases**, open it on your Android phone, and allow **Install unknown apps** if prompted.

### Build from source (EAS Cloud Build)
```bash
npm install
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

### Push JS / UI updates (OTA)
```bash
eas update --branch preview --message "Describe your update"
```

## Setup Inside the App (**Backup** Tab)

1. **Gemini API Key (Free tier)**:
   - Visit https://aistudio.google.com/apikey to create a key.
   - Paste it in **Backup → Gemini AI Summarizer → Save Key** and tap **Test**.
2. **YouTube Top Comments (Optional, Free)**:
   - In Google Cloud Console, enable **YouTube Data API v3** and create an API key.
   - Paste it in **Backup → YouTube Comments**.
3. **Google Drive Backup & Restore**:
   - In Google Cloud Console, enable **Google Drive API**.
   - Configure **OAuth consent screen / Audience** and add your Gmail address under **Test users**.
   - Create Credentials → **OAuth Client ID → Android** with package name `com.keepvault.app` and your EAS keystore SHA-1 (`eas credentials` → Android → preview → Keystore).
   - Tap **Backup → Connect Google Drive**.
   - *(Even without OAuth setup, **Export ZIP → Save to Drive** works immediately!)*

## Type Check

```bash
npx tsc --noEmit
```
