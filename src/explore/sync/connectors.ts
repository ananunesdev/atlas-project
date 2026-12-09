import { canonicalizeExploreUrl, safeExploreUrl } from '../storage';
import { SOURCE_BY_ID, EXPLORE_SYNC_SOURCES } from './sources';
import type {
  ConnectorFetchResult,
  ExploreSourceDefinition,
  ExploreSourceId,
  NormalizedSyncRecord,
  SyncBatchResult,
  SyncConnectorOptions,
} from './types';
import {
  dedupeNormalizedRecordsByExternalKey,
  fetchWithTimeout,
  normalizePublishedDate,
  parseRssOrAtomXml,
  stripHtmlAndNormalizeText,
} from './utils';

interface NormalizationOutcome {
  records: NormalizedSyncRecord[];
  droppedCount: number;
}

function buildValidRecord(
  partial: Omit<NormalizedSyncRecord, 'id' | 'url' | 'canonicalUrl'> & {
    rawUrl: string;
  },
): NormalizedSyncRecord | null {
  const title = stripHtmlAndNormalizeText(partial.title, 220);
  const description = stripHtmlAndNormalizeText(partial.description, 420);
  const url = safeExploreUrl(partial.rawUrl);
  const canonicalUrl = canonicalizeExploreUrl(url);
  const externalId = partial.externalId.trim();

  if (!externalId || !title || !description || !url || !canonicalUrl) {
    return null;
  }

  return {
    id: `${partial.sourceId}:${externalId}`,
    sourceId: partial.sourceId,
    sourceName: partial.sourceName,
    sourceScope: partial.sourceScope,
    externalId,
    type: partial.type,
    title,
    description,
    author: partial.author
      ? stripHtmlAndNormalizeText(partial.author, 120) || undefined
      : undefined,
    publisher: partial.publisher
      ? stripHtmlAndNormalizeText(partial.publisher, 120) || undefined
      : undefined,
    editionInfo: partial.editionInfo
      ? stripHtmlAndNormalizeText(partial.editionInfo, 100) || undefined
      : undefined,
    detectedLanguages: partial.detectedLanguages?.length
      ? [...new Set(partial.detectedLanguages.map((l) => l.trim().toLowerCase()).filter(Boolean))]
      : undefined,
    hasSyntheticDescription: partial.hasSyntheticDescription || undefined,
    coverUrl: partial.coverUrl
      ? safeExploreUrl(partial.coverUrl) || undefined
      : undefined,
    url,
    canonicalUrl,
    publishedAt: partial.publishedAt,
    language: partial.language,
    rawTopics: [...new Set(partial.rawTopics.map((t) => t.trim()).filter(Boolean))],
    fetchedAt: partial.fetchedAt,
  };
}

function finalizeOutcome(
  candidates: Array<NormalizedSyncRecord | null>,
): NormalizationOutcome {
  const valid: NormalizedSyncRecord[] = [];
  let droppedCount = 0;
  for (const item of candidates) {
    if (item) valid.push(item);
    else droppedCount += 1;
  }
  const deduped = dedupeNormalizedRecordsByExternalKey(valid);
  droppedCount += valid.length - deduped.length;
  return { records: deduped, droppedCount };
}

function normalizeRssSource(
  source: ExploreSourceDefinition,
  xmlText: string,
  fetchedAt: string,
  filterFn?: (link: string) => boolean,
): NormalizationOutcome {
  const entries = parseRssOrAtomXml(xmlText);
  const candidates = entries.map((entry) => {
    if (filterFn && !filterFn(entry.link)) {
      return null;
    }
    return buildValidRecord({
      sourceId: source.id,
      sourceName: source.name,
      sourceScope: source.scope,
      externalId: entry.guid || entry.link,
      type: source.category,
      title: entry.title,
      description: entry.description,
      author: entry.author,
      rawUrl: entry.link,
      publishedAt: normalizePublishedDate(entry.publishedAt),
      language: source.language,
      rawTopics: entry.categories,
      fetchedAt,
    });
  });
  return finalizeOutcome(candidates);
}

export function normalizeDwBrasilRss(
  xmlText: string,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  return normalizeRssSource(SOURCE_BY_ID.get('dw-brasil')!, xmlText, fetchedAt);
}

export function normalizeAgenciaBrasilRss(
  xmlText: string,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  return normalizeRssSource(
    SOURCE_BY_ID.get('agencia-brasil')!,
    xmlText,
    fetchedAt,
  );
}

