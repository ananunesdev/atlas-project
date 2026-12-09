import type { Note } from '../../types';
import {
  buildAllKnownExploreItems,
  canonicalizeExploreUrl,
  loadExploreStore,
  loadExploreSyncCache,
  mergeDisplayExploreItems,
  saveExploreStore,
  saveExploreSyncCache,
} from '../storage';
import type { ExploreStore, ExploreSyncedCache, ExploreThemeId } from '../types';
import {
  areTitlesNearDuplicate,
  assessCategorySpecificQuality,
  assessIntellectualDepth,
  buildHybridEditorialNote,
  buildStableSyncedItemId,
  buildTransparentEditorialNote,
  classifyRecordThemes,
  commitCuratedSyncToCache,
  computeSemanticScoreAdjustment,
  curateSyncRecords,
  curateSyncRecordsWithSemantics,
  evaluateRecencyScore,
  evaluateSourceCredibility,
  fuseSemanticScoreBreakdown,
  mergeCuratedCatalogWithCache,
  normalizeAeonRss,
  normalizeDwBrasilRss,
  normalizeOpenLibraryJson,
  normalizeSpaceflightNewsJson,
  normalizeTitleForDedupe,
  rotateWeeklyBookRecommendation,
  scoreCuratedCandidate,
  SEMANTIC_MAX_ADJUSTMENT,
  SEMANTIC_MIN_ADJUSTMENT,
  validateSemanticItemAssessment,
} from './index';
import type {
  NormalizedSyncRecord,
  SemanticEvaluationAdapter,
  SemanticItemAssessment,
} from './types';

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
    publisher: overrides.publisher,
    editionInfo: overrides.editionInfo,
    detectedLanguages: overrides.detectedLanguages,
    hasSyntheticDescription: overrides.hasSyntheticDescription,
    url: rawUrl,
    canonicalUrl: overrides.canonicalUrl ?? canonicalizeExploreUrl(rawUrl),
    publishedAt: overrides.publishedAt ?? '2026-11-28',
    language: overrides.language ?? 'pt',
    rawTopics: overrides.rawTopics ?? [],
    fetchedAt: '2026-12-05T10:00:00.000Z',
  };
}

