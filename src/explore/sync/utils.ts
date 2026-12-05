import { canonicalizeExploreUrl, isIsoDateString } from '../storage';
import type { FetchLike, NormalizedSyncRecord } from './types';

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
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

export function decodeHtmlEntities(raw: string): string {
  return raw.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    const mapped = NAMED_ENTITIES[entity.toLowerCase()];
    return mapped !== undefined ? mapped : full;
  });
}

export function stripHtmlAndNormalizeText(
  raw?: string | null,
  maxLength = 420,
): string {
  if (!raw || typeof raw !== 'string') return '';

  // Decode twice at most so RSS-escaped HTML like &lt;p&gt; is cleaned properly
  let cleaned = decodeHtmlEntities(raw);
  cleaned = cleaned
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(
      /<\/?(?:b|strong|i|em|u|s|small|sub|sup|span|a|code|cite|q|abbr|mark|jats:sc|jats:italic|jats:bold|jats:sub|jats:sup)\b[^>]*>/gi,
      '',
    )
    .replace(/<[^>]+>/g, ' ');
  cleaned = decodeHtmlEntities(cleaned)
    .replace(/The post [\s\S]*? first appeared on [\s\S]*$/gi, ' ')
    .replace(/\bRead on Aeon\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (maxLength > 0 && cleaned.length > maxLength) {
    return cleaned.slice(0, maxLength - 1).trimEnd() + '…';
  }
  return cleaned;
}

export function normalizePublishedDate(raw?: string | number | null): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;

  if (isIsoDateString(trimmed)) {
    return trimmed;
  }

  const isoPrefix = /^(\d{4}-\d{2}-\d{2})[T\s]/.exec(trimmed);
  if (isoPrefix && isIsoDateString(isoPrefix[1])) {
    return isoPrefix[1];
  }

  if (/^\d{4}$/.test(trimmed)) {
    return trimmed;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }
  const y = parsed.getUTCFullYear();
  const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const d = String(parsed.getUTCDate()).padStart(2, '0');
  const candidate = `${y}-${m}-${d}`;
  return isIsoDateString(candidate) ? candidate : undefined;
}

export interface RawFeedEntry {
  guid: string;
  title: string;
  link: string;
  description: string;
  author?: string;
  publishedAt?: string;
  categories: string[];
}

function unwrapCdata(raw: string): string {
  return raw.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/g, '$1').trim();
}

function extractFirstTagText(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const m = re.exec(block);
    if (m && m[1]) {
      return unwrapCdata(m[1]);
    }
  }
  return '';
}

function extractAllTagTexts(block: string, tagName: string): string[] {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) !== null) {
    const val = stripHtmlAndNormalizeText(unwrapCdata(m[1]), 80);
    if (val) out.push(val);
  }
  return out;
}

