import { SavedItem } from '../types';
import { extractYouTubeId, getHostname, parseGitHubRepo } from '../utils/url';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'what',
  'how', 'why', 'who', 'when', 'where', 'are', 'was', 'were', 'been', 'will',
  'can', 'about', 'into', 'over', 'more', 'just', 'like', 'some', 'make', 'using',
  'best', 'free', 'tool', 'tools', 'video', 'post', 'repo', 'github', 'youtube',
  'instagram', 'threads', 'facebook', 'link', 'saved', 'save', 'new', 'you',
]);

function tokenize(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return new Set(words);
}

/** Returns canonical fingerprint for duplicate checking (YouTube ID, GitHub repo, or normalized URL). */
export function getCanonicalFingerprint(url: string): string {
  const yt = extractYouTubeId(url);
  if (yt) return `yt:${yt}`;
  const gh = parseGitHubRepo(url);
  if (gh) return `gh:${gh.owner.toLowerCase()}/${gh.repo.toLowerCase()}`;
  return url.toLowerCase().replace(/\/+$/, '');
}

/** Finds likely duplicate/overlapping saves in the vault. */
export function findSimilarDuplicate(url: string, items: SavedItem[]): SavedItem | null {
  const fp = getCanonicalFingerprint(url);
  for (const item of items) {
    if (getCanonicalFingerprint(item.url) === fp) return item;
  }
  return null;
}

/** Computes top related posts offline using shared tags, category, links, domain & keywords. */
export function getRelatedItems(
  target: SavedItem,
  allItems: SavedItem[],
  limit = 4
): SavedItem[] {
  const targetTags = new Set(target.tags.map((t) => t.toLowerCase()));
  const targetLinks = new Set(target.extractedLinks.map((l) => l.toLowerCase()));
  const targetWords = tokenize(
    `${target.title} ${target.summary} ${target.category} ${target.tags.join(' ')}`
  );
  const targetHost = getHostname(target.url);
  const isSocialHost =
    targetHost.includes('instagram') ||
    targetHost.includes('threads') ||
    targetHost.includes('facebook') ||
    targetHost.includes('youtube') ||
    targetHost.includes('youtu.be');

  const scored: Array<{ item: SavedItem; score: number }> = [];

  for (const candidate of allItems) {
    if (candidate.id === target.id) continue;
    let score = 0;

    // Shared category
    if (
      candidate.category &&
      target.category &&
      candidate.category.toLowerCase() === target.category.toLowerCase()
    ) {
      score += 3;
    }

    // Shared tags
    for (const tag of candidate.tags) {
      if (targetTags.has(tag.toLowerCase())) score += 2.5;
    }

    // Shared extracted tools / links / repos
    for (const lnk of candidate.extractedLinks) {
      if (targetLinks.has(lnk.toLowerCase())) score += 4;
    }

    // Same non-social domain (e.g., two articles from same blog)
    if (!isSocialHost && getHostname(candidate.url) === targetHost) {
      score += 2;
    }

    // Keyword overlap
    const candWords = tokenize(
      `${candidate.title} ${candidate.summary} ${candidate.tags.join(' ')}`
    );
    let overlap = 0;
    for (const w of candWords) {
      if (targetWords.has(w)) overlap += 1;
    }
    score += Math.min(overlap * 0.9, 6);

    if (score >= 2.5) {
      scored.push({ item: candidate, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || b.item.createdAt - a.item.createdAt)
    .slice(0, limit)
    .map((s) => s.item);
}
