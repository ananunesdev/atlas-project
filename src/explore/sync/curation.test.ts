import type { Note } from '../../types';
import {
  buildAllKnownExploreItems,
  canonicalizeExploreUrl,
  loadExploreStore,
  loadExploreSyncCache,
  mergeDisplayExploreItems,
  saveExploreStore,
} from '../storage';
import type { ExploreStore, ExploreSyncedCache, ExploreThemeId } from '../types';
import {
  buildStableSyncedItemId,
  buildTransparentEditorialNote,
  classifyRecordThemes,
  commitCuratedSyncToCache,
  curateSyncRecords,
  evaluateRecencyScore,
  mergeCuratedCatalogWithCache,
  normalizeAeonRss,
  normalizeDwBrasilRss,
  normalizeOpenLibraryJson,
  normalizeSpaceflightNewsJson,
  normalizeTitleForDedupe,
  scoreCuratedCandidate,
} from './index';
import type { NormalizedSyncRecord } from './types';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed (${message}): expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function makeRecord(
  overrides: Partial<NormalizedSyncRecord> & {
    externalId: string;
    title: string;
    description: string;
  },
): NormalizedSyncRecord {
  const sourceId = overrides.sourceId ?? 'aeon-essays';
  const rawUrl =
    overrides.url ??
    `https://example.org/${sourceId}/${encodeURIComponent(overrides.externalId)}`;
  return {
    id: `${sourceId}:${overrides.externalId}`,
    sourceId,
    sourceName: overrides.sourceName ?? 'Aeon',
    sourceScope: overrides.sourceScope ?? 'essays',
    externalId: overrides.externalId,
    type: overrides.type ?? 'artigo',
    title: overrides.title,
    description: overrides.description,
    author: overrides.author,
    url: rawUrl,
    canonicalUrl: overrides.canonicalUrl ?? canonicalizeExploreUrl(rawUrl),
    publishedAt: overrides.publishedAt ?? '2026-11-28',
    language: overrides.language ?? 'pt',
    rawTopics: overrides.rawTopics ?? [],
    fetchedAt: '2026-12-05T10:00:00.000Z',
  };
}

const REFERENCE_DATE = new Date('2026-12-05T12:00:00.000Z');
const tests: Array<{ name: string; fn: () => void }> = [];
function test(name: string, fn: () => void): void {
  tests.push({ name, fn });
}

