export interface ParsedMetaTags {
  title: string;
  description: string;
  image: string | null;
  author: string | null;
  siteName: string | null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
};

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full);
}

export function cleanText(input: string | null | undefined): string {
  if (!input) return '';
  return decodeHtmlEntities(input)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function getAttr(tag: string, name: string): string | null {
  const regex = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const match = tag.match(regex);
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? null;
}

/** Extracts Open Graph / Twitter / standard meta tags from raw HTML. */
export function parseMetaTags(html: string, baseUrl: string): ParsedMetaTags {
  const map = new Map<string, string>();
  const metaMatches = html.match(/<meta\s[^>]*>/gi) ?? [];

  for (const tag of metaMatches) {
    const key = (getAttr(tag, 'property') ?? getAttr(tag, 'name') ?? '').toLowerCase().trim();
    const content = getAttr(tag, 'content');
    if (key && content && !map.has(key)) {
      map.set(key, decodeHtmlEntities(content).trim());
    }
  }

  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';

  const title = cleanText(
    map.get('og:title') || map.get('twitter:title') || titleTag || ''
  );
  const description = cleanText(
    map.get('og:description') ||
      map.get('twitter:description') ||
      map.get('description') ||
      ''
  );
  const rawImage =
    map.get('og:image:secure_url') ||
    map.get('og:image') ||
    map.get('twitter:image:src') ||
    map.get('twitter:image') ||
    null;

  let image: string | null = null;
  if (rawImage) {
    try {
      image = new URL(decodeHtmlEntities(rawImage), baseUrl).toString();
    } catch {
      image = null;
    }
  }

  const author =
    cleanText(
      map.get('author') ||
        map.get('article:author') ||
        map.get('twitter:creator') ||
        ''
    ) || null;
  const siteName = cleanText(map.get('og:site_name') || '') || null;

  return { title, description, image, author, siteName };
}

/** Detects if returned HTML is a Meta/Instagram/Facebook login wall or bot gate. */
export function looksLikeLoginWall(html: string, title: string, description: string): boolean {
  const sample = `${title} ${description}`.toLowerCase();
  const patterns = [
    'log in to instagram',
    'login • instagram',
    'log into facebook',
    'log in or sign up to view',
    'you must log in to continue',
    'threads • log in',
    'access denied',
    'just a moment...',
    'attention required! | cloudflare',
  ];
  if (patterns.some((p) => sample.includes(p))) return true;
  if (!description && html.length < 12000 && /login/i.test(title)) return true;
  return false;
}