export function normalizeSpaceflightNewsJson(
  payload: unknown,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  const source = SOURCE_BY_ID.get('spaceflight-news')!;
  const results =
    payload &&
    typeof payload === 'object' &&
    Array.isArray((payload as Record<string, unknown>).results)
      ? ((payload as Record<string, unknown>).results as unknown[])
      : [];

  const candidates = results.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const newsSite =
      typeof o.news_site === 'string' && o.news_site.trim()
        ? o.news_site.trim()
        : source.name;
    const authors = Array.isArray(o.authors)
      ? o.authors
          .map((a) =>
            a && typeof a === 'object' && typeof (a as Record<string, unknown>).name === 'string'
              ? String((a as Record<string, unknown>).name)
              : '',
          )
          .filter(Boolean)
          .join(', ')
      : '';
    return buildValidRecord({
      sourceId: source.id,
      sourceName: newsSite,
      sourceScope: source.scope,
      externalId: o.id !== undefined ? String(o.id) : '',
      type: source.category,
      title: typeof o.title === 'string' ? o.title : '',
      description: typeof o.summary === 'string' ? o.summary : '',
      author: authors || undefined,
      rawUrl: typeof o.url === 'string' ? o.url : '',
      publishedAt: normalizePublishedDate(
        typeof o.published_at === 'string' ? o.published_at : undefined,
      ),
      language: source.language,
      rawTopics: ['spaceflight', 'science', newsSite],
      fetchedAt,
    });
  });

  return finalizeOutcome(candidates);
}

export function normalizeAeonRss(
  xmlText: string,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  return normalizeRssSource(
    SOURCE_BY_ID.get('aeon-essays')!,
    xmlText,
    fetchedAt,
    (link) => /\/essays\//i.test(link),
  );
}

export function normalizeQuantaRss(
  xmlText: string,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  return normalizeRssSource(
    SOURCE_BY_ID.get('quanta-magazine')!,
    xmlText,
    fetchedAt,
  );
}

export function normalizeDevToJson(
  payload: unknown,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  const source = SOURCE_BY_ID.get('dev-to')!;
  const list = Array.isArray(payload) ? payload : [];

  const candidates = list.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const user =
      o.user && typeof o.user === 'object'
        ? (o.user as Record<string, unknown>)
        : null;
    const tags = Array.isArray(o.tag_list)
      ? o.tag_list.filter((t): t is string => typeof t === 'string')
      : typeof o.tags === 'string'
        ? o.tags.split(',').map((t) => t.trim())
        : [];

    return buildValidRecord({
      sourceId: source.id,
      sourceName: source.name,
      sourceScope: source.scope,
      externalId: o.id !== undefined ? String(o.id) : '',
      type: source.category,
      title: typeof o.title === 'string' ? o.title : '',
      description: typeof o.description === 'string' ? o.description : '',
      author: typeof user?.name === 'string' ? user.name : undefined,
      rawUrl: typeof o.url === 'string' ? o.url : '',
      publishedAt: normalizePublishedDate(
        typeof o.published_at === 'string' ? o.published_at : undefined,
      ),
      language: source.language,
      rawTopics: tags,
      fetchedAt,
    });
  });

  return finalizeOutcome(candidates);
}