test('1. Classificação nas sete categorias temáticas do Atlas + multitema', () => {
  const cases: Array<{ theme: ExploreThemeId; record: NormalizedSyncRecord }> = [
    {
      theme: 'historia-cultura',
      record: makeRecord({
        externalId: 't1',
        sourceId: 'internet-archive',
        sourceName: 'Acervo Histórico',
        sourceScope: 'documentaries',
        type: 'video',
        title: 'Memória coletiva e patrimônio cultural das cidades coloniais',
        description:
          'Documentário sobre arquivos históricos, museus regionais e tradições urbanas no século XIX.',
        rawTopics: ['história', 'patrimônio'],
      }),
    },
    {
      theme: 'sociedade-politica',
      record: makeRecord({
        externalId: 't2',
        sourceId: 'agencia-brasil',
        sourceName: 'Agência Brasil',
        sourceScope: 'broad_news',
        type: 'noticia',
        title: 'Debate sobre políticas públicas de educação e cidadania no parlamento',
        description:
          'Comissão analisa legislação voltada à democracia participativa, saúde pública e redução da desigualdade social.',
        rawTopics: ['política', 'educação'],
      }),
    },
    {
      theme: 'psicologia-comportamento',
      record: makeRecord({
        externalId: 't3',
        sourceId: 'apple-podcasts',
        sourceName: 'Rádio Cognitiva',
        sourceScope: 'podcasts',
        type: 'podcast',
        title: 'Psicologia da atenção, hábitos cotidianos e saúde mental',
        description:
          'Conversa sobre cognição humana, neurociência do sono, regulação emocional e formação de hábitos duradouros.',
        rawTopics: ['psicologia', 'comportamento'],
      }),
    },
    {
      theme: 'arte-literatura',
      record: makeRecord({
        externalId: 't4',
        sourceId: 'open-library',
        sourceName: 'Machado de Assis · Open Library',
        sourceScope: 'books',
        type: 'livro',
        title: 'Ensaios de crítica literária, poesia e estética do romance',
        description:
          'Coletânea sobre narrativa literária, arquitetura poética, pintura moderna e história do teatro.',
        author: 'Machado de Assis',
        rawTopics: ['literatura', 'poesia'],
      }),
    },
    {
      theme: 'ciencia-tecnologia',
      record: makeRecord({
        externalId: 't5',
        sourceId: 'quanta-magazine',
        sourceName: 'Quanta Magazine',
        sourceScope: 'essays',
        type: 'artigo',
        title: 'Quantum algorithms and physics of computation',
        description:
          'New scientific research explores how quantum computing and machine learning accelerate molecular biology.',
        rawTopics: ['physics', 'computing'],
      }),
    },
    {
      theme: 'filosofia-pensamento',
      record: makeRecord({
        externalId: 't6',
        sourceId: 'aeon-essays',
        sourceName: 'Aeon',
        sourceScope: 'essays',
        type: 'artigo',
        title: 'Stoic ethics, epistemology and the pursuit of practical wisdom',
        description:
          'An essay examining philosophy, moral reasoning, virtue ethics and skepticism from Aristotle to Kant.',
        rawTopics: ['philosophy', 'ethics'],
      }),
    },
    {
      theme: 'atualidades-mundo',
      record: makeRecord({
        externalId: 't7',
        sourceId: 'dw-brasil',
        sourceName: 'DW Brasil',
        sourceScope: 'broad_news',
        type: 'noticia',
        title: 'Cúpula internacional discute comércio global, migração e acordo diplomático',
        description:
          'Líderes da União Europeia, América Latina e ONU analisam conjuntura mundial, tarifas e segurança alimentar.',
        rawTopics: ['mundo', 'diplomacia'],
      }),
    },
  ];

  for (const c of cases) {
    const outcome = classifyRecordThemes(c.record);
    assert(
      outcome.themeIds.includes(c.theme),
      `Esperava tema ${c.theme} para "${c.record.title}", obteve ${JSON.stringify(outcome.themeIds)}`,
    );
  }

  // Multi-tema real (Filosofia + Ciência/Tecnologia)
  const multi = classifyRecordThemes(
    makeRecord({
      externalId: 'multi-1',
      title: 'The ethics and epistemology of artificial intelligence research',
      description:
        'Philosophy and computer science converge to evaluate moral responsibility in machine learning algorithms.',
      rawTopics: ['philosophy', 'artificial intelligence', 'ethics'],
    }),
  );
  assert(
    multi.themeIds.includes('filosofia-pensamento') &&
      multi.themeIds.includes('ciencia-tecnologia'),
    `Esperava classificação multitema, obteve ${JSON.stringify(multi.themeIds)}`,
  );
});

test('2. Registros sem correspondência temática são descartados com motivo rastreável', () => {
  const unrelated = makeRecord({
    externalId: 'no-theme-1',
    sourceId: 'wikimedia-commons',
    sourceName: 'Wikimedia Commons',
    sourceScope: 'documentaries',
    type: 'video',
    title: 'Autumn walk near quiet river bridge',
    description:
      'Short morning footage showing trees moving in the wind along a calm countryside path without narration.',
    rawTopics: ['nature', 'trees'],
  });

  const outcome = classifyRecordThemes(unrelated);
  assertEqual(outcome.themeIds.length, 0, 'sem temas');
  assertEqual(outcome.rejectedReason, 'no_theme_match', 'motivo rastreável');

  const curated = curateSyncRecords([unrelated], { referenceDate: REFERENCE_DATE });
  assertEqual(curated.items.length, 0, 'não entra nas recomendações');
  assert(
    curated.rejected.some(
      (r) => r.recordId === unrelated.id && r.reason === 'no_theme_match',
    ),
    'rejeição registrada com no_theme_match',
  );
});

