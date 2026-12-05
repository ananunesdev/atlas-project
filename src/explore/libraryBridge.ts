import { norm, nowIso, uid } from '../storage';
import type { Note, SourceRef, SourceType } from '../types';
import { THEME_NAME_BY_ID, TYPE_LABEL_BY_KEY } from './data';
import { formatPublishedDate, safeExploreUrl } from './storage';
import type { ExploreContentType, ExploreItem, ExploreThemeId } from './types';

const THEME_CATEGORY_CANDIDATES: Record<ExploreThemeId, ReadonlyArray<string>> = {
  'historia-cultura': [
    'History & Society',
    'Art & Culture',
    'História e sociedade',
    'História e cultura',
    'História',
    'Cultura',
  ],
  'sociedade-politica': [
    'History & Society',
    'Sociedade e política',
    'Sociedade',
    'Política',
    'General Knowledge',
  ],
  'psicologia-comportamento': [
    'Psychology',
    'Psicologia',
    'Psicologia e comportamento',
  ],
  'arte-literatura': [
    'Art & Culture',
    'Arte e literatura',
    'Arte e cultura',
    'Arte',
    'Literatura',
  ],
  'ciencia-tecnologia': [
    'Technology',
    'Sciences',
    'Ciência e tecnologia',
    'Tecnologia',
    'Ciências',
  ],
  'filosofia-pensamento': [
    'Philosophy',
    'Filosofia',
    'Filosofia e pensamento',
  ],
  'atualidades-mundo': [
    'History & Society',
    'General Knowledge',
    'Atualidades',
    'Conhecimentos gerais',
  ],
};

const EXPLORE_TYPE_TO_SOURCE_TYPE: Record<ExploreContentType, SourceType> = {
  noticia: 'Website',
  artigo: 'Article',
  podcast: 'Podcast',
  video: 'Video',
  livro: 'Book',
};

export function resolveCompatibleCategory(
  themeIds: ReadonlyArray<ExploreThemeId>,
  availableCats: ReadonlyArray<string>,
): string {
  if (availableCats.length === 0) {
    return 'General Knowledge';
  }

  const normalizedCatMap = new Map<string, string>();
  for (const cat of availableCats) {
    normalizedCatMap.set(norm(cat), cat);
  }

  for (const themeId of themeIds) {
    const candidates = THEME_CATEGORY_CANDIDATES[themeId] || [];
    for (const candidate of candidates) {
      const match = normalizedCatMap.get(norm(candidate));
      if (match) return match;
    }
  }

  const fallback =
    normalizedCatMap.get(norm('General Knowledge')) ||
    normalizedCatMap.get(norm('Conhecimentos gerais'));
  return fallback || availableCats[0];
}

export function exploreItemToNote(
  item: ExploreItem,
  availableCats: ReadonlyArray<string>,
): Note {
  const timestamp = nowIso();
  const typeLabel = TYPE_LABEL_BY_KEY[item.type] || item.type;
  const themeNames = item.themeIds
    .map((id) => THEME_NAME_BY_ID[id])
    .filter(Boolean);

  const rawTags = [typeLabel, ...themeNames]
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const tags = [...new Set(rawTags)];

  const safeHref = item.status === 'demo' ? '' : safeExploreUrl(item.url);

  const contentParagraphs: string[] = [];
  if (item.description.trim()) {
    contentParagraphs.push(item.description.trim());
  }
  if (item.editorialNote.trim()) {
    contentParagraphs.push(`Nota editorial (Explore): ${item.editorialNote.trim()}`);
  }

  const metaParts: string[] = [`Tipo original: ${typeLabel}`];
  if (themeNames.length > 0) {
    metaParts.push(`Temas: ${themeNames.join(', ')}`);
  }
  if (item.source.trim()) {
    metaParts.push(`Fonte: ${item.source.trim()}`);
  }
  if (item.publishedAt?.trim()) {
    metaParts.push(`Publicação: ${formatPublishedDate(item.publishedAt)}`);
  }
  contentParagraphs.push(metaParts.join(' · '));

  if (safeHref) {
    contentParagraphs.push(`Link original: ${safeHref}`);
  } else if (item.status === 'demo') {
    contentParagraphs.push('Origem: Conteúdo demonstrativo do Explore (sem link externo).');
  }

  const refs: SourceRef[] =
    item.source.trim() || safeHref
      ? [
          {
            id: 'r-' + uid(),
            name: item.source.trim() || safeHref,
            url: safeHref,
            type: EXPLORE_TYPE_TO_SOURCE_TYPE[item.type] || 'Other',
          },
        ]
      : [];

  return {
    id: uid(),
    title: item.title.trim() || 'Untitled',
    desc: item.description.trim(),
    cat: resolveCompatibleCategory(item.themeIds, availableCats),
    tags,
    content: contentParagraphs.join('\n\n'),
    reflection: '',
    refs,
    related: [],
    created: timestamp,
    updated: timestamp,
    fav: false,
    exploreOriginId: item.id,
    exploreRefs: [],
  };
}