const REFERENCE_DATE = new Date('2026-12-05T12:00:00.000Z');
const tests: Array<{ name: string; fn: () => void | Promise<void> }> = [];
function test(name: string, fn: () => void | Promise<void>): void {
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

test('13. Etapa 2D: Avaliação diferenciada das fontes por natureza editorial e metadados verificáveis', () => {
  const aeonEssay = makeRecord({
    externalId: 'src-aeon',
    sourceId: 'aeon-essays',
    sourceName: 'Aeon',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Epistemology of memory and moral attention in civic life',
    description:
      'Philosophical essay analyzing how historical memory, argument and empirical evidence shape moral reasoning in society.',
    author: 'Sarah Bakewell',
    rawTopics: ['philosophy', 'ethics', 'memory'],
  });
  const quantaArticle = makeRecord({
    externalId: 'src-quanta',
    sourceId: 'quanta-magazine',
    sourceName: 'Quanta Magazine',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'How statistical physics illuminates neural computation',
    description:
      'Investigative science article explaining mathematical models, laboratory findings and theory in computational neuroscience.',
    author: 'Jordana Cepelewicz',
    rawTopics: ['physics', 'neuroscience', 'mathematics'],
  });
  const completeCrossref = makeRecord({
    externalId: 'src-crossref-full',
    sourceId: 'crossref',
    sourceName: 'Mind & Language',
    sourceScope: 'academic',
    type: 'artigo',
    title: 'Empirical study of epistemic trust and scientific reasoning',
    description:
      'Experimental study analyzing cognitive biases, logical inference and philosophical argumentation across longitudinal cohorts.',
    author: 'Elena Costa',
    publisher: 'Mind & Language',
    rawTopics: ['Mind & Language', 'academic', 'philosophy'],
  });
  const incompleteCrossref = makeRecord({
    externalId: 'src-crossref-weak',
    sourceId: 'crossref',
    sourceName: 'Crossref',
    sourceScope: 'academic',
    type: 'artigo',
    title: 'Brief research note on attention and perception',
    description:
      'Short exploratory study discussing attention and cognitive science findings.',
    rawTopics: ['academic', 'cognitive'],
  });
  const devToPost = makeRecord({
    externalId: 'src-devto',
    sourceId: 'dev-to',
    sourceName: 'DEV Community',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'How software architecture supports personal knowledge archives',
    description:
      'Practical essay explaining software architecture, open source research tools and empirical workflow design.',
    author: 'Lucas Andrade',
    rawTopics: ['software', 'opensource'],
  });
  const wikiEntry = makeRecord({
    externalId: 'src-wiki',
    sourceId: 'wikipedia-pt',
    sourceName: 'Wikipédia (PT)',
    sourceScope: 'encyclopedic',
    type: 'artigo',
    title: 'Epistemologia e história da ciência',
    description:
      'A epistemologia investiga a natureza, as origens e a validade do conhecimento científico ao longo da história filosófica.',
    rawTopics: ['enciclopédia', 'referência'],
  });

  const evalAeon = evaluateSourceCredibility(aeonEssay);
  const evalQuanta = evaluateSourceCredibility(quantaArticle);
  const evalCrossrefFull = evaluateSourceCredibility(completeCrossref);
  const evalCrossrefWeak = evaluateSourceCredibility(incompleteCrossref);
  const evalDevTo = evaluateSourceCredibility(devToPost);
  const evalWiki = evaluateSourceCredibility(wikiEntry);

  assert(
    evalAeon.score > evalDevTo.score && evalQuanta.score > evalWiki.score,
    `Aeon (${evalAeon.score}) e Quanta (${evalQuanta.score}) devem superar DEV Community (${evalDevTo.score}) e Wikipédia (${evalWiki.score})`,
  );
  assert(
    evalCrossrefFull.score > evalCrossrefWeak.score,
    `Crossref completo (${evalCrossrefFull.score}) deve superar Crossref incompleto (${evalCrossrefWeak.score})`,
  );
  assert(
    evalDevTo.limitations.some((l) => l.includes('sem revisão editorial formal')),
    'limitação explícita de plataforma aberta registrada',
  );
  assert(
    evalWiki.limitations.some((l) => l.includes('enciclopédico introdutório')),
    'limitação explícita de verbete enciclopédico registrada',
  );
});

test('14. Etapa 2D: Classificação temática exige evidência real e bloqueia falsos positivos idiomáticos', () => {
  const idiomFalsePositive = makeRecord({
    externalId: 'fp-idiom',
    sourceId: 'dev-to',
    sourceName: 'DEV Community',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Building a state of the art CSS button around the world',
    description:
      'Keep in mind that for that reason we built a simple UI widget for social media banners.',
    author: 'Bob Dev',
    rawTopics: ['css', 'frontend'],
  });

  const isolatedWord = makeRecord({
    externalId: 'fp-isolated',
    sourceId: 'dw-brasil',
    sourceName: 'DW Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'Agenda cultural do fim de semana no Brasil',
    description:
      'Guia curto de passeios ao ar livre e roteiro gastronômico sem enfoque temático aprofundado.',
    rawTopics: ['lazer'],
  });

  const fp1 = classifyRecordThemes(idiomFalsePositive);
  const fp2 = classifyRecordThemes(isolatedWord);
  assertEqual(fp1.rejectedReason, 'no_theme_match', 'expressão idiomática não gera tema falso');
  assertEqual(fp2.rejectedReason, 'no_theme_match', 'palavra isolada "Brasil" não força atualidades-mundo');

  const curated = curateSyncRecords([idiomFalsePositive, isolatedWord], {
    referenceDate: REFERENCE_DATE,
  });
  assertEqual(curated.items.length, 0, 'nenhum falso positivo aceito');
});

test('15. Etapa 2D: Profundidade intelectual supera clickbait, listicle e texto longo repetitivo', () => {
  const clickbait = makeRecord({
    externalId: 'cb-1',
    sourceId: 'dev-to',
    sourceName: 'DEV Community',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Top 10 mind-blowing artificial intelligence hacks you wont believe!!!',
    description:
      'Subscribe now for quick machine learning and algorithms tips #ai #tech #coding #viral',
    author: 'Growth Hacker',
    rawTopics: ['artificial intelligence', 'programming'],
  });

  const keywordStuffing = makeRecord({
    externalId: 'ks-1',
    sourceId: 'dev-to',
    sourceName: 'DEV Community',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Artificial intelligence philosophy science history ethics',
    description:
      'artificial intelligence, artificial intelligence, science, science, technology, philosophy, ethics, history, society, research, artificial intelligence, science, technology, philosophy, ethics, history',
    author: 'SEO Bot',
    rawTopics: ['science', 'philosophy'],
  });

  const conciseAnalytical = makeRecord({
    externalId: 'deep-1',
    sourceId: 'aeon-essays',
    sourceName: 'Aeon',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'How algorithmic prediction reshapes epistemic responsibility',
    description:
      'This essay investigates how statistical models alter human judgment, moral agency and historical standards of scientific evidence.',
    author: 'Miriam Silva',
    rawTopics: ['philosophy', 'science', 'ethics'],
  });

  const verboseShallow = makeRecord({
    externalId: 'long-shallow',
    sourceId: 'dev-to',
    sourceName: 'DEV Community',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Thoughts on modern artificial intelligence tools today',
    description:
      'Modern artificial intelligence tools are everywhere today and many developers like modern artificial intelligence tools for many daily tasks and tools and more modern tools every single week in software.',
    author: 'Generic Author',
    rawTopics: ['ai', 'software'],
  });

  const deepEval = assessIntellectualDepth(conciseAnalytical);
  const cbEval = assessIntellectualDepth(clickbait);
  assert(deepEval.dimensions.length >= 3, 'texto analítico conciso ativa >= 3 dimensões');
  assert(cbEval.isClickbaitOrHype, 'clickbait detectado');

  const curatedRejections = curateSyncRecords([clickbait, keywordStuffing], {
    referenceDate: REFERENCE_DATE,
  });
  assertEqual(curatedRejections.items.length, 0, 'clickbait e keyword stuffing rejeitados');
  assert(
    curatedRejections.rejected.every((r) => r.reason === 'low_intellectual_depth'),
    'motivo low_intellectual_depth atribuído a clickbait e stuffing',
  );

  const deepScore = scoreCuratedCandidate(
    conciseAnalytical,
    classifyRecordThemes(conciseAnalytical).matches,
    REFERENCE_DATE,
  );
  const shallowScore = scoreCuratedCandidate(
    verboseShallow,
    classifyRecordThemes(verboseShallow).matches,
    REFERENCE_DATE,
  );
  assert(
    deepScore.descriptionQuality > shallowScore.descriptionQuality &&
      deepScore.total > shallowScore.total,
    `conteúdo analítico conciso (${deepScore.total}) deve superar texto longo superficial (${shallowScore.total})`,
  );
});

test('16. Etapa 2D: Regras específicas de qualidade e metadados por categoria', () => {
  const undatedNews = makeRecord({
    externalId: 'cat-news-nodate',
    sourceId: 'dw-brasil',
    sourceName: 'DW Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'Acordo internacional sobre política climática e energia renovável',
    description:
      'Reportagem analisa tratado diplomático e impactos econômicos para políticas públicas de transição energética.',
    publishedAt: '',
    rawTopics: ['mundo', 'economia'],
  });
  // Override publishedAt explicitly to undefined
  undatedNews.publishedAt = undefined;

  const staleNews = makeRecord({
    externalId: 'cat-news-stale',
    sourceId: 'dw-brasil',
    sourceName: 'DW Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'Cúpula diplomática sobre comércio global e segurança alimentar',
    description:
      'Representantes internacionais debateram tarifas comerciais e cooperação multilateral em encontro econômico.',
    publishedAt: '2026-06-01',
    rawTopics: ['mundo', 'diplomacia'],
  });

  const devNoAuthor = makeRecord({
    externalId: 'cat-dev-noauth',
    sourceId: 'dev-to',
    sourceName: 'DEV Community',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Software architecture and distributed systems theory',
    description:
      'Detailed essay explaining distributed systems algorithms, consensus mechanisms and empirical engineering research.',
    rawTopics: ['software', 'algorithms'],
  });

  const wikiDisambig = makeRecord({
    externalId: 'cat-wiki-disambig',
    sourceId: 'wikipedia-pt',
    sourceName: 'Wikipédia (PT)',
    sourceScope: 'encyclopedic',
    type: 'artigo',
    title: 'Filosofia (desambiguação)',
    description:
      'Filosofia pode referir-se a diversos conceitos, obras literárias, revistas acadêmicas ou correntes históricas.',
    rawTopics: ['filosofia', 'história'],
  });

  const crossrefNoMeta = makeRecord({
    externalId: 'cat-cr-nometa',
    sourceId: 'crossref',
    sourceName: 'Crossref',
    sourceScope: 'academic',
    type: 'artigo',
    title: 'Epistemological foundations of behavioral science',
    description:
      'Academic investigation into empirical methodology, cognitive theory and scientific reasoning in psychology.',
    rawTopics: ['philosophy', 'psychology'],
  });

  const podNoShow = makeRecord({
    externalId: 'cat-pod-noshow',
    sourceId: 'apple-podcasts',
    sourceName: 'Apple Podcasts',
    sourceScope: 'podcasts',
    type: 'podcast',
    title: 'Conversa sobre filosofia contemporânea e atenção',
    description:
      'Episódio sobre cognição humana, filosofia moral e impacto das redes digitais na saúde mental.',
    rawTopics: ['Philosophy', 'Psychology'],
  });

  const videoRawClip = makeRecord({
    externalId: 'cat-vid-raw',
    sourceId: 'wikimedia-commons',
    sourceName: 'Wikimedia Commons',
    sourceScope: 'documentaries',
    type: 'video',
    title: 'Raw footage of university history library hall',
    description:
      'Camera test recorded inside a historical archive museum building for documentation purposes.',
    author: 'Archive Team',
    rawTopics: ['history', 'archive'],
  });

  const bookNoAuthor = makeRecord({
    externalId: 'cat-book-noauth',
    sourceId: 'open-library',
    sourceName: 'Open Library',
    sourceScope: 'books',
    type: 'livro',
    title: 'História crítica da filosofia moderna',
    description:
      'Estudo filosófico sobre racionalismo, empirismo e pensamento ético na modernidade europeia.',
    publishedAt: '1999',
    rawTopics: ['philosophy', 'history'],
  });

  const invalidPool = [
    undatedNews,
    staleNews,
    devNoAuthor,
    wikiDisambig,
    crossrefNoMeta,
    podNoShow,
    videoRawClip,
    bookNoAuthor,
  ];

  for (const rec of invalidPool) {
    const check = assessCategorySpecificQuality(rec, REFERENCE_DATE);
    assert(
      !check.ok && check.reason === 'insufficient_category_metadata',
      `Esperava insufficient_category_metadata para ${rec.externalId}, obteve ${JSON.stringify(check)}`,
    );
  }

  const curated = curateSyncRecords(invalidPool, { referenceDate: REFERENCE_DATE });
  assertEqual(curated.items.length, 0, 'todos os 8 registros com metadados insuficientes rejeitados');
});

test('17. Etapa 2D: Diversidade de assunto (similar_subject), cobertura de temas e deduplicação por título próximo', () => {
  const nearA = normalizeTitleForDedupe(
    'How quantum physics explains biological navigation in migratory birds',
  );
  const nearB = normalizeTitleForDedupe(
    'How quantum physics explains biological navigation of migratory birds',
  );
  assert(
    areTitlesNearDuplicate(nearA, nearB),
    'títulos quase idênticos detectados como equivalentes',
  );

  // Mesmo assunto em dois registros com URLs/títulos distintos -> segundo descartado por similar_subject
  const art1 = makeRecord({
    externalId: 'sub-1',
    sourceId: 'aeon-essays',
    sourceName: 'Aeon',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Stoic ethics and civic resilience in classical antiquity',
    description:
      'Philosophical analysis of stoic ethics, virtue and emotional self-regulation in classical antiquity.',
    author: 'Author A',
    rawTopics: ['stoicism', 'seneca', 'epictetus', 'virtue', 'ataraxia', 'ethics', 'philosophy'],
  });
  const art2 = makeRecord({
    externalId: 'sub-2',
    sourceId: 'quanta-magazine',
    sourceName: 'Quanta Magazine',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Stoic ethics and emotional resilience in modern philosophy',
    description:
      'Another essay examining ancient stoic philosophy, moral virtue and emotional resilience today.',
    author: 'Author B',
    rawTopics: ['stoicism', 'seneca', 'epictetus', 'virtue', 'ataraxia', 'ethics', 'philosophy'],
  });

  const curated = curateSyncRecords([art1, art2], {
    referenceDate: REFERENCE_DATE,
  });
  assertEqual(curated.items.length, 1, 'segundo item de assunto equivalente descartado');
  assert(
    curated.rejected.some(
      (r) => r.recordId === art2.id && r.reason === 'similar_subject',
    ),
    'descarte registrado com motivo similar_subject',
  );
});

test('18. Etapa 2D: Seleção de livros (prioridade em português, bloqueio de estrangeiro sem sinopse e aceitação de estrangeiro completo)', () => {
  const foreignSynthetic = makeRecord({
    externalId: 'OL-syn-en',
    sourceId: 'open-library',
    sourceName: 'John Doe · Open Library',
    sourceScope: 'books',
    type: 'livro',
    title: 'Lectures on Logic and Scientific Method',
    description: 'Autoria: John Doe · Primeira publicação: 1972 · Assuntos: Logic, Philosophy',
    author: 'John Doe',
    publishedAt: '1972',
    editionInfo: '1ª pub. 1972',
    language: 'en',
    detectedLanguages: ['eng'],
    hasSyntheticDescription: true,
    rawTopics: ['Philosophy', 'Logic'],
  });

  const foreignFull = makeRecord({
    externalId: 'OL-full-en',
    sourceId: 'open-library',
    sourceName: 'Karl Popper · Open Library',
    sourceScope: 'books',
    type: 'livro',
    title: 'The Logic of Scientific Discovery',
    description:
      'Classic philosophical treatise examining falsifiability, empirical evidence and scientific theory construction across physics and epistemology.',
    author: 'Karl Popper',
    publishedAt: '1959',
    editionInfo: '1ª pub. 1959 · 42 edições',
    language: 'en',
    detectedLanguages: ['eng'],
    hasSyntheticDescription: false,
    rawTopics: ['Philosophy', 'Science', 'Epistemology'],
  });

  const portugueseEdition = makeRecord({
    externalId: 'OL-pt-1',
    sourceId: 'open-library',
    sourceName: 'Ailton Krenak · Open Library',
    sourceScope: 'books',
    type: 'livro',
    title: 'Ideias para adiar o fim do mundo',
    description:
      'Ensaio filosófico e antropológico brasileiro sobre história indígena, ecologia, cultura e crise contemporânea da sociedade.',
    author: 'Ailton Krenak',
    publishedAt: '2019',
    editionInfo: '1ª pub. 2019 · Companhia das Letras',
    language: 'pt',
    detectedLanguages: ['por'],
    hasSyntheticDescription: false,
    rawTopics: ['Filosofia', 'Cultura', 'Ecologia'],
  });

  const curated = curateSyncRecords(
    [foreignSynthetic, foreignFull, portugueseEdition],
    { referenceDate: REFERENCE_DATE },
  );

  assert(
    curated.rejected.some(
      (r) =>
        r.recordId === foreignSynthetic.id &&
        r.reason === 'insufficient_category_metadata',
    ),
    'livro estrangeiro sem sinopse real rejeitado',
  );
  assert(
    curated.items.some((i) => i.title === foreignFull.title),
    'obra estrangeira intelectualmente relevante com metadados completos aceita',
  );
  assert(
    curated.items.some((i) => i.title === portugueseEdition.title),
    'obra em português aceita',
  );
  assertEqual(
    curated.weeklyBook?.title,
    portugueseEdition.title,
    'edição em português priorizada como livro da semana',
  );
  assertEqual(
    curated.weeklyBook?.coverEdition,
    '1ª pub. 2019 · Companhia das Letras',
    'metadados reais de edição preservados no weeklyBook',
  );
});

test('19. Etapa 2D: Justificativas editoriais explicam tema, contribuição intelectual e limitações sem invenção', () => {
  const olDocs = normalizeOpenLibraryJson({
    docs: [
      {
        key: '/works/OL777W',
        title: 'História social da leitura e do pensamento filosófico',
        author_name: ['Sérgio Buarque'],
        first_publish_year: 1988,
        subject: ['História', 'Filosofia', 'Cultura'],
        language: ['por'],
        publisher: ['Editora Unesp'],
        edition_count: 5,
      },
    ],
  }).records;

  assertEqual(olDocs.length, 1, 'normalizador Open Library aceita registro PT');
  assertEqual(olDocs[0].language, 'pt', 'idioma por normalizado para pt');
  assertEqual(olDocs[0].hasSyntheticDescription, true, 'marca descrição sintética');

  const curated = curateSyncRecords(olDocs, { referenceDate: REFERENCE_DATE });
  assertEqual(curated.items.length, 1, 'livro PT catalográfico curado');

  const note = curated.items[0].editorialNote;
  assert(note.includes('Tema no Atlas:'), 'explica tema');
  assert(note.includes('Contribuição intelectual:'), 'explica contribuição');
  assert(note.includes('Limitação registrada nos metadados:'), 'explicita limitação real');
  assert(note.includes('Classificação automática por regras'), 'transparência de regras');
  assert(
    !/inteligência artificial|curadoria humana|imperdível|obra-prima/i.test(note),
    'não inventa elogios nem autoria humana/IA',
  );
});

test('20. Integração de livros Open Library: catalográfico PT, capa cover_i, metadados preservados e não-repetição semanal', () => {
  const olPayload = {
    docs: [
      {
        key: '/works/OL901W',
        title: 'Filosofia da ciência e história das ideias',
        author_name: ['Carlos Henrique'],
        first_publish_year: 2018,
        first_sentence:
          'Ensaio sobre método científico, história da filosofia e formação do pensamento crítico.',
        subject: ['Philosophy', 'History', 'Science'],
        language: ['por'],
        publisher: ['Editora Perspectiva'],
        edition_count: 4,
        cover_i: 10521270,
      },
      {
        key: '/works/OL902W',
        title: 'História e filosofia política no Brasil contemporâneo',
        author_name: ['Beatriz Monteiro'],
        first_publish_year: 2020,
        language: ['por'],
        publisher: ['Companhia das Letras'],
        edition_count: 2,
        cover_i: 20488111,
      },
      {
        key: '/works/OL903W',
        title: 'Guia rápido de culinária sem tema editorial',
        author_name: ['Autor Aleatório'],
        first_publish_year: 2022,
        language: ['por'],
        publisher: ['Editora Diversa'],
      },
      {
        key: '/works/OL904W',
        title: 'Sem autoria conhecida na filosofia',
        first_publish_year: 1995,
        first_sentence:
          'Investigação filosófica detalhada sobre a ética antiga e o pensamento sistemático na antiguidade clássica.',
        subject: ['Philosophy'],
        language: ['por'],
      },
    ],
  };

  const normalized = normalizeOpenLibraryJson(olPayload).records;
  assertEqual(normalized.length, 4, 'todos os 4 registros brutos normalizados para avaliação editorial');

  const week1Iso = '2026-12-09T12:00:00.000Z';
  const curatedWeek1 = curateSyncRecords(normalized, {
    referenceDate: new Date(week1Iso),
  });

  const approvedBooks = curatedWeek1.items.filter((i) => i.type === 'livro');
  assertEqual(approvedBooks.length, 2, 'ambos os livros PT válidos (com e sem first_sentence) aprovados');
  assert(
    !approvedBooks.some((b) => b.title.includes('culinária') || b.title.includes('Sem autoria')),
    'livros reprovados (fora do escopo ou sem autoria) não aparecem no catálogo',
  );
  assert(
    curatedWeek1.rejected.some(
      (r) => r.title.includes('Sem autoria') && r.reason === 'insufficient_category_metadata',
    ),
    'OL904W sem autor descartado pela avaliação editorial',
  );

  const catalogBook = approvedBooks.find((b) => b.title.includes('História e filosofia política'))!;
  assertEqual(catalogBook.author, 'Beatriz Monteiro', 'autoria preservada');
  assertEqual(catalogBook.publisher, 'Companhia das Letras', 'editora preservada');
  assertEqual(catalogBook.language, 'pt', 'idioma preservado');
  assertEqual(
    catalogBook.editionInfo,
    '1ª pub. 2020 · 2 edições · Companhia das Letras',
    'edição preservada',
  );
  assertEqual(
    catalogBook.coverUrl,
    'https://covers.openlibrary.org/b/id/20488111-M.jpg',
    'coverUrl extraído de cover_i',
  );
  assert(Boolean(curatedWeek1.weeklyBook), 'livro da semana selecionado automaticamente');
  const firstWeekTitle = curatedWeek1.weeklyBook!.title;
  assert(Boolean(curatedWeek1.weeklyBook!.coverUrl), 'capa preservada no weeklyBook');

  const mergeWeek1 = mergeCuratedCatalogWithCache(normalized, {
    existingCache: { version: 1, items: [], weeklyBook: null, updatedAt: '' },
    referenceDate: new Date(week1Iso),
    updatedAt: week1Iso,
  });
  assertEqual(mergeWeek1.cache.weeklyBook?.title, firstWeekTitle, 'cache semana 1 registra destaque');
  assertEqual(mergeWeek1.cache.weeklyBookHistory?.length, 1, 'histórico semanal inicial registrado');

  // Semana 2 consecutiva com o mesmo conjunto: não deve repetir o mesmo livro quando há alternativa
  const week2Iso = '2026-12-16T12:00:00.000Z';
  const mergeWeek2 = mergeCuratedCatalogWithCache(normalized, {
    existingCache: mergeWeek1.cache,
    referenceDate: new Date(week2Iso),
    updatedAt: week2Iso,
  });
  assert(
    Boolean(mergeWeek2.cache.weeklyBook) && mergeWeek2.cache.weeklyBook!.title !== firstWeekTitle,
    'em semana consecutiva escolhe alternativa curada sem repetir o livro anterior',
  );
  assertEqual(
    mergeWeek2.cache.weeklyBookHistory?.length,
    2,
    'histórico semanal acumula semana 1 e semana 2 sem sobrescrever',
  );

  // Rodada sem livros válidos: preserva weeklyBook anterior do cache
  const mergeAfterEmpty = mergeCuratedCatalogWithCache([], {
    existingCache: mergeWeek1.cache,
    referenceDate: new Date('2026-12-17T12:00:00.000Z'),
    updatedAt: '2026-12-17T12:00:00.000Z',
  });
  assertEqual(
    mergeAfterEmpty.cache.weeklyBook?.title,
    firstWeekTitle,
    'weeklyBook sincronizado anterior preservado quando nova sincronização não traz livro válido',
  );

  // Persistência em storage preserva coverUrl, publisher, editionInfo, language e weeklyBookHistory
  const prevLS = (globalThis as Record<string, unknown>).localStorage;
  const mem = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
    clear: () => mem.clear(),
  };
  try {
    saveExploreSyncCache(mergeWeek1.cache);
    const reloaded = loadExploreSyncCache();
    const reloadedBook = reloaded.items.find((i) => i.id === catalogBook.id);
    assertEqual(reloadedBook?.coverUrl, catalogBook.coverUrl, 'coverUrl preservado após recarga');
    assertEqual(reloadedBook?.publisher, 'Companhia das Letras', 'publisher preservado após recarga');
    assertEqual(reloadedBook?.language, 'pt', 'language preservado após recarga');
    assertEqual(reloaded.weeklyBook?.coverEdition, mergeWeek1.cache.weeklyBook?.coverEdition, 'coverEdition preservado após recarga');
    assertEqual(reloaded.weeklyBookHistory?.length, 1, 'weeklyBookHistory preservado após recarga');
  } finally {
    if (prevLS === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevLS;
    }
  }
});