export function normalizeCrossrefJson(
  payload: unknown,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  const source = SOURCE_BY_ID.get('crossref')!;
  const msg =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>).message
      : null;
  const items =
    msg && typeof msg === 'object' && Array.isArray((msg as Record<string, unknown>).items)
      ? ((msg as Record<string, unknown>).items as unknown[])
      : [];

  const candidates = items.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const doi = typeof o.DOI === 'string' ? o.DOI.trim() : '';
    const titleArr = Array.isArray(o.title) ? o.title : [];
    const title = typeof titleArr[0] === 'string' ? titleArr[0] : '';
    const abstract = typeof o.abstract === 'string' ? o.abstract : '';
    const journalArr = Array.isArray(o['container-title'])
      ? o['container-title']
      : [];
    const journal =
      typeof journalArr[0] === 'string' && journalArr[0].trim()
        ? journalArr[0].trim()
        : source.name;

    const authors = Array.isArray(o.author)
      ? o.author
          .slice(0, 3)
          .map((a) => {
            if (!a || typeof a !== 'object') return '';
            const ao = a as Record<string, unknown>;
            return [ao.given, ao.family]
              .filter((p): p is string => typeof p === 'string' && Boolean(p.trim()))
              .join(' ');
          })
          .filter(Boolean)
          .join(', ')
      : '';

    const pubObj =
      o.published && typeof o.published === 'object'
        ? (o.published as Record<string, unknown>)
        : o.created && typeof o.created === 'object'
          ? (o.created as Record<string, unknown>)
          : null;
    const dateParts =
      pubObj && Array.isArray(pubObj['date-parts'])
        ? (pubObj['date-parts'][0] as unknown[])
        : null;
    let publishedAt: string | undefined;
    if (Array.isArray(dateParts) && typeof dateParts[0] === 'number') {
      const y = String(dateParts[0]);
      const m =
        typeof dateParts[1] === 'number'
          ? String(dateParts[1]).padStart(2, '0')
          : null;
      const d =
        typeof dateParts[2] === 'number'
          ? String(dateParts[2]).padStart(2, '0')
          : null;
      publishedAt =
        m && d
          ? normalizePublishedDate(`${y}-${m}-${d}`)
          : normalizePublishedDate(y);
    }

    const url =
      typeof o.URL === 'string' && o.URL.trim()
        ? o.URL
        : doi
          ? `https://doi.org/${doi}`
          : '';

    return buildValidRecord({
      sourceId: source.id,
      sourceName: journal,
      sourceScope: source.scope,
      externalId: doi,
      type: source.category,
      title,
      description: abstract,
      author: authors || undefined,
      publisher: journal !== source.name ? journal : undefined,
      rawUrl: url,
      publishedAt,
      language: source.language,
      rawTopics: [journal, 'academic'],
      fetchedAt,
    });
  });

  return finalizeOutcome(candidates);
}

export function normalizeWikipediaJson(
  payload: unknown,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  const source = SOURCE_BY_ID.get('wikipedia-pt')!;
  const query =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>).query
      : null;
  const pagesObj =
    query && typeof query === 'object'
      ? (query as Record<string, unknown>).pages
      : null;
  const pages =
    pagesObj && typeof pagesObj === 'object' && !Array.isArray(pagesObj)
      ? Object.values(pagesObj as Record<string, unknown>)
      : [];

  const candidates = pages.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    return buildValidRecord({
      sourceId: source.id,
      sourceName: source.name,
      sourceScope: source.scope,
      externalId: o.pageid !== undefined ? String(o.pageid) : '',
      type: source.category,
      title: typeof o.title === 'string' ? o.title : '',
      description: typeof o.extract === 'string' ? o.extract : '',
      rawUrl: typeof o.fullurl === 'string' ? o.fullurl : '',
      publishedAt: normalizePublishedDate(
        typeof o.touched === 'string' ? o.touched : undefined,
      ),
      language: source.language,
      rawTopics: ['enciclopédia', 'referência'],
      fetchedAt,
    });
  });

  return finalizeOutcome(candidates);
}

export function normalizeApplePodcastsJson(
  payload: unknown,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  const source = SOURCE_BY_ID.get('apple-podcasts')!;
  const results =
    payload &&
    typeof payload === 'object' &&
    Array.isArray((payload as Record<string, unknown>).results)
      ? ((payload as Record<string, unknown>).results as unknown[])
      : [];

  const candidates = results.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const trackName = typeof o.trackName === 'string' ? o.trackName : '';
    const collectionName =
      typeof o.collectionName === 'string' ? o.collectionName.trim() : '';
    const rawDesc =
      typeof o.description === 'string' && o.description.trim()
        ? o.description
        : typeof o.shortDescription === 'string'
          ? o.shortDescription
          : '';
    const genres = Array.isArray(o.genres)
      ? o.genres
          .map((g) => {
            if (typeof g === 'string') return g;
            if (g && typeof g === 'object' && typeof (g as Record<string, unknown>).name === 'string') {
              return String((g as Record<string, unknown>).name);
            }
            return '';
          })
          .filter(Boolean)
      : [];

    const url =
      typeof o.trackViewUrl === 'string' && o.trackViewUrl.trim()
        ? o.trackViewUrl
        : typeof o.collectionViewUrl === 'string'
          ? o.collectionViewUrl
          : '';

    return buildValidRecord({
      sourceId: source.id,
      sourceName: collectionName || source.name,
      sourceScope: source.scope,
      externalId:
        o.trackId !== undefined
          ? String(o.trackId)
          : typeof o.episodeGuid === 'string'
            ? o.episodeGuid
            : '',
      type: source.category,
      title: trackName,
      description: rawDesc,
      author: collectionName || undefined,
      publisher: collectionName || undefined,
      rawUrl: url,
      publishedAt: normalizePublishedDate(
        typeof o.releaseDate === 'string' ? o.releaseDate : undefined,
      ),
      language: source.language,
      rawTopics: genres,
      fetchedAt,
    });
  });

  return finalizeOutcome(candidates);
}