test('3. Pontuação determinística e explicável', () => {
  const record = makeRecord({
    externalId: 'det-1',
    sourceId: 'quanta-magazine',
    sourceName: 'Quanta Magazine',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'How physics and mathematics explain complex climate patterns',
    description:
      'Researchers combine differential equations, laboratory observations and ocean thermodynamics to model long-term climate shifts with greater clarity.',
    author: 'Charlie Wood',
    rawTopics: ['physics', 'mathematics', 'climate'],
    publishedAt: '2026-11-20',
  });

  const run1 = curateSyncRecords([record], {
    referenceDate: REFERENCE_DATE,
    updatedAt: '2026-12-05T12:00:00.000Z',
  });
  const run2 = curateSyncRecords([record], {
    referenceDate: REFERENCE_DATE,
    updatedAt: '2026-12-05T12:00:00.000Z',
  });

  assertEqual(run1.items.length, 1, '1 item na execução 1');
  assertEqual(
    run1.items[0].syncMeta?.relevanceScore,
    run2.items[0].syncMeta?.relevanceScore,
    'pontuação determinística entre execuções',
  );
  const b = run1.candidates[0].scoreBreakdown;
  const sum =
    b.titleQuality +
    b.descriptionQuality +
    b.sourceReliability +
    b.themeAlignment +
    b.recency +
    b.metadataRichness;
  assertEqual(b.total, Math.min(100, Math.round(sum)), 'soma explicável');
});

test('4. Recência específica por categoria: notícias decaem, livros clássicos mantêm relevância', () => {
  const oldNews = makeRecord({
    externalId: 'old-news',
    sourceId: 'dw-brasil',
    sourceName: 'DW Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'Cúpula mundial debate segurança alimentar e comércio internacional',
    description:
      'Representantes internacionais avaliam impactos econômicos de tratados comerciais e acordos diplomáticos na Europa.',
    publishedAt: '2026-07-15',
    rawTopics: ['economia', 'mundo'],
  });
  const recentNews = makeRecord({
    externalId: 'recent-news',
    sourceId: 'dw-brasil',
    sourceName: 'DW Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'Acordo internacional amplia cooperação diplomática e comércio global',
    description:
      'Ministros de relações exteriores definem novas metas para segurança alimentar e transição energética mundial.',
    publishedAt: '2026-12-04',
    rawTopics: ['diplomacia', 'mundo'],
  });
  const classicBook = makeRecord({
    externalId: 'OL999W',
    sourceId: 'open-library',
    sourceName: 'Hannah Arendt · Open Library',
    sourceScope: 'books',
    type: 'livro',
    title: 'As origens do pensamento político e a condição humana na história',
    description:
      'Obra clássica de filosofia política que investiga ação cívica, memória histórica, trabalho e vida pública.',
    author: 'Hannah Arendt',
    publishedAt: '1958',
    rawTopics: ['philosophy', 'politics', 'history'],
  });

  const recOldNews = evaluateRecencyScore(oldNews, REFERENCE_DATE);
  const recRecentNews = evaluateRecencyScore(recentNews, REFERENCE_DATE);
  const recClassicBook = evaluateRecencyScore(classicBook, REFERENCE_DATE);

  assertEqual(recOldNews.mode, 'news_decay', 'modo news_decay');
  assertEqual(recClassicBook.mode, 'timeless_or_longform', 'modo atemporal para livro');
  assert(
    recRecentNews.score > recOldNews.score,
    `notícia recente (${recRecentNews.score}) deve superar notícia antiga (${recOldNews.score})`,
  );
  assert(
    recClassicBook.score >= 9 && recClassicBook.score > recOldNews.score,
    `livro clássico de 1958 (${recClassicBook.score}) não deve ser penalizado como notícia antiga (${recOldNews.score})`,
  );

  const bookThemes = classifyRecordThemes(classicBook).matches;
  const bookScore = scoreCuratedCandidate(classicBook, bookThemes, REFERENCE_DATE);
  assert(
    bookScore.total >= 70,
    `livro clássico bem descrito deve alcançar alta relevância (obteve ${bookScore.total})`,
  );
});