test('21. Atualizar recomendação escolhe outro livro local sem chamadas externas e sem alterar updatedAt ou catálogo', () => {
  const olPayload = {
    docs: [
      {
        key: '/works/OL951W',
        title: 'Filosofia da Atenção e Leituras Clássicas',
        author_name: ['Carlos Henrique'],
        first_publish_year: 2019,
        first_sentence:
          'Estudo sobre filosofia da atenção, história cultural da leitura e formação intelectual.',
        subject: ['Philosophy', 'History'],
        language: ['por'],
        publisher: ['Editora Perspectiva'],
        edition_count: 4,
        cover_i: 3344551,
      },
      {
        key: '/works/OL952W',
        title: 'História Social da Ciência e Pensamento Crítico',
        author_name: ['Beatriz Monteiro'],
        first_publish_year: 2020,
        first_sentence:
          'Análise sobre história da ciência, método empírico e cultura intelectual no Brasil.',
        subject: ['Science', 'History', 'Philosophy'],
        language: ['por'],
        publisher: ['Companhia das Letras'],
        edition_count: 3,
        cover_i: 3344552,
      },
    ],
  };

  const syncTime = '2026-12-09T10:00:00.000Z';
  const records = normalizeOpenLibraryJson(olPayload).records;
  const initialMerge = mergeCuratedCatalogWithCache(records, {
    existingCache: { version: 1, items: [], weeklyBook: null, updatedAt: '' },
    referenceDate: new Date(syncTime),
    updatedAt: syncTime,
  });
  const firstPick = initialMerge.cache.weeklyBook!;
  assert(Boolean(firstPick), 'primeira recomendação selecionada na curadoria');

  // Garante que nenhuma requisição HTTP é disparada durante rotateWeeklyBookRecommendation
  const prevFetch = globalThis.fetch;
  let fetchCalled = false;
  (globalThis as Record<string, unknown>).fetch = () => {
    fetchCalled = true;
    throw new Error('fetch não deve ser chamado em Atualizar recomendação');
  };

  const prevLS = (globalThis as Record<string, unknown>).localStorage;
  const mem = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
    clear: () => mem.clear(),
  };

  try {
    saveExploreSyncCache(initialMerge.cache);
    const rotated = rotateWeeklyBookRecommendation(initialMerge.cache, {
      now: Date.parse('2026-12-09T12:45:00.000Z'),
      persist: true,
    });

    assertEqual(fetchCalled, false, 'rotação local não realiza chamadas externas');
    assertEqual(rotated.status, 'updated', 'rotação bem-sucedida com alternativa no catálogo');
    assertEqual(rotated.changed, true, 'alterou recomendação');
    assert(
      rotated.weeklyBook !== null && rotated.weeklyBook.id !== firstPick.id,
      'escolheu outro livro do catálogo em vez de repetir o atual',
    );
    assertEqual(
      rotated.cache.updatedAt,
      syncTime,
      'updatedAt da última sincronização geral preservado intacto',
    );
    assertEqual(
      rotated.cache.items.length,
      initialMerge.cache.items.length,
      'catálogo sincronizado não sofreu alterações nem duplicações',
    );

    const reloaded = loadExploreSyncCache();
    assertEqual(reloaded.weeklyBook?.id, rotated.weeklyBook?.id, 'nova recomendação persistida');
    assertEqual(reloaded.updatedAt, syncTime, 'updatedAt preservado após recarga');

    // Cenário sem alternativas disponíveis (apenas 1 livro no catálogo)
    const singleBookCache: ExploreSyncedCache = {
      version: 1,
      items: [initialMerge.cache.items[0]],
      weeklyBook: firstPick,
      weeklyBookHistory: initialMerge.cache.weeklyBookHistory,
      updatedAt: syncTime,
    };
    const noAlt = rotateWeeklyBookRecommendation(singleBookCache, {
      persist: false,
    });
    assertEqual(noAlt.status, 'no_alternatives', 'informa ausência de alternativas quando só há 1 livro');
    assertEqual(noAlt.changed, false, 'não altera destaque atual sem alternativas');
    assertEqual(noAlt.weeklyBook?.id, firstPick.id, 'destaque atual mantido');
    assertEqual(noAlt.cache.updatedAt, syncTime, 'updatedAt mantido sem alternativas');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevLS === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevLS;
    }
  }
});