export function normalizeInternetArchiveJson(
  payload: unknown,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  const source = SOURCE_BY_ID.get('internet-archive')!;
  const response =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>).response
      : null;
  const docs =
    response && typeof response === 'object' && Array.isArray((response as Record<string, unknown>).docs)
      ? ((response as Record<string, unknown>).docs as unknown[])
      : [];

  const candidates = docs.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const identifier =
      typeof o.identifier === 'string' ? o.identifier.trim() : '';
    const rawDesc = Array.isArray(o.description)
      ? o.description.filter((d): d is string => typeof d === 'string').join(' ')
      : typeof o.description === 'string'
        ? o.description
        : '';
    const creator = Array.isArray(o.creator)
      ? o.creator.filter((c): c is string => typeof c === 'string').join(', ')
      : typeof o.creator === 'string'
        ? o.creator
        : '';
    const subjects = Array.isArray(o.subject)
      ? o.subject.filter((s): s is string => typeof s === 'string')
      : typeof o.subject === 'string'
        ? o.subject.split(';').map((s) => s.trim())
        : [];
    const rawDate =
      typeof o.date === 'string'
        ? o.date
        : typeof o.year === 'string' || typeof o.year === 'number'
          ? String(o.year)
          : typeof o.publicdate === 'string'
            ? o.publicdate
            : undefined;

    return buildValidRecord({
      sourceId: source.id,
      sourceName: creator ? `${creator} · ${source.name}` : source.name,
      sourceScope: source.scope,
      externalId: identifier,
      type: source.category,
      title: typeof o.title === 'string' ? o.title : '',
      description: rawDesc,
      author: creator || undefined,
      rawUrl: identifier ? `https://archive.org/details/${encodeURIComponent(identifier)}` : '',
      publishedAt: normalizePublishedDate(rawDate),
      language: source.language,
      rawTopics: subjects,
      fetchedAt,
    });
  });

  return finalizeOutcome(candidates);
}

export function normalizeWikimediaCommonsJson(
  payload: unknown,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  const source = SOURCE_BY_ID.get('wikimedia-commons')!;
  const query =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>).query
      : null;
  const pagesObj =
    query && typeof query === 'object'
      ? (query as Record<string, unknown>).pages
      : null;
  const pages =
    pagesObj && typeof pagesObj === 'object' && !Array.isArray(pagesObj)
      ? Object.values(pagesObj as Record<string, unknown>)
      : [];

  const candidates = pages.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const imageInfo = Array.isArray(o.imageinfo)
      ? (o.imageinfo[0] as Record<string, unknown> | undefined)
      : undefined;
    const mime = typeof imageInfo?.mime === 'string' ? imageInfo.mime : '';
    if (!mime.startsWith('video/')) {
      return null;
    }

    const ext =
      imageInfo?.extmetadata && typeof imageInfo.extmetadata === 'object'
        ? (imageInfo.extmetadata as Record<string, Record<string, unknown>>)
        : {};
    const rawDesc =
      typeof ext.ImageDescription?.value === 'string'
        ? ext.ImageDescription.value
        : '';
    const rawTitle = typeof o.title === 'string' ? o.title : '';
    const cleanTitle = rawTitle
      .replace(/^File:/i, '')
      .replace(/\.(webm|ogv|mp4|mkv|mov)$/i, '')
      .replace(/_/g, ' ')
      .trim();
    const categoriesRaw =
      typeof ext.Categories?.value === 'string' ? ext.Categories.value : '';
    const categories = categoriesRaw
      .split('|')
      .map((c) => c.trim())
      .filter(Boolean)
      .slice(0, 5);
    const author =
      typeof ext.Artist?.value === 'string'
        ? stripHtmlAndNormalizeText(ext.Artist.value, 100)
        : undefined;
    const dateRaw =
      typeof ext.DateTimeOriginal?.value === 'string'
        ? ext.DateTimeOriginal.value
        : typeof o.touched === 'string'
          ? o.touched
          : undefined;

    return buildValidRecord({
      sourceId: source.id,
      sourceName: source.name,
      sourceScope: source.scope,
      externalId: o.pageid !== undefined ? String(o.pageid) : '',
      type: source.category,
      title: cleanTitle,
      description: rawDesc,
      author,
      rawUrl: typeof o.fullurl === 'string' ? o.fullurl : '',
      publishedAt: normalizePublishedDate(dateRaw),
      language: source.language,
      rawTopics: categories,
      fetchedAt,
    });
  });

  return finalizeOutcome(candidates);
}

