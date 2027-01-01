import { GeminiModelId, SavedItem } from '../types';
import { safeSlice, sanitizeForJson } from '../utils/text';
import { getGeminiApiKey } from './settings';

const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';

const ASK_SCHEMA = {
  type: 'object',
  properties: {
    answer: {
      type: 'string',
      description: 'Helpful, concise answer grounded strictly in the user saved items. Mention exact tool/repo names.',
    },
    sourceIds: {
      type: 'array',
      items: { type: 'string' },
      description: 'Array of matching saved item IDs referenced in your answer (ordered by relevance).',
    },
  },
  required: ['answer', 'sourceIds'],
};

function extractOutputText(data: {
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  const steps = Array.isArray(data.steps) ? data.steps : [];
  const trailing: typeof steps = [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    if (steps[i]?.type === 'model_output') trailing.unshift(steps[i]);
    else if (trailing.length > 0) break;
  }
  const out: string[] = [];
  for (const s of trailing) {
    for (const b of s.content ?? []) {
      if (b?.type === 'text' && typeof b.text === 'string') out.push(b.text);
    }
  }
  return out.join('\n').trim();
}

function selectRelevantItems(question: string, items: SavedItem[], max = 28): SavedItem[] {
  if (items.length <= max) return items;
  const tokens = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const scored = items.map((item) => {
    const hay = [
      item.title,
      item.summary,
      item.category,
      item.tags.join(' '),
      item.extractedLinks.join(' '),
      item.caption,
      item.comments,
      item.commentInsights ?? '',
      item.notes,
      item.platform,
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) {
        score += item.title.toLowerCase().includes(tok) ? 3 : 1.5;
        if (item.tags.some((t) => t.toLowerCase().includes(tok))) score += 2;
      }
    }
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score || b.item.createdAt - a.item.createdAt);
  return scored.slice(0, max).map((s) => s.item);
}

/** Answers natural-language questions over the user's local KeepVault saves using Gemini. */
export async function askVaultWithGemini(
  question: string,
  allItems: SavedItem[],
  model: GeminiModelId = 'gemini-3.5-flash-lite'
): Promise<{ answer: string; sourceIds: string[] }> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Add your Gemini API key in Backup & AI first to chat with your vault.');
  }
  if (allItems.length === 0) {
    return {
      answer: 'Your vault is empty right now. Share a few posts first and then ask me anything about them!',
      sourceIds: [],
    };
  }

  const subset = selectRelevantItems(question, allItems, 28);
  const catalog = subset
    .map((item) => {
      const parts = [
        `ID: ${item.id}`,
        `Platform: ${item.platform} | Category: ${sanitizeForJson(item.category)}`,
        `Title: ${safeSlice(item.title, 120)}`,
        item.summary ? `Summary: ${safeSlice(item.summary, 420)}` : '',
        item.keyPoints.length
          ? `KeyPoints: ${safeSlice(item.keyPoints.slice(0, 3).join('; '), 320)}`
          : '',
        item.commentInsights ? `Comments: ${safeSlice(item.commentInsights, 260)}` : '',
        item.extractedLinks.length
          ? `Links: ${safeSlice(item.extractedLinks.slice(0, 5).join(', '), 260)}`
          : '',
        item.tags.length ? `Tags: ${sanitizeForJson(item.tags.join(', '))}` : '',
        item.caption && !item.summary
          ? `Caption: ${safeSlice(item.caption, 260)}`
          : '',
      ].filter(Boolean);
      return parts.join('\n');
    })
    .join('\n---\n');

  const prompt = sanitizeForJson(
    [
      "You are the assistant inside KeepVault, a user's personal saved-links vault.",
      "Answer the user's question using ONLY the saved items below.",
      'Be direct, mention the exact tool/site/repo names, and include all matching item IDs in sourceIds.',
      'If nothing matches well, politely say you could not find a matching save.',
      '',
      `User question: ${question}`,
      '',
      `Saved items (${subset.length} of ${allItems.length} total):`,
      catalog,
    ].join('\n')
  );

  const res = await fetch(INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      store: false,
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ASK_SCHEMA,
      },
    }),
  });

  const rawBody = await res.text();
  if (!res.ok) {
    let msg = `Gemini API error (${res.status})`;
    try {
      msg = JSON.parse(rawBody)?.error?.message || msg;
    } catch {
      // keep default
    }
    throw new Error(msg);
  }

  const parsedResp = JSON.parse(rawBody);
  const text = extractOutputText(parsedResp);
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  let parsed: { answer?: unknown; sourceIds?: unknown } = {};
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Fallback if model returned plain text instead of JSON
    return {
      answer: cleaned || 'I could not find a clear match for that question.',
      sourceIds: [],
    };
  }
  const validIds = new Set(subset.map((i) => i.id));

  return {
    answer:
      typeof parsed.answer === 'string' && parsed.answer.trim()
        ? parsed.answer.trim()
        : 'I could not find a clear match for that question.',
    sourceIds: Array.isArray(parsed.sourceIds)
      ? parsed.sourceIds.filter((id: unknown) => typeof id === 'string' && validIds.has(id))
      : [],
  };
}
