import { FetchedPostData, SaveCategory } from '../types';
import { cleanText, looksLikeLoginWall, parseMetaTags } from '../utils/html';
import {
  cleanTrackingParams,
  detectPlatform,
  extractYouTubeId,
  getHostname,
  parseGitHubRepo,
} from '../utils/url';
import { getYouTubeApiKey } from './settings';

const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 12_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYouTube(url: string): Promise<FetchedPostData> {
  const videoId = extractYouTubeId(url);
  const canonicalUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : cleanTrackingParams(url);

  let title = '';
  let author: string | null = null;
  let caption = '';
  let comments = '';
  const remoteImageUrls: string[] = [];

  if (videoId) {
    remoteImageUrls.push(`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`);
    remoteImageUrls.push(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);
  }

  // 1. YouTube oEmbed (fast, reliable, no API key required)
  try {
    const oembedRes = await fetchWithTimeout(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`
    );
    if (oembedRes.ok) {
      const data = await oembedRes.json();
      if (data.title) title = cleanText(data.title);
      if (data.author_name) author = cleanText(data.author_name);
      if (data.thumbnail_url) remoteImageUrls.unshift(data.thumbnail_url);
    }
  } catch {
    // Continue to next source
  }

  // 2. Optional YouTube Data API v3 for full description + top comments
  const ytKey = await getYouTubeApiKey();
  let gotCommentsFromApi = false;
  if (ytKey && videoId) {
    try {
      const videoRes = await fetchWithTimeout(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(
          videoId
        )}&key=${encodeURIComponent(ytKey)}`
      );
      if (videoRes.ok) {
        const videoJson = await videoRes.json();
        const snippet = videoJson.items?.[0]?.snippet;
        if (snippet) {
          title = snippet.title || title;
          author = snippet.channelTitle || author;
          caption = cleanText(snippet.description || '');
        }
      }
    } catch {
      // Ignore and try HTML fallback
    }

    try {
      const commentsRes = await fetchWithTimeout(
        `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(
          videoId
        )}&order=relevance&maxResults=8&textFormat=plainText&key=${encodeURIComponent(ytKey)}`
      );
      if (commentsRes.ok) {
        const json = await commentsRes.json();
        const items: string[] = [];
        for (const thread of json.items ?? []) {
          const top = thread?.snippet?.topLevelComment?.snippet;
          if (!top?.textDisplay) continue;
          const who = top.authorDisplayName ? `${top.authorDisplayName}: ` : '';
          const likes = top.likeCount ? ` (${top.likeCount} likes)` : '';
          items.push(`• ${who}${cleanText(top.textDisplay).slice(0, 280)}${likes}`);
        }
        if (items.length > 0) {
          comments = items.join('\n');
          gotCommentsFromApi = true;
        }
      }
    } catch {
      // Comments may be disabled or quota hit
    }
  }

  // 3. Public HTML metadata fallback if description is missing
  if (!caption || !title) {
    try {
      const htmlRes = await fetchWithTimeout(canonicalUrl, {
        headers: { 'User-Agent': MOBILE_UA, 'Accept-Language': 'en-US,en;q=0.9' },
      });
      if (htmlRes.ok) {
        const html = await htmlRes.text();
        const meta = parseMetaTags(html, canonicalUrl);
        if (!title && meta.title) title = meta.title.replace(/\s*-\s*YouTube$/i, '');
        if (!caption && meta.description) caption = meta.description;
        if (meta.image) remoteImageUrls.push(meta.image);
      }
    } catch {
      // Ignore fallback error
    }
  }

  const dedupedImages = Array.from(new Set(remoteImageUrls));
  const hasGoodInfo = Boolean(title);

  return {
    url: canonicalUrl,
    platform: 'youtube',
    title: title || 'YouTube Video',
    author,
    caption,
    comments,
    remoteImageUrls: dedupedImages.slice(0, 1),
    fetchStatus: hasGoodInfo ? (caption ? 'ok' : 'partial') : 'needs_manual',
    fetchNote: gotCommentsFromApi
      ? 'Fetched title, description, thumbnail & top comments.'
      : ytKey
        ? 'Fetched video details (comments were unavailable or disabled).'
        : 'Fetched video details & thumbnail. Add a YouTube API key in Settings to auto-fetch top comments too.',
    suggestedTags: ['youtube', 'video'],
    suggestedCategory: 'Video / Talk',
  };
}