export function normalizeOpenLibraryJson(
  payload: unknown,
  fetchedAt = new Date().toISOString(),
): NormalizationOutcome {
  const source = SOURCE_BY_ID.get('open-library')!;
  const docs =
    payload &&
    typeof payload === 'object' &&
    Array.isArray((payload as Record<string, unknown>).docs)
      ? ((payload as Record<string, unknown>).docs as unknown[])
      : [];

  const candidates = docs.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const o = raw as Record<string, unknown>;
    const key = typeof o.key === 'string' ? o.key.trim() : '';
    const title = typeof o.title === 'string' ? o.title : '';
    const authors = Array.isArray(o.author_name)
      ? o.author_name.filter((a): a is string => typeof a === 'string').slice(0, 3)
      : [];
    const subjects = Array.isArray(o.subject)
      ? o.subject.filter((s): s is string => typeof s === 'string').slice(0, 6)
      : [];
    const firstSentence = Array.isArray(o.first_sentence)
      ? typeof o.first_sentence[0] === 'string'
        ? o.first_sentence[0]
        : ''
      : typeof o.first_sentence === 'string'
        ? o.first_sentence
        : '';
    const year =
      typeof o.first_publish_year === 'number'
        ? String(o.first_publish_year)
        : undefined;
    const languages = Array.isArray(o.language)
      ? o.language.filter((l): l is string => typeof l === 'string')
      : [];
    const publishers = Array.isArray(o.publisher)
      ? o.publisher.filter((p): p is string => typeof p === 'string').slice(0, 2)
      : typeof o.publisher === 'string' && o.publisher.trim()
        ? [o.publisher.trim()]
        : [];
    const editionCount =
      typeof o.edition_count === 'number' && Number.isFinite(o.edition_count)
        ? o.edition_count
        : undefined;

    let description = stripHtmlAndNormalizeText(firstSentence, 380);
    let hasSyntheticDescription = false;
    if (!description && (authors.length > 0 || subjects.length > 0)) {
      hasSyntheticDescription = true;
      const parts: string[] = [];
      if (authors.length > 0) parts.push(`Autoria: ${authors.join(', ')}`);
      if (year) parts.push(`Primeira publicação: ${year}`);
      if (publishers.length > 0) parts.push(`Editora: ${publishers[0]}`);
      if (subjects.length > 0) parts.push(`Assuntos: ${subjects.slice(0, 4).join(', ')}`);
      description = parts.join(' · ');
    }

    const editionBits: string[] = [];
    if (year) editionBits.push(`1ª pub. ${year}`);
    if (editionCount && editionCount > 1) {
      editionBits.push(`${editionCount} edições`);
    }
    if (publishers.length > 0) editionBits.push(publishers[0]);
    const editionInfo = editionBits.length > 0 ? editionBits.join(' · ') : undefined;

    const normalizedLangs = languages.map((l) => l.trim().toLowerCase());
    const hasPortuguese = normalizedLangs.some(
      (l) => l === 'por' || l === 'pt' || l === 'pt-br' || l === 'portuguese',
    );
    const hasEnglish = normalizedLangs.some((l) => l === 'eng' || l === 'en');
    const resolvedLanguage: NormalizedSyncRecord['language'] = hasPortuguese
      ? 'pt'
      : hasEnglish
        ? 'en'
        : source.language;

    const coverId =
      typeof o.cover_i === 'number' &&
      Number.isFinite(o.cover_i) &&
      o.cover_i > 0
        ? Math.trunc(o.cover_i)
        : undefined;
    const coverUrl = coverId
      ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`
      : undefined;

    const workId = key.replace(/^\/works\//, '');
    const url = key.startsWith('/works/')
      ? `https://openlibrary.org${key}`
      : '';

    return buildValidRecord({
      sourceId: source.id,
      sourceName: authors.length > 0 ? `${authors.join(', ')} · ${source.name}` : source.name,
      sourceScope: source.scope,
      externalId: workId,
      type: source.category,
      title,
      description,
      author: authors.join(', ') || undefined,
      publisher: publishers[0] || undefined,
      editionInfo,
      detectedLanguages: normalizedLangs,
      hasSyntheticDescription,
      coverUrl,
      rawUrl: url,
      publishedAt: normalizePublishedDate(year),
      language: resolvedLanguage,
      rawTopics: subjects,
      fetchedAt,
    });
  });

  return finalizeOutcome(candidates);
}

