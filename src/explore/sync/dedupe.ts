import { canonicalizeExploreUrl } from '../storage';
import { norm } from '../../storage';
import type {
  CuratedRejectionEntry,
  CuratedSyncCandidate,
} from './types';

const DEDUPE_STOPWORDS = new Set([
  'a',
  'o',
  'os',
  'as',
  'um',
  'uma',
  'uns',
  'umas',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'em',
  'no',
  'na',
  'nos',
  'nas',
  'e',
  'ou',
  'para',
  'por',
  'com',
  'sem',
  'sob',
  'sobre',
  'entre',
  'the',
  'an',
  'and',
  'or',
  'of',
  'in',
  'on',
  'at',
  'to',
  'for',
  'with',
  'from',
  'by',
  'about',
]);

export function normalizeTitleForDedupe(rawTitle: string): string {
  const withoutTrailingOutlet = rawTitle
    .replace(/\s+(?:[-–—|•·])\s+(?:DW Brasil|Agência Brasil|Aeon|Quanta Magazine|DEV Community|Wikipédia)$/i, '')
    .trim();

  return norm(withoutTrailingOutlet)
    .replace(/&/g, ' e ')
    .replace(/['’`"“”]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function significantTitleTokens(normalizedTitleKey: string): string[] {
  return normalizedTitleKey
    .split(' ')
    .filter((t) => (t.length >= 2 || /^\d+$/.test(t)) && !DEDUPE_STOPWORDS.has(t));
}

export function areTitlesNearDuplicate(
  keyA: string,
  keyB: string,
): boolean {
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;

  const tokensA = significantTitleTokens(keyA);
  const tokensB = significantTitleTokens(keyB);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  const numsA = tokensA.filter((t) => /^\d+$/.test(t));
  const numsB = tokensB.filter((t) => /^\d+$/.test(t));
  if (
    (numsA.length > 0 || numsB.length > 0) &&
    numsA.join(',') !== numsB.join(',')
  ) {
    return false;
  }

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);

  // If the meaningful tokens are identical once punctuation/articles/stopwords are removed
  if (
    setA.size === setB.size &&
    setA.size >= 2 &&
    [...setA].every((t) => setB.has(t))
  ) {
    return true;
  }

  // Require enough tokens to avoid false collisions on short 2-word titles
  if (setA.size < 4 || setB.size < 4) {
    return false;
  }

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;

  return jaccard >= 0.85;
}

export function compareCandidatesDeterministic(
  a: CuratedSyncCandidate,
  b: CuratedSyncCandidate,
): number {
  if (b.scoreBreakdown.total !== a.scoreBreakdown.total) {
    return b.scoreBreakdown.total - a.scoreBreakdown.total;
  }
  if (
    b.scoreBreakdown.sourceReliability !== a.scoreBreakdown.sourceReliability
  ) {
    return (
      b.scoreBreakdown.sourceReliability - a.scoreBreakdown.sourceReliability
    );
  }
  const pubA = a.record.publishedAt || '';
  const pubB = b.record.publishedAt || '';
  if (pubB !== pubA) {
    return pubB.localeCompare(pubA);
  }
  return a.record.id.localeCompare(b.record.id);
}

export interface DedupeOutcome {
  unique: CuratedSyncCandidate[];
  rejected: CuratedRejectionEntry[];
}

export function dedupeCuratedCandidates(
  candidates: ReadonlyArray<CuratedSyncCandidate>,
): DedupeOutcome {
  const sorted = [...candidates].sort(compareCandidatesDeterministic);
  const seenExternalIds = new Set<string>();
  const seenCanonicalUrls = new Set<string>();
  const keptTitles: Array<{ key: string; keptTitle: string; keptSource: string }> =
    [];

  const unique: CuratedSyncCandidate[] = [];
  const rejected: CuratedRejectionEntry[] = [];

  for (const candidate of sorted) {
    const extKey = `${candidate.record.sourceId}:${candidate.record.externalId}`;
    if (seenExternalIds.has(extKey)) {
      rejected.push({
        recordId: candidate.record.id,
        sourceId: candidate.record.sourceId,
        type: candidate.record.type,
        title: candidate.record.title,
        reason: 'duplicate_external_id',
        detail: `Identificador externo duplicado (${extKey}).`,
      });
      continue;
    }

    const canonicalUrl =
      candidate.record.canonicalUrl ||
      canonicalizeExploreUrl(candidate.record.url);
    if (canonicalUrl && seenCanonicalUrls.has(canonicalUrl)) {
      rejected.push({
        recordId: candidate.record.id,
        sourceId: candidate.record.sourceId,
        type: candidate.record.type,
        title: candidate.record.title,
        reason: 'duplicate_canonical_url',
        detail: `URL canônica duplicada (${canonicalUrl}).`,
      });
      continue;
    }

    const titleMatch = keptTitles.find((kept) =>
      areTitlesNearDuplicate(candidate.normalizedTitleKey, kept.key),
    );
    if (titleMatch) {
      rejected.push({
        recordId: candidate.record.id,
        sourceId: candidate.record.sourceId,
        type: candidate.record.type,
        title: candidate.record.title,
        reason: 'duplicate_title',
        detail: `Título equivalente ao item mantido "${titleMatch.keptTitle}" (${titleMatch.keptSource}).`,
      });
      continue;
    }

    seenExternalIds.add(extKey);
    if (canonicalUrl) seenCanonicalUrls.add(canonicalUrl);
    keptTitles.push({
      key: candidate.normalizedTitleKey,
      keptTitle: candidate.record.title,
      keptSource: candidate.record.sourceName,
    });
    unique.push(candidate);
  }

  return { unique, rejected };
}