test('22. Etapa 2E-1: Fusão semântica respeita limites (-18..+15), preserva baseline e critérios objetivos', () => {
  const rec = makeRecord({
    externalId: 'sem-fusion-1',
    sourceId: 'aeon-essays',
    sourceName: 'Aeon',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Memory, attention and moral philosophy in public life',
    description:
      'Philosophical essay analyzing how historical memory, argument and empirical psychology shape civic reasoning.',
    author: 'Elena Costa',
    rawTopics: ['philosophy', 'ethics'],
  });

  const baselineRun = curateSyncRecords([rec], { referenceDate: REFERENCE_DATE });
  assertEqual(baselineRun.items.length, 1, 'item base aprovado');
  assertEqual(baselineRun.curationMethod, 'rules', 'sem adaptador usa modo rules');
  const baselineScore = baselineRun.candidates[0].scoreBreakdown;

  const boostAdapter: SemanticEvaluationAdapter = {
    name: 'mock-boost',
    evaluate: () => [
      {
        id: rec.id,
        themeIds: ['filosofia-pensamento', 'psicologia-comportamento'],
        semanticContextScore: 10,
        depthQualityScore: 10,
        superficialityFlag: 'none',
        editorialSummary:
          'Ensaio sobre atenção, memória histórica e razão moral na vida pública.',
      },
    ],
  };

  const boostedRun = curateSyncRecords([rec], {
    referenceDate: REFERENCE_DATE,
    semanticAdapter: boostAdapter,
  });
  assertEqual(boostedRun.curationMethod, 'rules+semantic', 'modo híbrido ativo');
  const fused = boostedRun.candidates[0].scoreBreakdown;
  assertEqual(fused.baselineTotal, baselineScore.total, 'baselineTotal preservado');
  assertEqual(fused.sourceReliability, baselineScore.sourceReliability, 'credibilidade da fonte intacta');
  assertEqual(fused.recency, baselineScore.recency, 'recência intacta');
  assertEqual(fused.metadataRichness, baselineScore.metadataRichness, 'metadados intactos');
  assert(
    fused.semanticAdjustment !== undefined &&
      fused.semanticAdjustment >= SEMANTIC_MIN_ADJUSTMENT &&
      fused.semanticAdjustment <= SEMANTIC_MAX_ADJUSTMENT,
    'ajuste semântico dentro de -18..+15',
  );
  assertEqual(
    fused.total,
    Math.min(100, baselineScore.total + (fused.semanticAdjustment ?? 0)),
    'pontuação final reflete soma limitada ao teto 100',
  );
  assertEqual(
    boostedRun.items[0].syncMeta?.curationMethod,
    'rules+semantic',
    'proveniência registrada em syncMeta',
  );
  assertEqual(
    boostedRun.items[0].syncMeta?.baselineScore,
    baselineScore.total,
    'baselineScore salvo em syncMeta',
  );

  // Teste direto de teto inferior e superior em computeSemanticScoreAdjustment
  const maxAdj = computeSemanticScoreAdjustment({
    id: rec.id,
    themeIds: ['filosofia-pensamento'],
    semanticContextScore: 10,
    depthQualityScore: 10,
    superficialityFlag: 'none',
    editorialSummary: 'Síntese semântica válida e objetiva para teste de limite.',
  });
  const minAdj = computeSemanticScoreAdjustment({
    id: rec.id,
    themeIds: ['filosofia-pensamento'],
    semanticContextScore: 0,
    depthQualityScore: 0,
    superficialityFlag: 'clickbait',
    editorialSummary: 'Síntese semântica válida para teste de penalidade máxima.',
  });
  assertEqual(maxAdj, SEMANTIC_MAX_ADJUSTMENT, 'limite máximo +15 respeitado');
  assertEqual(minAdj, SEMANTIC_MIN_ADJUSTMENT, 'limite mínimo -18 respeitado');
});