const NORMALIZERS: Record<
  ExploreSourceId,
  (raw: unknown, fetchedAt: string) => NormalizationOutcome
> = {
  'dw-brasil': (raw, fetchedAt) =>
    normalizeDwBrasilRss(typeof raw === 'string' ? raw : '', fetchedAt),
  'agencia-brasil': (raw, fetchedAt) =>
    normalizeAgenciaBrasilRss(typeof raw === 'string' ? raw : '', fetchedAt),
  'spaceflight-news': normalizeSpaceflightNewsJson,
  'aeon-essays': (raw, fetchedAt) =>
    normalizeAeonRss(typeof raw === 'string' ? raw : '', fetchedAt),
  'quanta-magazine': (raw, fetchedAt) =>
    normalizeQuantaRss(typeof raw === 'string' ? raw : '', fetchedAt),
  'dev-to': normalizeDevToJson,
  crossref: normalizeCrossrefJson,
  'wikipedia-pt': normalizeWikipediaJson,
  'apple-podcasts': normalizeApplePodcastsJson,
  'internet-archive': normalizeInternetArchiveJson,
  'wikimedia-commons': normalizeWikimediaCommonsJson,
  'open-library': normalizeOpenLibraryJson,
};

export async function runSyncConnector(
  source: ExploreSourceDefinition,
  options: SyncConnectorOptions = {},
): Promise<ConnectorFetchResult> {
  const startedMs = Date.now();
  const fetchedAt = new Date().toISOString();
  const requestUrl = source.buildRequestUrl(options.query);

  try {
    const response = await fetchWithTimeout(requestUrl, {
      timeoutMs: options.timeoutMs ?? 8000,
      fetchImpl: options.fetchImpl,
      headers: {
        Accept:
          source.format === 'json'
            ? 'application/json'
            : 'application/rss+xml, application/xml, text/xml',
      },
    });

    if (!response.ok) {
      return {
        sourceId: source.id,
        sourceName: source.name,
        category: source.category,
        scope: source.scope,
        ok: false,
        status: response.status,
        error: `HTTP ${response.status} ao consultar ${source.name}.`,
        durationMs: Date.now() - startedMs,
        records: [],
        droppedCount: 0,
      };
    }

    const payload: unknown =
      source.format === 'json' ? await response.json() : await response.text();

    const normalizer = NORMALIZERS[source.id];
    const outcome = normalizer(payload, fetchedAt);

    return {
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      scope: source.scope,
      ok: true,
      status: response.status,
      durationMs: Date.now() - startedMs,
      records: outcome.records,
      droppedCount: outcome.droppedCount,
    };
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || /abort/i.test(err.message));
    return {
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      scope: source.scope,
      ok: false,
      timedOut: isAbort,
      error: isAbort
        ? `Tempo esgotado ao consultar ${source.name}.`
        : err instanceof Error
          ? err.message
          : `Erro desconhecido ao consultar ${source.name}.`,
      durationMs: Date.now() - startedMs,
      records: [],
      droppedCount: 0,
    };
  }
}

export async function runAllSyncConnectors(
  options: SyncConnectorOptions = {},
): Promise<SyncBatchResult> {
  const startedAt = new Date().toISOString();
  const selectedSources = EXPLORE_SYNC_SOURCES.filter((source) => {
    if (options.sourceIds && !options.sourceIds.includes(source.id)) {
      return false;
    }
    if (options.categories && !options.categories.includes(source.category)) {
      return false;
    }
    return true;
  });

  const settled = await Promise.allSettled(
    selectedSources.map((source) => runSyncConnector(source, options)),
  );

  const sources: ConnectorFetchResult[] = settled.map((res, idx) => {
    if (res.status === 'fulfilled') return res.value;
    const src = selectedSources[idx];
    return {
      sourceId: src.id,
      sourceName: src.name,
      category: src.category,
      scope: src.scope,
      ok: false,
      error:
        res.reason instanceof Error
          ? res.reason.message
          : 'Falha inesperada no conector.',
      durationMs: 0,
      records: [],
      droppedCount: 0,
    };
  });

  const rawCombined = sources.flatMap((s) => s.records);
  const records = dedupeNormalizedRecordsByExternalKey(rawCombined);

  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    totalRecords: records.length,
    sources,
    records,
  };
}
