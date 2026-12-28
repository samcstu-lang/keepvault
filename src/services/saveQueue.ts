import { QueueSnapshot, SavedItem } from '../types';
import {
  cleanTrackingParams,
  detectPlatform,
  extractUrlsFromText,
  generateId,
  getHostname,
  normalizeUrl,
} from '../utils/url';
import {
  findItemByUrl,
  getAllItems,
  getExistingCategories,
  getItemById,
  getPreferences,
  upsertItem,
} from './db';
import { fetchPostMetadata } from './fetcher';
import { summarizeItemWithGemini } from './gemini';
import { copyLocalImageToVault, downloadImageToVault } from './media';
import { getGeminiApiKey } from './settings';

interface QueueJob {
  itemId: string;
  url: string | null;
  sharedText?: string;
  captionOverride?: string;
  commentsOverride?: string;
  skipAi?: boolean;
  attempt: number;
  forceRefetch?: boolean;
}

type QueueListener = (snapshot: QueueSnapshot, changedItem?: SavedItem) => void;

export interface EnqueueInput {
  rawUrls?: string[];
  sharedText?: string;
  sharedImageUris?: string[];
  captionOverride?: string;
  commentsOverride?: string;
  notes?: string;
  skipAi?: boolean;
}

export interface EnqueueResult {
  queuedItems: SavedItem[];
  duplicates: SavedItem[];
}

const MAX_AUTO_ATTEMPTS = 3; // 1 initial try + 2 automatic retries after batch finishes

const queue: QueueJob[] = [];
const retryQueue: QueueJob[] = [];
const listeners = new Set<QueueListener>();

let isRunning = false;
let activeItemTitle: string | null = null;
let activeStage: QueueSnapshot['activeStage'] = null;
let totalInBatch = 0;
let completedInBatch = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(message: string): boolean {
  const lower = message.toLowerCase();
  // Never waste retries when the user hasn't configured a key yet
  if (lower.includes('api key') && (lower.includes('add your') || lower.includes('invalid'))) {
    return false;
  }
  return true;
}