test('23. Etapa 2E-1: Validação rejeita intervalos inválidos, temas inexistentes e payloads malformados com fallback para rules', () => {
  const validRec = makeRecord({
    externalId: 'sem-val-1',
    sourceId: 'quanta-magazine',
    sourceName: 'Quanta Magazine',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Mathematical structures behind biological computation',
    description:
      'Science essay explaining mathematical theory, laboratory experiments and algorithmic evidence in biology.',
    author: 'Clara Nunes',
    rawTopics: ['mathematics', 'biology'],
  });

  // 1) Intervalos numéricos inválidos
  assert(!validateSemanticItemAssessment({
    id: validRec.id,
    themeIds: ['ciencia-tecnologia'],
    semanticContextScore: 11,
    depthQualityScore: 8,
    superficialityFlag: 'none',
    editorialSummary: 'Resumo válido suficientemente longo.',
  }).ok, 'semanticContextScore > 10 rejeitado');
  assert(!validateSemanticItemAssessment({
    id: validRec.id,
    themeIds: ['ciencia-tecnologia'],
    semanticContextScore: 8,
    depthQualityScore: -1,
    superficialityFlag: 'none',
    editorialSummary: 'Resumo válido suficientemente longo.',
  }).ok, 'depthQualityScore < 0 rejeitado');
  assert(!validateSemanticItemAssessment({
    id: validRec.id,
    themeIds: ['ciencia-tecnologia'],
    semanticContextScore: Number.NaN,
    depthQualityScore: 7,
    superficialityFlag: 'none',
    editorialSummary: 'Resumo válido suficientemente longo.',
  }).ok, 'NaN rejeitado');

  // 2) Temas inexistentes ou quantidade inválida
  assert(!validateSemanticItemAssessment({
    id: validRec.id,
    themeIds: ['esportes-lazer'],
    semanticContextScore: 8,
    depthQualityScore: 8,
    superficialityFlag: 'none',
    editorialSummary: 'Resumo válido suficientemente longo.',
  }).ok, 'tema inexistente rejeitado');
  assert(!validateSemanticItemAssessment({
    id: validRec.id,
    themeIds: [],
    semanticContextScore: 8,
    depthQualityScore: 8,
    superficialityFlag: 'none',
    editorialSummary: 'Resumo válido suficientemente longo.',
  }).ok, 'lista vazia de temas rejeitada');
  assert(!validateSemanticItemAssessment({
    id: validRec.id,
    themeIds: [
      'ciencia-tecnologia',
      'filosofia-pensamento',
      'historia-cultura',
      'arte-literatura',
    ],
    semanticContextScore: 8,
    depthQualityScore: 8,
    superficialityFlag: 'none',
    editorialSummary: 'Resumo válido suficientemente longo.',
  }).ok, 'mais de 3 temas rejeitado');

  // 3) Malformados (string JSON inválida, hype proibido, flag desconhecido)
  assert(!validateSemanticItemAssessment('{"broken": true').ok, 'string não estruturada rejeitada');
  assert(!validateSemanticItemAssessment({
    id: validRec.id,
    themeIds: ['ciencia-tecnologia'],
    semanticContextScore: 8,
    depthQualityScore: 8,
    superficialityFlag: 'sensational',
    editorialSummary: 'Resumo válido suficientemente longo.',
  }).ok, 'superficialityFlag inválido rejeitado');
  assert(!validateSemanticItemAssessment({
    id: validRec.id,
    themeIds: ['ciencia-tecnologia'],
    semanticContextScore: 8,
    depthQualityScore: 8,
    superficialityFlag: 'none',
    editorialSummary: 'Leitura imperdível e obra-prima escolhida por curadoria humana.',
  }).ok, 'elogio inventado ou falsa curadoria humana rejeitado');

  // 4) Pipeline aciona fallback sem perder o item quando adaptador retorna lixo
  const malformedAdapter: SemanticEvaluationAdapter = {
    evaluate: () => [
      null,
      'invalid-json',
      {
        id: validRec.id,
        themeIds: ['tema-que-nao-existe'],
        semanticContextScore: 99,
        depthQualityScore: 7,
        superficialityFlag: 'none',
        editorialSummary: 'curto',
      },
    ],
  };

  const res = curateSyncRecords([validRec], {
    referenceDate: REFERENCE_DATE,
    semanticAdapter: malformedAdapter,
  });

  assertEqual(res.items.length, 1, 'fallback mantém item aprovado por regras');
  assertEqual(res.curationMethod, 'rules', 'método volta para rules após avaliações inválidas');
  assertEqual(res.items[0].syncMeta?.curationMethod, 'rules', 'syncMeta registra rules no fallback');
  assert(
    res.items[0].editorialNote.includes('Classificação automática por regras'),
    'justificativa determinística usada no fallback',
  );
  assertEqual(res.semanticStats?.invalidCount, 3, 'contabiliza 3 avaliações inválidas');
  assertEqual(res.semanticStats?.fallbackCount, 1, 'contabiliza 1 fallback');
});