export function parseRssOrAtomXml(xmlText: string): RawFeedEntry[] {
  if (!xmlText || typeof xmlText !== 'string') return [];

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlText, 'text/xml');
      const hasParseError = doc.getElementsByTagName('parsererror').length > 0;
      if (!hasParseError) {
        const items = [...doc.getElementsByTagName('item')];
        if (items.length > 0) {
          return items.map((item) => {
            const getTag = (names: string[]): string => {
              for (const n of names) {
                const el = item.getElementsByTagName(n)[0];
                if (el?.textContent?.trim()) return el.textContent.trim();
              }
              return '';
            };
            const cats = [...item.getElementsByTagName('category')]
              .map((c) => stripHtmlAndNormalizeText(c.textContent || '', 80))
              .filter(Boolean);
            const link = getTag(['link']);
            const guid = getTag(['guid']) || link;
            return {
              guid,
              title: getTag(['title']),
              link,
              description: getTag(['description', 'content:encoded', 'summary']),
              author: getTag(['dc:creator', 'author']) || undefined,
              publishedAt: getTag(['pubDate', 'dc:date', 'published', 'updated']) || undefined,
              categories: cats,
            };
          });
        }

        const atomEntries = [...doc.getElementsByTagName('entry')];
        if (atomEntries.length > 0) {
          return atomEntries.map((entry) => {
            const getTag = (names: string[]): string => {
              for (const n of names) {
                const el = entry.getElementsByTagName(n)[0];
                if (el?.textContent?.trim()) return el.textContent.trim();
              }
              return '';
            };
            const linkEl =
              [...entry.getElementsByTagName('link')].find(
                (l) => !l.getAttribute('rel') || l.getAttribute('rel') === 'alternate',
              ) || entry.getElementsByTagName('link')[0];
            const link = linkEl?.getAttribute('href')?.trim() || linkEl?.textContent?.trim() || '';
            const cats = [...entry.getElementsByTagName('category')]
              .map((c) =>
                stripHtmlAndNormalizeText(
                  c.getAttribute('term') || c.textContent || '',
                  80,
                ),
              )
              .filter(Boolean);
            return {
              guid: getTag(['id']) || link,
              title: getTag(['title']),
              link,
              description: getTag(['summary', 'content']),
              author: getTag(['name', 'author']) || undefined,
              publishedAt: getTag(['published', 'updated']) || undefined,
              categories: cats,
            };
          });
        }
      }
    } catch {
      // Fall back to lightweight regex XML extraction below
    }
  }

  // Fallback parser (also used in Node test environments without DOMParser)
  const itemBlocks = [...xmlText.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];
  if (itemBlocks.length > 0) {
    return itemBlocks.map((m) => {
      const block = m[1];
      const link = extractFirstTagText(block, ['link']);
      const guid = extractFirstTagText(block, ['guid']) || link;
      return {
        guid,
        title: extractFirstTagText(block, ['title']),
        link,
        description: extractFirstTagText(block, ['description', 'content:encoded', 'summary']),
        author: extractFirstTagText(block, ['dc:creator', 'author']) || undefined,
        publishedAt: extractFirstTagText(block, ['pubDate', 'dc:date', 'published', 'updated']) || undefined,
        categories: extractAllTagTexts(block, 'category'),
      };
    });
  }

  const entryBlocks = [...xmlText.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)];
  return entryBlocks.map((m) => {
    const block = m[1];
    const hrefMatch = /<link\b[^>]*href=["']([^"']+)["'][^>]*>/i.exec(block);
    const link = hrefMatch?.[1]?.trim() || extractFirstTagText(block, ['link']);
    const guid = extractFirstTagText(block, ['id']) || link;
    return {
      guid,
      title: extractFirstTagText(block, ['title']),
      link,
      description: extractFirstTagText(block, ['summary', 'content']),
      author: extractFirstTagText(block, ['name', 'author']) || undefined,
      publishedAt: extractFirstTagText(block, ['published', 'updated']) || undefined,
      categories: extractAllTagTexts(block, 'category'),
    };
  });
}

export function dedupeNormalizedRecordsByExternalKey(
  records: ReadonlyArray<NormalizedSyncRecord>,
): NormalizedSyncRecord[] {
  const seenExternal = new Set<string>();
  const seenCanonicalUrl = new Set<string>();
  const out: NormalizedSyncRecord[] = [];

  for (const record of records) {
    const extKey = `${record.sourceId}:${record.externalId}`;
    const canon = record.canonicalUrl || canonicalizeExploreUrl(record.url);
    if (seenExternal.has(extKey)) continue;
    if (canon && seenCanonicalUrl.has(canon)) continue;
    seenExternal.add(extKey);
    if (canon) seenCanonicalUrl.add(canon);
    out.push(record);
  }

  return out;
}

export async function fetchWithTimeout(
  url: string,
  {
    timeoutMs = 8000,
    fetchImpl = fetch,
    headers,
  }: {
    timeoutMs?: number;
    fetchImpl?: FetchLike;
    headers?: Record<string, string>;
  } = {},
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
