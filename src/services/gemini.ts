import {
  AiSummaryResult,
  DEFAULT_CATEGORIES,
  GeminiModelId,
  SavedItem,
} from '../types';
import { safeSlice, sanitizeForJson } from '../utils/text';
import { getMimeTypeFromUri, readImageBase64 } from './media';
import { getGeminiApiKey } from './settings';

const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';

const SUMMARY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Short, crisp title (max 70 chars) describing what the post/link is about.',
    },
    summary: {
      type: 'string',
      description: 'Concise 2 sentence summary explaining what this resource, trick, site, repo, or video contains.',
    },
    keyPoints: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 crisp bullet takeaways from captions, screenshot text, and comments.',
    },
    commentInsights: {
      type: ['string', 'null'],
      description: 'Short takeaway from comments (gotchas, alternatives, links), or null if no comments provided.',
    },
    extractedLinks: {
      type: 'array',
      items: { type: 'string' },
      description: 'URLs, GitHub repos (owner/repo), websites, or tool names mentioned or visible in screenshots.',
    },
    tags: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 5 short lowercase tags (e.g. github, ai, android, free-tool).',
    },
    category: {
      type: 'string',
      description:
        'A concise 1-3 word Title Case category. Prefer reusing an existing category from the provided list if it fits well; otherwise create a crisp new category name.',
    },
  },
  required: [
    'title',
    'summary',
    'keyPoints',
    'commentInsights',
    'extractedLinks',
    'tags',
    'category',
  ],
};

type InteractionContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mime_type: string };

interface InteractionStep {
  type?: string;
  content?: Array<{ type?: string; text?: string }>;
}

interface InteractionResponse {
  steps?: InteractionStep[];
  error?: { message?: string };
}

function extractOutputText(data: InteractionResponse): string {
  const steps = Array.isArray(data.steps) ? data.steps : [];
  const trailingModelSteps: InteractionStep[] = [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    if (steps[i]?.type === 'model_output') {
      trailingModelSteps.unshift(steps[i]);
    } else if (trailingModelSteps.length > 0) {
      break;
    }
  }
  const chunks: string[] = [];
  for (const step of trailingModelSteps) {
    for (const block of step.content ?? []) {
      if (block?.type === 'text' && typeof block.text === 'string') {
        chunks.push(block.text);
      }
    }
  }
  return chunks.join('\n').trim();
}

function normalizeCategoryLabel(raw: unknown): string {
  if (typeof raw !== 'string') return 'Other';
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 28);
  if (!cleaned) return 'Other';
  return cleaned;
}

export async function summarizeItemWithGemini(
  item: Pick<
    SavedItem,
    'url' | 'platform' | 'title' | 'author' | 'caption' | 'comments' | 'imageUris' | 'notes'
  >,
  model: GeminiModelId = 'gemini-3.5-flash-lite',
  options?: {
    existingCategories?: string[];
    maxImages?: number;
  }
): Promise<{ result: AiSummaryResult; model: GeminiModelId }> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Add your Gemini API key in Backup & AI to generate summaries.');
  }

  const knownCategories = Array.from(
    new Set([...(options?.existingCategories ?? []), ...DEFAULT_CATEGORIES])
  ).slice(0, 24);

  const promptParts = [
    'Summarize this saved link/post for quick recall later. Extract visible tool/repo names or URLs from screenshots.',
    `Existing categories (reuse if one fits well, otherwise invent a crisp 1-3 word Title Case category): ${knownCategories.join(', ')}.`,
    '',
    `Platform: ${item.platform}`,
    `URL: ${sanitizeForJson(item.url)}`,
    item.title ? `Title: ${sanitizeForJson(item.title)}` : '',
    item.author ? `Author: ${sanitizeForJson(item.author)}` : '',
    item.caption ? `\nCaption:\n${safeSlice(item.caption, 3500)}` : '',
    item.comments ? `\nComments:\n${safeSlice(item.comments, 2500)}` : '',
    item.notes ? `\nNotes:\n${safeSlice(item.notes, 800)}` : '',
  ].filter(Boolean);

  const inputBlocks: InteractionContentBlock[] = [
    { type: 'text', text: sanitizeForJson(promptParts.join('\n')) },
  ];

  const maxImages = options?.maxImages ?? 2;
  const imagesToSend = item.imageUris.slice(0, maxImages);
  for (const uri of imagesToSend) {
    const base64 = await readImageBase64(uri);
    if (base64) {
      inputBlocks.push({
        type: 'image',
        data: base64,
        mime_type: getMimeTypeFromUri(uri),
      });
    }
  }

  const res = await fetch(INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      store: false,
      input: inputBlocks,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SUMMARY_JSON_SCHEMA,
      },
    }),
  });

  const rawBody = await res.text();
  if (!res.ok) {
    let message = `Gemini API error (${res.status})`;
    try {
      const errJson = JSON.parse(rawBody);
      message = errJson?.error?.message || message;
    } catch {
      // keep default
    }
    throw new Error(message);
  }

  let parsedResponse: InteractionResponse;
  try {
    parsedResponse = JSON.parse(rawBody);
  } catch {
    throw new Error('Unexpected response format from Gemini API.');
  }

  const text = extractOutputText(parsedResponse);
  if (!text) {
    throw new Error('Gemini returned an empty summary. Try adding a caption or screenshot.');
  }

  const cleanedJson = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const parsed = JSON.parse(cleanedJson);

  const result: AiSummaryResult = {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : item.title,
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
    keyPoints: Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints
          .filter((x: unknown) => typeof x === 'string' && x.trim())
          .slice(0, 5)
      : [],
    commentInsights:
      typeof parsed.commentInsights === 'string' && parsed.commentInsights.trim()
        ? parsed.commentInsights.trim()
        : null,
    extractedLinks: Array.isArray(parsed.extractedLinks)
      ? parsed.extractedLinks
          .filter((x: unknown) => typeof x === 'string' && x.trim())
          .slice(0, 12)
      : [],
    tags: Array.isArray(parsed.tags)
      ? parsed.tags
          .filter((x: unknown) => typeof x === 'string' && x.trim())
          .map((t: string) => t.toLowerCase().trim().replace(/^#/, ''))
          .slice(0, 6)
      : [],
    category: normalizeCategoryLabel(parsed.category),
  };

  return { result, model };
}

export async function testGeminiConnection(
  model: GeminiModelId = 'gemini-3.5-flash-lite'
): Promise<string> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Please enter a Gemini API key first.');
  }

  const res = await fetch(INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      store: false,
      input: 'Reply with: OK',
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    let msg = `Connection failed (${res.status})`;
    try {
      msg = JSON.parse(errText)?.error?.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const data = (await res.json()) as InteractionResponse;
  const output = extractOutputText(data);
  return output || 'Connected!';
}