async function fetchGitHub(url: string): Promise<FetchedPostData> {
  const cleanUrl = cleanTrackingParams(url);
  const parsed = parseGitHubRepo(cleanUrl);
  if (!parsed) {
    return fetchGenericWeb(cleanUrl, 'github');
  }

  const { owner, repo } = parsed;
  const repoUrl = `https://github.com/${owner}/${repo}`;
  const ogImage = `https://opengraph.githubassets.com/1/${owner}/${repo}`;

  let title = `${owner}/${repo}`;
  let author: string | null = owner;
  let caption = '';
  const tags: string[] = ['github'];
  let ok = false;

  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (res.ok) {
      const data = await res.json();
      ok = true;
      title = data.full_name || title;
      author = data.owner?.login || author;
      const metaBits: string[] = [];
      if (data.description) metaBits.push(data.description);
      const stats: string[] = [];
      if (typeof data.stargazers_count === 'number') {
        stats.push(`Stars: ${data.stargazers_count.toLocaleString()}`);
      }
      if (data.language) {
        stats.push(`Language: ${data.language}`);
        tags.push(String(data.language).toLowerCase());
      }
      if (data.license?.spdx_id && data.license.spdx_id !== 'NOASSERTION') {
        stats.push(`License: ${data.license.spdx_id}`);
      }
      if (data.homepage) {
        stats.push(`Website: ${data.homepage}`);
      }
      if (stats.length) metaBits.push(stats.join(' • '));
      if (Array.isArray(data.topics)) {
        for (const t of data.topics.slice(0, 4)) {
          tags.push(String(t).toLowerCase());
        }
      }
      caption = metaBits.join('\n\n');
    }
  } catch {
    // Continue to README / fallback
  }

  // Pull a concise README excerpt so Gemini can summarize what the repo actually does
  try {
    const readmeRes = await fetchWithTimeout(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
      { headers: { Accept: 'application/vnd.github.raw+json' } }
    );
    if (readmeRes.ok) {
      const readmeText = await readmeRes.text();
      const excerpt = readmeText
        .replace(/!\[[^\]]*\]\([^)]+\)/g, '') // drop image badges
        .replace(/<[^>]+>/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, 2600);
      if (excerpt) {
        caption = caption ? `${caption}\n\n--- README Excerpt ---\n${excerpt}` : excerpt;
        ok = true;
      }
    }
  } catch {
    // README optional
  }

  return {
    url: repoUrl,
    platform: 'github',
    title,
    author,
    caption,
    comments: '',
    remoteImageUrls: [ogImage],
    fetchStatus: ok ? 'ok' : 'partial',
    fetchNote: ok
      ? 'Fetched GitHub repo info, README excerpt & preview card.'
      : 'Could not reach GitHub API. Saved link and preview card.',
    suggestedTags: Array.from(new Set(tags)).slice(0, 6),
    suggestedCategory: 'GitHub Repo',
  };
}

async function fetchGenericWeb(
  url: string,
  platformOverride?: FetchedPostData['platform']
): Promise<FetchedPostData> {
  const cleanUrl = cleanTrackingParams(url);
  const platform = platformOverride ?? detectPlatform(cleanUrl);
  const isMetaSocial =
    platform === 'instagram' || platform === 'threads' || platform === 'facebook';

  let title = '';
  let author: string | null = null;
  let caption = '';
  let remoteImageUrls: string[] = [];
  let fetchStatus: FetchedPostData['fetchStatus'] = 'needs_manual';
  let fetchNote: string | null = null;

  try {
    const res = await fetchWithTimeout(cleanUrl, {
      headers: {
        'User-Agent': isMetaSocial
          ? 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
          : MOBILE_UA,
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (res.ok) {
      const html = await res.text();
      const meta = parseMetaTags(html, res.url || cleanUrl);
      const blocked = looksLikeLoginWall(html, meta.title, meta.description);

      if (!blocked) {
        title = meta.title;
        caption = meta.description;
        author = meta.author || meta.siteName;
        if (meta.image) remoteImageUrls.push(meta.image);
      }

      if (blocked || (!caption && !meta.image)) {
        fetchStatus = 'needs_manual';
        fetchNote = isMetaSocial
          ? `${platform[0].toUpperCase() + platform.slice(1)} hid full details behind a login wall. Use "Snap from Browser" or attach a screenshot / paste caption.`
          : 'Could not extract full details automatically. You can attach a screenshot or paste text below.';
      } else {
        fetchStatus = isMetaSocial ? 'partial' : 'ok';
        fetchNote = isMetaSocial
          ? 'Grabbed public preview & caption. Comments usually need login—open "Snap from Browser" or paste top comments anytime.'
          : 'Fetched page metadata and preview image.';
      }
    } else {
      fetchStatus = 'needs_manual';
      fetchNote = `Site returned HTTP ${res.status}. You can still keep this link with your own screenshot or pasted caption.`;
    }
  } catch {
    fetchStatus = 'needs_manual';
    fetchNote = isMetaSocial
      ? `${platform[0].toUpperCase() + platform.slice(1)} blocked auto-fetch. Tap "Snap from Browser" or attach a screenshot & caption.`
      : 'Network fetch failed. Saved the link so you can add a screenshot or caption later.';
  }

  const fallbackTitle = isMetaSocial
    ? `${platform[0].toUpperCase() + platform.slice(1)} post`
    : getHostname(cleanUrl);

  const suggestedCategory: SaveCategory =
    platform === 'github'
      ? 'GitHub Repo'
      : platform === 'youtube'
        ? 'Video / Talk'
        : isMetaSocial
          ? 'Idea / Inspiration'
          : 'Tool / Website';

  return {
    url: cleanUrl,
    platform,
    title: title || fallbackTitle,
    author,
    caption,
    comments: '',
    remoteImageUrls,
    fetchStatus,
    fetchNote,
    suggestedTags: platform === 'web' ? ['web'] : [platform],
    suggestedCategory,
  };
}

/** Smart platform-aware fetcher for YouTube, GitHub, Instagram, Threads, Facebook, and websites. */
export async function fetchPostMetadata(rawUrl: string): Promise<FetchedPostData> {
  const cleanUrl = cleanTrackingParams(rawUrl);
  const platform = detectPlatform(cleanUrl);
  switch (platform) {
    case 'youtube':
      return fetchYouTube(cleanUrl);
    case 'github':
      return fetchGitHub(cleanUrl);
    default:
      return fetchGenericWeb(cleanUrl, platform);
  }
}
