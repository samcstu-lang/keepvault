# KeepVault

A personal, offline-first **AMOLED black** Android bookmarking app built with **Expo (React Native + TypeScript)**. Share posts, reels, videos, websites, and GitHub repos from **Instagram, Threads, Facebook, YouTube, GitHub, or any browser**, keep screenshots + captions + comments **forever on your device**, summarize and search them with **Gemini AI**, and back up everything to **Google Drive**.

## Download

Grab the latest standalone **`KeepVault.v1.1.0.apk`** from the **Releases** page on this repository, open it on your Android phone, and allow **Install unknown apps** if prompted.  
*(When upgrading from an earlier version, install the new APK directly over the existing app without uninstalling—your saved posts, screenshots, collections, and API keys are preserved.)*

---

## Features

### Capturing & Saving
- **Native Android Share Sheet (`expo-share-intent`)**: Share links, text+links, or single/multiple screenshots straight from **Instagram, Threads, Facebook, YouTube, Chrome**, or any Android app directly into KeepVault.
- **Multi-Link Batch Paste**: Paste one or multiple URLs (separated by spaces or newlines) in the `+` sheet and queue all of them in a single tap.
- **Smart Platform-Aware Link Fetcher**:
  - **YouTube**: Automatically fetches video title, channel, best-resolution thumbnail, description, and (with an optional free YouTube Data API v3 key) **top comments**.
  - **GitHub**: Automatically fetches stars, language, license, topics, social preview image, and a **README excerpt**.
  - **Instagram / Threads / Facebook / Websites**: Extracts public Open Graph titles, captions, and preview images, and strips noisy tracking parameters (`igsh`, `utm_*`, `fbclid`, etc.) for clean deduplication.
- **In-App Browser Snapshot Fallback (`Snap Browser`)**: Open any login-walled Instagram, Threads, or Facebook post inside the built-in browser (cookies stay locally on your phone), then tap **Snap Screenshot** to capture what you see or **Grab Text** to pull visible caption/comment text.
- **Gallery Screenshots & Fullscreen Viewer**: Attach up to 4+ screenshots per post from your gallery, view them fullscreen, or remove individual snapshots anytime.
- **Permanent Offline Local Storage**: All metadata lives in **SQLite** (`expo-sqlite`) and every thumbnail/screenshot is saved permanently inside app storage (`keepvault_media/`), so nothing breaks if original posts are deleted or links rot.

### Background Queue & Reliability
- **Non-Blocking Background Save Queue**: Sharing a link saves immediately and queues fetching + Gemini summarization in the background—keep scrolling and share 5, 10, or more links back-to-back without ever waiting.
- **Automatic Second-Pass Retry**: When sharing large bursts of links, any link that hits a transient network glitch or API rate limit cools down automatically (3s → 6s) and retries up to 2 more times after the rest of the batch finishes, re-fetching metadata when missing.
- **Live Queue Banner & One-Tap Retry All**: Tracks live progress (`Fetching`, `Summarizing`, `Retrying`, remaining count) right at the top of the Vault, shows per-card status pills (`Queued`, `Fetching`, `AI...`, `Retry AI`, `AI`), and surfaces a **Retry banner** for any items that still fail offline.

### AI Summaries & Chat
- **Multimodal Gemini AI Summarizer**: Calls `POST /v1/interactions` directly using your own Gemini API key (encrypted in `expo-secure-store`). Reads captions, comments, personal notes, **and saved screenshots (OCR + vision)** together.
  - Switchable models: **`gemini-3.5-flash-lite`** (fast default), **`gemini-3.1-flash-lite`** (ultra-fast), or **`gemini-helium`** (deepest).
  - Structured output: concise summary, key bullet takeaways, **comment insights** (gotchas, alternatives, tips), **extracted links / tools / GitHub repos** (tappable!), searchable tags, and **dynamic category assignment**.
  - Toggle **Auto-summarize in background** on/off, or tap **Re-summarize** / **Re-fetch Info** on any post anytime.
- **Ask AI (Chat With Your Vault)**: Dedicated **Ask AI** tab with starter prompts. Ask natural-language questions across your entire vault (e.g., *"Which background remover did I save?"* or *"Show me GitHub repos for Android"*) and jump straight into clickable **Matched Saves**.
- **Related Saves (Offline Similarity)**: Every post detail screen automatically lists related bookmarks based on shared category, tags, extracted links/repos, domain, and title keywords—instant and 100% offline with zero extra API calls.