test('5. Deduplicação em 3 níveis (externalId, URL canônica e título normalizado entre fontes)', () => {
  const base = makeRecord({
    externalId: 'a1',
    sourceId: 'dw-brasil',
    sourceName: 'DW Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'História da imprensa e reorganização da atenção pública',
    description:
      'Reportagem analisa história da leitura, bibliotecas comunitárias e transformações culturais no espaço público contemporâneo.',
    url: 'https://www.dw.com/pt-br/historia-imprensa/a-1?utm_source=rss',
    author: 'Equipe DW',
    rawTopics: ['história', 'cultura'],
  });
  const sameExternal = { ...base };
  const sameCanonicalUrl = makeRecord({
    externalId: 'b2',
    sourceId: 'agencia-brasil',
    sourceName: 'Agência Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'Outro título apontando para a mesma matéria canônica',
    description:
      'Mesmo link sem parâmetros de rastreamento tratando de história da imprensa e políticas culturais públicas.',
    url: 'https://dw.com/pt-br/historia-imprensa/a-1',
    rawTopics: ['história', 'sociedade'],
  });
  const similarTitleDifferentSource = makeRecord({
    externalId: 'c3',
    sourceId: 'agencia-brasil',
    sourceName: 'Agência Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'Historia da imprensa & reorganizacao da atencao publica!',
    description:
      'Cobertura equivalente em outro portal sobre história cultural, bibliotecas e atenção no mundo digital.',
    url: 'https://agenciabrasil.ebc.com.br/cultura/historia-imprensa',
    rawTopics: ['cultura'],
  });

  assertEqual(
    normalizeTitleForDedupe(base.title),
    normalizeTitleForDedupe(similarTitleDifferentSource.title),
    'títulos normalizados equivalentes',
  );

  const res = curateSyncRecords(
    [base, sameExternal, sameCanonicalUrl, similarTitleDifferentSource],
    { referenceDate: REFERENCE_DATE },
  );

  assertEqual(res.items.length, 1, 'apenas 1 item sobrevive à deduplicação');
  const reasons = new Set(res.rejected.map((r) => r.reason));
  assert(reasons.has('duplicate_external_id'), 'registrou duplicate_external_id');
  assert(reasons.has('duplicate_canonical_url'), 'registrou duplicate_canonical_url');
  assert(reasons.has('duplicate_title'), 'registrou duplicate_title');
});