function emit(changedItem?: SavedItem): void {
  const snapshot: QueueSnapshot = {
    pendingCount: queue.length + retryQueue.length,
    activeCount: isRunning ? 1 : 0,
    activeItemTitle,
    activeStage,
    totalInBatch,
    completedInBatch,
    retryingCount: retryQueue.length,
  };
  for (const listener of listeners) {
    try {
      listener(snapshot, changedItem);
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeSaveQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  listener({
    pendingCount: queue.length + retryQueue.length,
    activeCount: isRunning ? 1 : 0,
    activeItemTitle,
    activeStage,
    totalInBatch,
    completedInBatch,
    retryingCount: retryQueue.length,
  });
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Immediately saves placeholder records for 1 or MANY URLs (or screenshot-only share)
 * and kicks off background fetching + Gemini summarization without blocking the UI.
 */
export async function enqueueSaves(input: EnqueueInput): Promise<EnqueueResult> {
  const urlsFromRaw = (input.rawUrls ?? [])
    .map((u) => normalizeUrl(u))
    .filter((u): u is string => Boolean(u));
  const urlsFromText = input.sharedText ? extractUrlsFromText(input.sharedText) : [];
  const uniqueUrls = Array.from(
    new Set([...urlsFromRaw, ...urlsFromText].map((u) => cleanTrackingParams(u)))
  );

  const queuedItems: SavedItem[] = [];
  const duplicates: SavedItem[] = [];

  if (uniqueUrls.length === 0) {
    const id = generateId();
    const now = Date.now();
    const storedImages: string[] = [];
    for (let i = 0; i < (input.sharedImageUris ?? []).length; i += 1) {
      const saved = await copyLocalImageToVault(input.sharedImageUris![i], id, i);
      if (saved) storedImages.push(saved);
    }
    const item: SavedItem = {
      id,
      url: `keepvault://note/${id}`,
      platform: 'web',
      title: input.captionOverride?.slice(0, 60) || 'Saved Screenshot',
      author: null,
      caption: [input.captionOverride?.trim(), input.sharedText?.trim()]
        .filter(Boolean)
        .join('\n\n'),
      comments: input.commentsOverride?.trim() ?? '',
      summary: '',
      keyPoints: [],
      commentInsights: null,
      extractedLinks: [],
      tags: [],
      category: 'Other',
      notes: input.notes?.trim() ?? '',
      imageUris: storedImages,
      isFavorite: false,
      fetchStatus: 'ok',
      fetchNote: null,
      summaryStatus: input.skipAi ? 'idle' : 'queued',
      summaryError: null,
      createdAt: now,
      updatedAt: now,
      summarizedAt: null,
      summarizedModel: null,
    };
    await upsertItem(item);
    queuedItems.push(item);
    queue.push({ itemId: id, url: null, skipAi: input.skipAi, attempt: 1 });
    totalInBatch += 1;
    emit(item);
    void pumpQueue();
    return { queuedItems, duplicates };
  }

  const isSingleUrl = uniqueUrls.length === 1;
  for (const cleanUrl of uniqueUrls) {
    const existing = await findItemByUrl(cleanUrl);
    const hasNewExtras =
      (isSingleUrl && Boolean(input.sharedImageUris?.length)) ||
      Boolean(input.captionOverride?.trim()) ||
      Boolean(input.commentsOverride?.trim());

    if (existing && !hasNewExtras) {
      duplicates.push(existing);
      continue;
    }

    const id = existing?.id ?? generateId();
    const now = Date.now();
    const platform = detectPlatform(cleanUrl);

    const storedImages: string[] = existing ? [...existing.imageUris] : [];
    if (isSingleUrl && input.sharedImageUris?.length) {
      for (let i = 0; i < input.sharedImageUris.length; i += 1) {
        const saved = await copyLocalImageToVault(
          input.sharedImageUris[i],
          id,
          storedImages.length + i
        );
        if (saved) storedImages.push(saved);
      }
    }

    const extraText = isSingleUrl
      ? (input.sharedText ?? '').replace(cleanUrl, '').trim()
      : '';
    const mergedCaption = [
      existing?.caption ?? '',
      input.captionOverride?.trim() ?? '',
      extraText && !existing?.caption.includes(extraText) ? extraText : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .trim();

    const item: SavedItem = {
      id,
      url: cleanUrl,
      platform,
      title: existing?.title ?? `Saving ${getHostname(cleanUrl)}...`,
      author: existing?.author ?? null,
      caption: mergedCaption,
      comments: [existing?.comments ?? '', input.commentsOverride?.trim() ?? '']
        .filter(Boolean)
        .join('\n\n')
        .trim(),
      summary: existing?.summary ?? '',
      keyPoints: existing?.keyPoints ?? [],
      commentInsights: existing?.commentInsights ?? null,
      extractedLinks: existing?.extractedLinks ?? [],
      tags: existing?.tags ?? [],
      category: existing?.category ?? 'Other',
      notes: [existing?.notes ?? '', input.notes?.trim() ?? '']
        .filter(Boolean)
        .join('\n')
        .trim(),
      imageUris: storedImages,
      isFavorite: existing?.isFavorite ?? false,
      fetchStatus: existing?.fetchStatus ?? 'partial',
      fetchNote: existing?.fetchNote ?? null,
      summaryStatus: input.skipAi ? 'idle' : 'queued',
      summaryError: null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      summarizedAt: existing?.summarizedAt ?? null,
      summarizedModel: existing?.summarizedModel ?? null,
    };

    await upsertItem(item);
    queuedItems.push(item);
    queue.push({
      itemId: id,
      url: cleanUrl,
      sharedText: isSingleUrl ? input.sharedText : undefined,
      captionOverride: input.captionOverride,
      commentsOverride: input.commentsOverride,
      skipAi: input.skipAi,
      attempt: 1,
    });
    totalInBatch += 1;
    emit(item);
  }

  void pumpQueue();
  return { queuedItems, duplicates };
}

/** Re-queues AI summarization (and re-fetch if needed) for a single existing item. */
export async function enqueueResummarize(itemId: string): Promise<void> {
  const item = await getItemById(itemId);
  if (!item) return;
  const isRealUrl = item.url.startsWith('http://') || item.url.startsWith('https://');
  const updated: SavedItem = {
    ...item,
    summaryStatus: 'queued',
    summaryError: null,
    updatedAt: Date.now(),
  };
  await upsertItem(updated);
  queue.push({
    itemId,
    url: isRealUrl && (!item.caption.trim() || item.fetchStatus === 'needs_manual') ? item.url : null,
    skipAi: false,
    attempt: 1,
    forceRefetch: isRealUrl && (!item.caption.trim() || item.fetchStatus === 'needs_manual'),
  });
  totalInBatch += 1;
  emit(updated);
  void pumpQueue();
}

/** Sweeps every item currently in `error` state back into the retry queue. */
export async function enqueueAllFailed(): Promise<number> {
  const all = await getAllItems();
  const failed = all.filter((i) => i.summaryStatus === 'error');
  for (const item of failed) {
    const isRealUrl = item.url.startsWith('http://') || item.url.startsWith('https://');
    const updated: SavedItem = {
      ...item,
      summaryStatus: 'queued',
      summaryError: null,
      updatedAt: Date.now(),
    };
    await upsertItem(updated);
    queue.push({
      itemId: item.id,
      url: isRealUrl ? item.url : null,
      skipAi: false,
      attempt: 1,
      forceRefetch: isRealUrl,
    });
    totalInBatch += 1;
    emit(updated);
  }
  if (failed.length > 0) void pumpQueue();
  return failed.length;
}

function scheduleRetry(job: QueueJob, forceRefetch: boolean): void {
  retryQueue.push({
    ...job,
    attempt: job.attempt + 1,
    forceRefetch: forceRefetch || job.forceRefetch,
  });
}

async function pumpQueue(): Promise<void> {
  if (isRunning) return;
  isRunning = true;

  try {
    while (queue.length > 0 || retryQueue.length > 0) {
      // Main pass finishes ALL fresh links first before retrying failed ones
      if (queue.length === 0 && retryQueue.length > 0) {
        const nextRound = retryQueue.splice(0, retryQueue.length);
        const maxAttempt = nextRound.reduce((m, j) => Math.max(m, j.attempt), 2);
        const cooldownMs = maxAttempt >= 3 ? 6000 : 3000;

        activeStage = 'retrying';
        activeItemTitle = `Cooling down before retrying ${nextRound.length} link${nextRound.length === 1 ? '' : 's'}...`;
        emit();
        await sleep(cooldownMs);

        queue.push(...nextRound);
        emit();
      }

      const job = queue.shift();
      if (!job) continue;

      await processJob(job);
      completedInBatch += 1;

      // Tiny breather between back-to-back Gemini calls reduces 429 rate limits in large batches
      if (queue.length > 0) {
        await sleep(600);
      }
      emit();
    }
  } finally {
    isRunning = false;
    activeItemTitle = null;
    activeStage = null;
    totalInBatch = 0;
    completedInBatch = 0;
    emit();
  }
}

async function processJob(job: QueueJob): Promise<void> {
  let item = await getItemById(job.itemId);
  if (!item) return;

  activeItemTitle = item.title;
  const shouldFetch = Boolean(
    job.url && (job.attempt === 1 || job.forceRefetch || !item.caption.trim())
  );
  let fetchHadTransientFailure = false;

  // Step 1: Fetch metadata & thumbnail
  if (shouldFetch && job.url) {
    activeStage = job.attempt > 1 ? 'retrying' : 'fetching';
    item = {
      ...item,
      summaryStatus: 'fetching',
      summaryError: null,
      updatedAt: Date.now(),
    };
    await upsertItem(item);
    emit(item);

    try {
      const fetched = await fetchPostMetadata(job.url);
      if (fetched.fetchStatus === 'needs_manual' && !fetched.caption.trim() && job.attempt < MAX_AUTO_ATTEMPTS) {
        fetchHadTransientFailure = true;
      }

      const storedImages = [...item.imageUris];
      for (const remoteUrl of fetched.remoteImageUrls) {
        if (storedImages.length >= 4) break;
        const downloaded = await downloadImageToVault(
          remoteUrl,
          item.id,
          storedImages.length
        );
        if (downloaded) {
          storedImages.push(downloaded);
          break;
        }
      }

      const mergedCaption = [
        item.caption,
        fetched.caption && !item.caption.includes(fetched.caption)
          ? fetched.caption
          : '',
      ]
        .filter(Boolean)
        .join('\n\n')
        .trim();

      const mergedComments = [
        item.comments,
        fetched.comments && !item.comments.includes(fetched.comments)
          ? fetched.comments
          : '',
      ]
        .filter(Boolean)
        .join('\n\n')
        .trim();

      item = {
        ...item,
        title:
          fetched.title && fetched.title.trim()
            ? fetched.title
            : item.title,
        author: fetched.author ?? item.author,
        caption: mergedCaption,
        comments: mergedComments,
        extractedLinks: Array.from(
          new Set([
            ...item.extractedLinks,
            ...extractUrlsFromText(`${mergedCaption}\n${mergedComments}`).filter(
              (u) => cleanTrackingParams(u) !== job.url
            ),
          ])
        ),
        tags: Array.from(new Set([...item.tags, ...fetched.suggestedTags])),
        category:
          item.category && item.category !== 'Other'
            ? item.category
            : fetched.suggestedCategory,
        imageUris: storedImages,
        fetchStatus: fetched.fetchStatus,
        fetchNote: fetched.fetchNote,
        updatedAt: Date.now(),
      };
      activeItemTitle = item.title;
      await upsertItem(item);
      emit(item);
    } catch {
      fetchHadTransientFailure = true;
      item = {
        ...item,
        fetchStatus: 'needs_manual',
        fetchNote: 'Could not auto-fetch link details. Add a screenshot or caption anytime.',
        updatedAt: Date.now(),
      };
      await upsertItem(item);
      emit(item);
    }
  }

  // Step 2: Summarize with Gemini AI in background
  const prefs = await getPreferences();
  const geminiKey = await getGeminiApiKey();
  const hasContent =
    item.caption.trim().length > 0 ||
    item.comments.trim().length > 0 ||
    item.imageUris.length > 0 ||
    item.title.trim().length > 6;

  if (job.skipAi || !prefs.autoSummarize || !geminiKey || !hasContent) {
    // If fetching failed transiently and we haven't exhausted retries, retry after batch!
    if (fetchHadTransientFailure && job.url && job.attempt < MAX_AUTO_ATTEMPTS) {
      item = {
        ...item,
        summaryStatus: 'queued',
        summaryError: null,
        updatedAt: Date.now(),
      };
      await upsertItem(item);
      scheduleRetry(job, true);
      emit(item);
      return;
    }

    item = {
      ...item,
      summaryStatus: item.summary.trim() ? 'done' : 'idle',
      summaryError: !geminiKey && prefs.autoSummarize ? 'No Gemini API key set' : null,
      updatedAt: Date.now(),
    };
    await upsertItem(item);
    emit(item);
    return;
  }

  activeStage = job.attempt > 1 ? 'retrying' : 'summarizing';
  item = {
    ...item,
    summaryStatus: 'summarizing',
    summaryError: null,
    updatedAt: Date.now(),
  };
  await upsertItem(item);
  emit(item);

  try {
    const existingCategories = await getExistingCategories();
    const { result, model } = await summarizeItemWithGemini(
      item,
      prefs.geminiModel,
      { existingCategories, maxImages: 2 }
    );
    item = {
      ...item,
      title: result.title || item.title,
      summary: result.summary,
      keyPoints: result.keyPoints,
      commentInsights: result.commentInsights,
      extractedLinks: Array.from(
        new Set([...item.extractedLinks, ...result.extractedLinks])
      ),
      tags: Array.from(new Set([...result.tags, ...item.tags])).slice(0, 8),
      category: result.category || item.category || 'Other',
      summaryStatus: 'done',
      summaryError: null,
      summarizedAt: Date.now(),
      summarizedModel: model,
      updatedAt: Date.now(),
    };
    await upsertItem(item);
    emit(item);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Summary failed.';
    if (job.attempt < MAX_AUTO_ATTEMPTS && isRetryableError(message)) {
      // Automatically queue for second-pass retry AFTER other links finish!
      item = {
        ...item,
        summaryStatus: 'queued',
        summaryError: `Retry ${job.attempt + 1}/${MAX_AUTO_ATTEMPTS} queued after batch`,
        updatedAt: Date.now(),
      };
      await upsertItem(item);
      scheduleRetry(job, fetchHadTransientFailure || !item.caption.trim());
      emit(item);
    } else {
      item = {
        ...item,
        summaryStatus: 'error',
        summaryError: message,
        updatedAt: Date.now(),
      };
      await upsertItem(item);
      emit(item);
    }
  }
}