### Organization, Search & Browsing
- **Dynamic AI Categories**: Gemini picks from your existing categories or invents a crisp new 1–3 word category (with consistent auto-assigned colors). Tap any post's category badge—or use Quick Actions—to move to another existing category or create your own custom category.
- **Collections / Folders**: Dedicated **Folders** tab with colored folder cards and thumbnail mosaics. Group posts into manual collections (e.g., *Weekend Projects*, *Design Inspo*, *Travel*); posts can belong to multiple collections.
- **Full-Text Search, Filters & Sort**: Search across titles, summaries, captions, comments, comment insights, notes, tags, categories, extracted links, and URLs. Combine **Platform pills** (`All`, `Starred`, `Instagram`, `Threads`, `Facebook`, `YouTube`, `GitHub`, `Web`), dynamic **Categories row** (sorted by count), **Status filters** (`AI Summarized`, `Needs Summary`, `Has Screenshots`), and **Sort modes** (`Newest`, `Oldest`, `Title A–Z`).
- **Swipe Left / Right Card Navigation**: Inside any saved post, swipe left for the **next** card or right for the **previous** card (with drag feedback, subtle haptics, top-bar `< 3 / 12 >` counter, automatic scroll-to-top, and a toast when you reach the start or end of the deck). Context-aware—swipes through the exact Vault or Collection list you opened from.
- **Long-Press Quick Actions**: Long-press any card (in List or Grid view) to open an AMOLED action sheet: **Open Original Link**, **Star / Unstar**, **Summarize / Re-summarize with AI**, **Move Category**, **Add to Collection**, **Share Post**, or **Delete**.
- **Inline Editing**: Edit title, caption/description, top comments, personal notes, and tags on any saved post.

### Design & UX
- **True AMOLED Black Theme**: Pure `#000000` background and bottom navigation bar with subtle `#090B0F` cards and crisp `#1B202B` borders.
- **6 Switchable Accent Colors**: Customize the AMOLED theme live in **Backup → AMOLED Appearance** (`Indigo`, `Emerald`, `Rose`, `Cyan`, `Amber`, `Violet`).
- **List & 2-Column Grid Views**: Toggle instantly from the Vault header, Filters panel, or Backup tab; preference persists across restarts.
- **Proper Android Hardware Back Stack**: Pressing Back closes open modals → steps back through Related Saves / Detail view → exits a Collection folder → returns to Vault home. Only exits to the phone home screen from the root Vault tab.
- **Smart Keyboard Handling**: Automatic keyboard-overlap adjustment across every screen, modal, and input field (including Ask AI, Add Link, Category/Collection pickers, Detail editor, and API key fields), plus auto-hiding the bottom tab bar while typing for extra room.

### Reminders, Backup & Updates
- **Revisiting Reminders / Weekly Digest (`expo-notifications`)**: Optional local **Daily**, **Every 3 days**, or **Weekly** notifications that resurface older forgotten saves—tap a notification to jump straight into that post. Includes a **Send Test Notification** button.
- **Manual ZIP Export / Import *(Recommended — No Login Needed)***: You **do not** need to sign in with Google Drive at all. Use **Backup → Export ZIP** (choose *Save to Drive* or Files) and **Restore ZIP** anytime to back up and restore your complete archive (`data.json` + all screenshots + all collections).
- **Google Drive Backup & Restore *(Optional — Native Google Sign-In)***: Uses Google Play Services (`@react-native-google-signin/google-signin`) to upload, list, and smart-merge full archives in a `KeepVault Backups` folder on your Drive. *(Note: Since this is a personal, unverified app, Google displays a **"Google hasn't verified this app"** warning during sign-in. You can either safely skip Drive Sign-In and use **Export ZIP / Restore ZIP** instead, or add your Gmail under Test Users in your own Google Cloud project.)*
- **OTA Updates (`expo-updates`)**: Future JavaScript, UI, and AI prompt updates can be pushed over the air without reinstalling the APK.

---

## Setup Inside the App (**Backup** Tab)

1. **Gemini API Key (Free tier)**
   - Visit https://aistudio.google.com/apikey to generate a key.
   - Paste it in **Backup → Gemini AI Summarizer → Save Key** and tap **Test**.
2. **YouTube Top Comments (Optional, Free)**
   - In Google Cloud Console, enable **YouTube Data API v3** and create an API key.
   - Paste it in **Backup → YouTube Comments**.
3. **Backup & Restore — No Google Login Required**
   - **Recommended:** Skip Google Drive Sign-In completely and use **Backup → Export ZIP** (select *Save to Drive* or save locally) and **Restore ZIP** anytime. It saves and restores **everything**—all posts, AI summaries, categories, collections, and screenshots.
   - **Optional (One-Tap Google Drive Sync):** Because KeepVault is a personal/self-signed APK, Google Drive Sign-In displays **"Google hasn't verified this app"** (and requires your Gmail to be added as a Test User in your own Google Cloud project to avoid `403: access_denied`). If you still want direct Drive sync:
     - Enable **Google Drive API** in Google Cloud Console.
     - Configure **OAuth consent screen / Audience** and add your Gmail under **Test users**.
     - Create Credentials → **OAuth Client ID → Android** with package name `com.keepvault.app` and your EAS keystore SHA-1 fingerprint.
     - Tap **Backup → Connect Google Drive**.