test('24. Etapa 2E-1: Exceções do adaptador (sync e async) não interrompem a curadoria', async () => {
  const rec = makeRecord({
    externalId: 'sem-exc-1',
    sourceId: 'aeon-essays',
    sourceName: 'Aeon',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Epistemology of attention and slow reading',
    description:
      'Essay exploring philosophy, cognitive habits and historical methods of scholarly note taking.',
    author: 'Carlos Vieira',
    rawTopics: ['philosophy', 'attention'],
  });

  const throwingSyncAdapter: SemanticEvaluationAdapter = {
    evaluate: () => {
      throw new Error('Falha simulada no adaptador síncrono');
    },
  };

  const syncRes = curateSyncRecords([rec], {
    referenceDate: REFERENCE_DATE,
    semanticAdapter: throwingSyncAdapter,
  });
  assertEqual(syncRes.items.length, 1, 'curadoria sync sobrevive a exceção');
  assertEqual(syncRes.curationMethod, 'rules', 'fallback para rules após exceção sync');
  assert(Boolean(syncRes.semanticStats?.error), 'erro registrado em semanticStats');

  const throwingAsyncAdapter: SemanticEvaluationAdapter = {
    evaluate: async () => {
      throw new Error('Timeout simulado no adaptador assíncrono');
    },
  };

  const asyncRes = await curateSyncRecordsWithSemantics([rec], {
    referenceDate: REFERENCE_DATE,
    semanticAdapter: throwingAsyncAdapter,
  });
  assertEqual(asyncRes.items.length, 1, 'curadoria async sobrevive a rejeição');
  assertEqual(asyncRes.curationMethod, 'rules', 'fallback para rules após erro async');
  assert(
    asyncRes.semanticStats?.error?.includes('Timeout simulado'),
    'erro async registrado em semanticStats',
  );

  // Adaptador async bem-sucedido via curateSyncRecordsWithSemantics
  const okAsyncAdapter: SemanticEvaluationAdapter = {
    evaluate: async (inputs) =>
      inputs.map((c) => ({
        id: c.record.id,
        themeIds: ['filosofia-pensamento', 'psicologia-comportamento'],
        semanticContextScore: 9,
        depthQualityScore: 8,
        superficialityFlag: 'none',
        editorialSummary:
          'Investiga relações entre atenção cognitiva, leitura pausada e prática filosófica.',
      })),
  };
  const okAsyncRes = await curateSyncRecordsWithSemantics([rec], {
    referenceDate: REFERENCE_DATE,
    semanticAdapter: okAsyncAdapter,
  });
  assertEqual(okAsyncRes.curationMethod, 'rules+semantic', 'async aplica camada semântica');
  assert(
    okAsyncRes.items[0].editorialNote.includes('Leitura editorial:'),
    'justificativa híbrida aplicada',
  );
});