test('6 & 7. Diversidade de fontes, limite de 6 a 8 por categoria e sem preenchimento artificial', () => {
  const pool: NormalizedSyncRecord[] = [];
  for (let i = 1; i <= 8; i += 1) {
    pool.push(
      makeRecord({
        externalId: `dw-${i}`,
        sourceId: 'dw-brasil',
        sourceName: 'DW Brasil',
        sourceScope: 'broad_news',
        type: 'noticia',
        title: `DW Brasil ${i}: diplomacia europeia, economia global e crise climática`,
        description:
          'Despacho jornalístico detalhado sobre negociações internacionais, comércio exterior, política pública e energia renovável.',
        url: `https://dw.com/n/${i}`,
        publishedAt: `2026-12-0${Math.min(5, i)}`,
        rawTopics: ['mundo', 'economia'],
      }),
    );
  }
  for (let i = 1; i <= 4; i += 1) {
    pool.push(
      makeRecord({
        externalId: `ebc-${i}`,
        sourceId: 'agencia-brasil',
        sourceName: 'Agência Brasil',
        sourceScope: 'broad_news',
        type: 'noticia',
        title: `Agência Brasil ${i}: políticas públicas de educação, ciência e democracia`,
        description:
          'Cobertura pública sobre investimentos em pesquisa científica, universidades, cidadania e direitos sociais no Brasil.',
        url: `https://agenciabrasil.ebc.com.br/n/${i}`,
        publishedAt: '2026-12-04',
        rawTopics: ['política', 'educação'],
      }),
    );
  }
  for (let i = 1; i <= 4; i += 1) {
    pool.push(
      makeRecord({
        externalId: `sf-${i}`,
        sourceId: 'spaceflight-news',
        sourceName: 'SpaceNews',
        sourceScope: 'specialized_news',
        type: 'noticia',
        title: `Spaceflight ${i}: new telescope science mission enters lunar orbit`,
        description:
          'Aerospace engineering report covering rocket propulsion, orbital physics and astronomy instrumentation.',
        url: `https://spacenews.com/n/${i}`,
        publishedAt: '2026-12-04',
        rawTopics: ['spaceflight', 'astronomy'],
      }),
    );
  }
  // Apenas 2 podcasts disponíveis -> categoria não deve ser preenchida artificialmente
  for (let i = 1; i <= 2; i += 1) {
    pool.push(
      makeRecord({
        externalId: `pod-${i}`,
        sourceId: 'apple-podcasts',
        sourceName: `Podcast Show ${i}`,
        sourceScope: 'podcasts',
        type: 'podcast',
        title: `Conversa ${i} sobre filosofia contemporânea, ética e psicologia da atenção`,
        description:
          'Episódio dedicado ao estudo de hábitos cognitivos, pensamento crítico, leitura calma e saúde mental.',
        url: `https://podcasts.apple.com/ep/${i}`,
        rawTopics: ['Philosophy', 'Psychology'],
      }),
    );
  }

  const res = curateSyncRecords(pool, {
    referenceDate: REFERENCE_DATE,
    maxPerCategory: 7,
    maxPerSourcePerCategory: 3,
  });

  const newsItems = res.items.filter((i) => i.type === 'noticia');
  assertEqual(newsItems.length, 7, 'respeita limite de 7 por categoria (6..8)');

  const countByProvider = new Map<string, number>();
  for (const item of newsItems) {
    const p = item.syncMeta!.provider;
    countByProvider.set(p, (countByProvider.get(p) ?? 0) + 1);
  }
  for (const [provider, count] of countByProvider.entries()) {
    assert(
      count <= 3,
      `fonte ${provider} excedeu teto de diversidade (obteve ${count})`,
    );
  }
  assertEqual(
    countByProvider.size,
    3,
    'todas as 3 fontes de notícias representadas por diversidade',
  );

  const podcastItems = res.items.filter((i) => i.type === 'podcast');
  assertEqual(
    podcastItems.length,
    2,
    'não preenche categoria podcast artificialmente além dos 2 itens reais',
  );
  assertEqual(
    res.items.filter((i) => i.type === 'livro').length,
    0,
    'categoria sem registros permanece vazia',
  );
});

test('8 & 11. Descarte de registros de baixa qualidade e exclusão de conteúdos demonstrativos', () => {
  const lowTitle = makeRecord({
    externalId: 'ia-sample',
    sourceId: 'internet-archive',
    sourceName: 'Internet Archive',
    sourceScope: 'documentaries',
    type: 'video',
    title: 'Sample 1',
    description:
      'Test sample audio file uploaded for testing internet archive science documentary pipeline.',
    rawTopics: ['science'],
  });
  const lowDesc = makeRecord({
    externalId: 'short-desc',
    sourceId: 'wikimedia-commons',
    sourceName: 'Wikimedia Commons',
    sourceScope: 'documentaries',
    type: 'video',
    title: 'Documentário histórico sobre arquitetura urbana',
    description: 'Curta descrição.',
    rawTopics: ['architecture'],
  });
  const demoItem = makeRecord({
    externalId: 'demo-1',
    sourceId: 'aeon-essays',
    sourceName: 'Revista Caderno Aberto (Demo)',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Arquivos íntimos e leitura crítica (Exemplo)',
    description:
      'Conteúdo fictício de demonstração sobre filosofia, literatura e anotações marginais.',
    rawTopics: ['literatura', 'filosofia'],
  });

  const res = curateSyncRecords([lowTitle, lowDesc, demoItem], {
    referenceDate: REFERENCE_DATE,
  });

  assertEqual(res.items.length, 0, 'nenhum item inválido ou demo aprovado');
  assert(
    res.rejected.some(
      (r) => r.recordId === lowTitle.id && r.reason === 'low_quality_title',
    ),
    'Sample 1 rejeitado por título genérico',
  );
  assert(
    res.rejected.some(
      (r) => r.recordId === lowDesc.id && r.reason === 'low_quality_description',
    ),
    'descrição curta rejeitada',
  );
  assert(
    res.rejected.some(
      (r) => r.recordId === demoItem.id && r.reason === 'demo_excluded',
    ),
    'conteúdo demonstrativo rejeitado',
  );
});