test('25. Etapa 2E-1: Conteúdos superficiais (promotional, clickbait, hollow) recebem penalização ou rejeição e filtros objetivos nunca são anulados', () => {
  // A) Clickbait / hollow em fonte aberta ou pontuação moderada -> rejeitado
  const openPost = makeRecord({
    externalId: 'sem-sup-open',
    sourceId: 'dev-to',
    sourceName: 'DEV Community',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'How artificial intelligence algorithms shape modern software',
    description:
      'Essay discussing software architecture, algorithms and modern empirical workflows in engineering teams.',
    author: 'Dev Writer',
    rawTopics: ['ai', 'software'],
  });

  // B) Texto de fonte curada com alta pontuação determinística marcado como promotional -> sofre penalidade severa sem bônus
  const strongCuratedPromo = makeRecord({
    externalId: 'sem-sup-strong',
    sourceId: 'aeon-essays',
    sourceName: 'Aeon',
    sourceScope: 'essays',
    type: 'artigo',
    title: 'Philosophy of science, historical evidence and research institutions',
    description:
      'Detailed essay analyzing scientific theory, empirical methodology, historical archives and epistemic debates across centuries.',
    author: 'Dra. Beatriz Luz',
    rawTopics: ['philosophy', 'science', 'history'],
  });

  // C) Registros reprovados em filtros objetivos obrigatórios: IA máxima NÃO pode resgatá-los
  const bookNoAuthor = makeRecord({
    externalId: 'sem-obj-book',
    sourceId: 'open-library',
    sourceName: 'Open Library',
    sourceScope: 'books',
    type: 'livro',
    title: 'Filosofia da ciência contemporânea',
    description:
      'Estudo filosófico sobre método científico, epistemologia e história do pensamento.',
    publishedAt: '2020',
    rawTopics: ['philosophy', 'science'],
  });
  const undatedNews = makeRecord({
    externalId: 'sem-obj-news',
    sourceId: 'dw-brasil',
    sourceName: 'DW Brasil',
    sourceScope: 'broad_news',
    type: 'noticia',
    title: 'Cúpula diplomática debate acordo econômico internacional',
    description:
      'Reportagem sobre tratado multilateral, comércio global e segurança alimentar.',
    rawTopics: ['mundo', 'diplomacia'],
  });
  undatedNews.publishedAt = undefined;

  const adapter: SemanticEvaluationAdapter = {
    evaluate: (inputs) =>
      inputs.map((c) => {
        if (c.record.id === openPost.id) {
          return {
            id: c.record.id,
            themeIds: ['ciencia-tecnologia'],
            semanticContextScore: 3,
            depthQualityScore: 2,
            superficialityFlag: 'clickbait',
            editorialSummary: 'Texto superficial com apelo artificial sem análise real.',
          };
        }
        return {
          id: c.record.id,
          themeIds: ['filosofia-pensamento', 'ciencia-tecnologia'],
          semanticContextScore: 9,
          depthQualityScore: 8,
          superficialityFlag: 'promotional',
          editorialSummary: 'Apresenta visão geral com forte viés promocional institucional.',
        };
      }),
  };

  // Também testamos injeção direta de avaliações máximas para registros reprovados objetivamente
  const curated = curateSyncRecords(
    [openPost, strongCuratedPromo, bookNoAuthor, undatedNews],
    {
      referenceDate: REFERENCE_DATE,
      semanticAdapter: adapter,
    },
  );

  assert(
    !curated.items.some((i) => i.title === openPost.title),
    'post superficial clickbait em fonte aberta rejeitado',
  );
  assert(
    curated.rejected.some(
      (r) => r.recordId === openPost.id && r.reason === 'low_intellectual_depth',
    ),
    'rejeição de clickbait registrada como low_intellectual_depth',
  );
  assert(
    !curated.items.some((i) => i.title === bookNoAuthor.title) &&
      !curated.items.some((i) => i.title === undatedNews.title),
    'filtros obrigatórios (livro sem autoria, notícia sem data) permanecem invioláveis',
  );

  const promoKept = curated.candidates.find(
    (c) => c.record.id === strongCuratedPromo.id,
  );
  assert(Boolean(promoKept), 'item de fonte sólida acima do corte ainda pode permanecer com penalidade');
  assert(
    (promoKept!.scoreBreakdown.semanticAdjustment ?? 0) <= -10,
    'item promocional sofre penalidade negativa forte mesmo com contexto alto',
  );

  // Teste direto de fuseSemanticScoreBreakdown para hollow
  const baseHollow = scoreCuratedCandidate(
    openPost,
    classifyRecordThemes(openPost).matches,
    REFERENCE_DATE,
  );
  const hollowAssessment: SemanticItemAssessment = {
    id: openPost.id,
    themeIds: ['ciencia-tecnologia'],
    semanticContextScore: 6,
    depthQualityScore: 2,
    superficialityFlag: 'hollow',
    editorialSummary: 'Resumo genérico sem desenvolvimento argumentativo.',
  };
  const hollowFusion = fuseSemanticScoreBreakdown(
    openPost,
    baseHollow,
    hollowAssessment,
  );
  assert(hollowFusion.rejectedBySuperficiality, 'hollow com baixa profundidade rejeitado');
  assert(hollowFusion.breakdown.total < baseHollow.total, 'total reduzido pela penalidade');
});

test('26. Etapa 2E-1: Justificativa híbrida e compatibilidade retroativa com atlas.explore.cache.v1 e atlas.explore.v1', () => {
  const olBook = normalizeOpenLibraryJson({
    docs: [
      {
        key: '/works/OL888W',
        title: 'Ética, memória e cultura política no Brasil',
        author_name: ['Marina Vasconcelos'],
        first_publish_year: 2017,
        subject: ['Ética', 'História', 'Política'],
        language: ['por'],
        publisher: ['Editora Unesp'],
        edition_count: 3,
      },
    ],
  }).records[0];

  const themes = classifyRecordThemes(olBook).matches;
  const baseline = scoreCuratedCandidate(olBook, themes, REFERENCE_DATE);

  // Fallback para buildTransparentEditorialNote quando não há avaliação semântica
  const fallbackNote = buildHybridEditorialNote(olBook, themes, baseline);
  assertEqual(
    fallbackNote,
    buildTransparentEditorialNote(olBook, themes, baseline),
    'sem avaliação semântica retorna buildTransparentEditorialNote exato',
  );

  // Composição híbrida preserva limitações explícitas do registro catalográfico
  const validSemantic: SemanticItemAssessment = {
    id: olBook.id,
    themeIds: ['filosofia-pensamento', 'sociedade-politica'],
    semanticContextScore: 8,
    depthQualityScore: 7,
    superficialityFlag: 'none',
    editorialSummary:
      'Obra em português catalogada nos eixos de ética, história e cultura política.',
  };
  const fused = fuseSemanticScoreBreakdown(olBook, baseline, validSemantic);
  const hybridNote = buildHybridEditorialNote(
    olBook,
    themes,
    fused.breakdown,
    validSemantic,
  );
  assert(hybridNote.includes('Leitura editorial:'), 'inclui leitura semântica');
  assert(hybridNote.includes('Contribuição intelectual:'), 'inclui contribuição intelectual');
  assert(hybridNote.includes('Limitação registrada nos metadados:'), 'preserva limitação real de livro sem sinopse');
  assert(hybridNote.includes('Seleção híbrida (regras + análise semântica'), 'explicita proveniência híbrida');
  assert(
    !/imperd[ií]vel|obra-prima|curadoria humana/i.test(hybridNote),
    'não inventa elogios nem alega curadoria humana',
  );

  // Compatibilidade retroativa de dados antigos no localStorage (sem curationMethod)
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
    clear: () => mem.clear(),
  };

  try {
    mem.set(
      'atlas.explore.cache.v1',
      JSON.stringify({
        version: 1,
        updatedAt: '2026-11-01T10:00:00.000Z',
        items: [
          {
            id: 'sync:aeon-essays:legacy-1',
            type: 'artigo',
            themeIds: ['filosofia-pensamento'],
            title: 'Ensaio Legado Sem Campo Novo',
            description: 'Registro antigo salvo antes da Etapa 2E-1.',
            editorialNote: 'Nota antiga por regras.',
            source: 'Aeon',
            url: 'https://aeon.co/essays/legacy-1',
            createdAt: '2026-11-01T10:00:00.000Z',
            status: 'real',
            origin: 'synced',
            syncMeta: {
              provider: 'aeon-essays',
              externalId: 'legacy-1',
              canonicalUrl: 'https://aeon.co/essays/legacy-1',
              dedupeKey: 'aeon-essays:legacy-1',
              relevanceScore: 81,
              lastSyncedAt: '2026-11-01T10:00:00.000Z',
              availability: 'active',
            },
          },
        ],
        weeklyBook: null,
      }),
    );

    const loadedLegacy = loadExploreSyncCache();
    assertEqual(loadedLegacy.items.length, 1, 'item legado carregado com sucesso');
    assertEqual(loadedLegacy.items[0].syncMeta?.relevanceScore, 81, 'score legado preservado');
    assertEqual(
      loadedLegacy.items[0].syncMeta?.curationMethod,
      undefined,
      'campo novo opcional permanece ausente sem quebrar dados antigos',
    );

    // Salva novo item com proveniência rules+semantic e confirma persistência
    saveExploreSyncCache({
      ...loadedLegacy,
      items: [
        ...loadedLegacy.items,
        {
          id: 'sync:aeon-essays:new-2e',
          type: 'artigo',
          themeIds: ['filosofia-pensamento'],
          title: 'Ensaio Híbrido 2E-1',
          description: 'Registro com metadados semânticos opcionais.',
          editorialNote: 'Nota híbrida.',
          source: 'Aeon',
          url: 'https://aeon.co/essays/new-2e',
          createdAt: '2026-12-09T10:00:00.000Z',
          status: 'real',
          origin: 'synced',
          syncMeta: {
            provider: 'aeon-essays',
            externalId: 'new-2e',
            canonicalUrl: 'https://aeon.co/essays/new-2e',
            dedupeKey: 'aeon-essays:new-2e',
            relevanceScore: 88,
            lastSyncedAt: '2026-12-09T10:00:00.000Z',
            availability: 'active',
            curationMethod: 'rules+semantic',
            baselineScore: 76,
            semanticAdjustment: 12,
          },
        },
      ],
    });
    const reloadedMixed = loadExploreSyncCache();
    assertEqual(reloadedMixed.items.length, 2, 'legado e novo coexistem no cache');
    assertEqual(
      reloadedMixed.items[1].syncMeta?.curationMethod,
      'rules+semantic',
      'curationMethod preservado após reload',
    );
    assertEqual(
      reloadedMixed.items[1].syncMeta?.baselineScore,
      76,
      'baselineScore preservado após reload',
    );
    assertEqual(
      reloadedMixed.items[1].syncMeta?.semanticAdjustment,
      12,
      'semanticAdjustment preservado após reload',
    );
  } finally {
    if (prevLS === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevLS;
    }
  }
});

async function main() {
  let passed = 0;
  for (const t of tests) {
    await t.fn();
    passed += 1;
    console.log(`PASS: ${t.name}`);
  }
  console.log(`ALL_STAGE2B_TESTS_PASSED (${passed}/${tests.length})`);
}

await main();