test('9. Transparência editorial sem alegação de IA/curadoria humana ou elogios inventados', () => {
  const rec = makeRecord({
    externalId: 'cross-1',
    sourceId: 'crossref',
    sourceName: 'Cognitive Science',
    sourceScope: 'academic',
    type: 'artigo',
    title: 'Working memory capacity and philosophical reasoning',
    description:
      'Empirical psychology study analyzing attention control, logic performance and cognitive biases in adults.',
    author: 'Ana Silva',
    rawTopics: ['psychology', 'logic'],
  });

  const themes = classifyRecordThemes(rec).matches;
  const score = scoreCuratedCandidate(rec, themes, REFERENCE_DATE);
  const note = buildTransparentEditorialNote(rec, themes, score);

  assert(note.includes('Classificação automática por regras'), 'transparência de regras');
  assert(note.includes('publicação acadêmica com resumo'), 'escopo da fonte explícito');
  assert(note.includes(String(score.total)), 'pontuação objetiva explicitada');
  assert(
    !/inteligência artificial|curadoria humana|imperdível|genial|obra-prima/i.test(
      note,
    ),
    'sem elogios inventados nem falsa atribuição à IA ou avaliação humana',
  );
});

test('10. Integração com atlas.explore.cache.v1 preserva IDs estáveis, snapshots, pastas, coleção, exploreOriginId e exploreRefs', () => {
  const prevSyncedId = buildStableSyncedItemId('aeon-essays', 'https://aeon.co/essays/old-essay');
  const existingItem = {
    id: prevSyncedId,
    type: 'artigo' as const,
    themeIds: ['filosofia-pensamento' as const],
    title: 'Ensaio anterior sobre atenção',
    description: 'Ensaio filosófico anterior salvo na coleção e vinculado a uma nota.',
    editorialNote: 'Nota anterior',
    source: 'Aeon',
    url: 'https://aeon.co/essays/old-essay',
    createdAt: '2026-11-01T10:00:00.000Z',
    status: 'real' as const,
    origin: 'synced' as const,
    syncMeta: {
      provider: 'aeon-essays',
      externalId: 'https://aeon.co/essays/old-essay',
      canonicalUrl: 'https://aeon.co/essays/old-essay',
      dedupeKey: 'aeon-essays:https://aeon.co/essays/old-essay',
      relevanceScore: 84,
      lastSyncedAt: '2026-11-10T10:00:00.000Z',
      availability: 'active' as const,
    },
  };

  const manualItem = {
    id: 'manual-1',
    type: 'artigo' as const,
    themeIds: ['psicologia-comportamento' as const],
    title: 'Minha referência manual',
    description: 'Artigo adicionado manualmente pelo usuário.',
    editorialNote: 'Nota manual',
    source: 'Arquivo pessoal',
    url: 'https://example.org/manual',
    createdAt: '2026-11-02T10:00:00.000Z',
    status: 'real' as const,
    origin: 'manual' as const,
  };

  const storeBefore: ExploreStore = {
    version: 1,
    items: [manualItem],
    savedIds: [prevSyncedId],
    folders: [{ id: 'fld-1', name: 'Leituras', createdAt: '2026-11-01T10:00:00.000Z' }],
    savedEntries: [
      {
        itemId: prevSyncedId,
        folderId: 'fld-1',
        savedAt: '2026-11-11T10:00:00.000Z',
      },
    ],
    weeklyBooks: [],
    preservedSnapshots: {},
  };

  const cacheBefore: ExploreSyncedCache = {
    version: 1,
    items: [existingItem],
    weeklyBook: null,
    updatedAt: '2026-11-10T10:00:00.000Z',
  };

  const notes: Note[] = [
    {
      id: 'n-lib-1',
      title: 'Nota vinculada',
      desc: 'Usa referência do Explore',
      cat: 'Philosophy',
      tags: ['filosofia'],
      content: 'Corpo da nota',
      reflection: '',
      refs: [],
      related: [],
      created: '2026-11-12T10:00:00.000Z',
      updated: '2026-11-12T10:00:00.000Z',
      fav: false,
      exploreOriginId: prevSyncedId,
      exploreRefs: [prevSyncedId],
    },
  ];

  // Novo ciclo de sincronização com um livro e um artigo distinto (e re-sync idempotente)
  const freshBook = makeRecord({
    externalId: 'OL555W',
    sourceId: 'open-library',
    sourceName: 'Byung-Chul Han · Open Library',
    sourceScope: 'books',
    type: 'livro',
    title: 'Sociedade do cansaço: filosofia contemporânea e psicologia da atenção',
    description:
      'Ensaio filosófico sobre esgotamento, comportamento contemporâneo, excesso de positividade e vida contemplativa.',
    author: 'Byung-Chul Han',
    publishedAt: '2015',
    rawTopics: ['philosophy', 'psychology', 'society'],
  });
  const freshEssay = makeRecord({
    externalId: 'https://aeon.co/essays/old-essay',
    sourceId: 'aeon-essays',
    sourceName: 'Aeon',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'On slow attention and contemplative philosophy',
    description:
      'Philosophical inquiry into attention, memory, reading habits and human consciousness in digital culture.',
    url: 'https://aeon.co/essays/old-essay',
    rawTopics: ['philosophy', 'attention'],
  });

  // 1º merge com um conjunto sem o old-essay: snapshot deve ser preservado para nota/coleção
  const mergedDrop = mergeCuratedCatalogWithCache([freshBook], {
    existingCache: cacheBefore,
    existingStore: storeBefore,
    existingNotes: notes,
    referenceDate: REFERENCE_DATE,
    updatedAt: '2026-12-05T14:00:00.000Z',
  });

  assert(
    mergedDrop.preservedSnapshotIds.includes(prevSyncedId),
    'snapshot preservado para item referenciado por nota/coleção antes da rotação do cache',
  );
  assertEqual(mergedDrop.store.items.length, 1, 'item manual preservado');
  assertEqual(mergedDrop.store.items[0].id, 'manual-1', 'ID manual intocado');
  assertEqual(mergedDrop.store.folders[0].id, 'fld-1', 'pasta preservada');
  assertEqual(
    mergedDrop.store.savedEntries[0].folderId,
    'fld-1',
    'entrada da coleção preservada na pasta',
  );
  assert(mergedDrop.cache.weeklyBook !== null, 'weeklyBook sincronizado preenchido');
  assertEqual(
    mergedDrop.cache.weeklyBook?.origin,
    'synced',
    'weeklyBook com origin synced',
  );

  // Item preservado continua reconstruível para exploreOriginId e exploreRefs
  const reconstructed = buildAllKnownExploreItems(
    mergedDrop.store,
    mergedDrop.cache,
  );
  assert(
    reconstructed.some((i) => i.id === prevSyncedId),
    'item antigo referenciado por exploreOriginId/exploreRefs continua acessível via preservedSnapshots',
  );

  // 2º merge com freshEssay idêntico: reutiliza ID e createdAt originais
  const mergedSame = mergeCuratedCatalogWithCache([freshEssay], {
    existingCache: cacheBefore,
    existingStore: storeBefore,
    existingNotes: notes,
    referenceDate: REFERENCE_DATE,
    updatedAt: '2026-12-05T15:00:00.000Z',
  });
  assertEqual(mergedSame.cache.items[0].id, prevSyncedId, 'ID estável preservado');
  assertEqual(
    mergedSame.cache.items[0].createdAt,
    existingItem.createdAt,
    'createdAt preservado ao re-sincronizar',
  );

  // Teste com localStorage real simulado para commitCuratedSyncToCache
  const mem = new Map<string, string>();
  const prevLS = (globalThis as Record<string, unknown>).localStorage;
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };
  try {
    saveExploreStore(storeBefore);
    const committed = commitCuratedSyncToCache([freshBook, freshEssay], {
      existingCache: cacheBefore,
      existingNotes: notes,
      referenceDate: REFERENCE_DATE,
      updatedAt: '2026-12-05T16:00:00.000Z',
    });
    assertEqual(committed.persisted, true, 'persistido no localStorage');
    const reloadedCache = loadExploreSyncCache();
    const reloadedStore = loadExploreStore();
    const display = mergeDisplayExploreItems(
      reloadedStore.items,
      reloadedCache.items,
    );
    assertEqual(reloadedCache.items.length, 2, '2 itens persistidos no cache');
    assert(reloadedCache.weeklyBook !== null, 'weeklyBook persistido no cache');
    assertEqual(reloadedStore.items[0].id, 'manual-1', 'manual intocado após commit');
    assert(
      display.some((i) => i.id === 'manual-1') &&
        display.some((i) => i.id === prevSyncedId),
      'mergeDisplayExploreItems combina manual + synced sem conflitos',
    );
  } finally {
    if (prevLS === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevLS;
    }
  }
});

test('12. Compatibilidade direta com saídas dos normalizadores da Etapa 2A', () => {
  const dwXml = `<?xml version="1.0" encoding="UTF-8"?><rss><channel><item><title>União Europeia e Brasil fecham acordo internacional de cooperação científica</title><link>https://www.dw.com/pt-br/acordo/a-777</link><description>Tratado diplomático amplia financiamento para pesquisa em ciência, energia solar e política climática.</description><pubDate>Thu, 04 Dec 2026 10:00:00 GMT</pubDate><category>Mundo</category></item></channel></rss>`;
  const aeonXml = `<?xml version="1.0" encoding="UTF-8"?><rss><channel><item><title>Why philosophy needs slow reading</title><link>https://aeon.co/essays/slow-reading</link><description>An inquiry into ethics, critical thought and cognitive habits in modern society.</description><pubDate>Wed, 02 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>`;
  const sfJson = {
    results: [
      {
        id: 88,
        title: 'Telescope observatory captures new exoplanet atmospheric chemistry',
        summary:
          'Astrophysics mission demonstrates new spectroscopy science tools in deep space orbit.',
        url: 'https://spacenews.com/exoplanet-88',
        news_site: 'SpaceNews',
        published_at: '2026-12-03T12:00:00Z',
        authors: [{ name: 'Jeff Foust' }],
      },
    ],
  };
  const olJson = {
    docs: [
      {
        key: '/works/OL1001W',
        title: 'História da filosofia e da ciência moderna',
        author_name: ['Bertrand Russell'],
        first_publish_year: 1945,
        first_sentence:
          'Estudo histórico das ideias filosóficas e transformações científicas na cultura ocidental.',
        subject: ['Philosophy', 'History', 'Science'],
      },
    ],
  };

  const batchRecords = [
    ...normalizeDwBrasilRss(dwXml).records,
    ...normalizeAeonRss(aeonXml).records,
    ...normalizeSpaceflightNewsJson(sfJson).records,
    ...normalizeOpenLibraryJson(olJson).records,
  ];

  const curated = curateSyncRecords(batchRecords, {
    referenceDate: REFERENCE_DATE,
  });

  assertEqual(curated.items.length, 4, 'todos os 4 registros Etapa 2A curados');
  assert(
    curated.weeklyBook?.title === 'História da filosofia e da ciência moderna',
    'Open Library promovido para weeklyBook sincronizado',
  );
});

let passed = 0;
for (const t of tests) {
  t.fn();
  passed += 1;
  console.log(`PASS: ${t.name}`);
}
console.log(`ALL_STAGE2B_TESTS_PASSED (${passed}/${tests.length})`);
