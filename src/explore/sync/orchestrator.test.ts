import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildActivitySummary,
  loadActivityLog,
} from '../../activity/storage';
import { DEFAULT_CATS, save as saveAtlasData } from '../../storage';
import type { Note } from '../../types';
import { ExploreCard } from '../ExploreCard';
import { ExploreDetailModal } from '../ExploreDetailModal';
import { ExplorePage } from '../ExplorePage';
import { WeeklyBookSpotlight } from '../WeeklyBookSpotlight';
import { DEMO_WEEKLY_BOOK, SECTION_TO_TYPE } from '../data';
import { exploreItemToNote } from '../libraryBridge';
import {
  buildAllKnownExploreItems,
  loadExploreStore,
  loadExploreSyncCache,
  mergeDisplayExploreItems,
  resolveItemOrigin,
  saveExploreStore,
  saveExploreSyncCache,
} from '../storage';
import type { ExploreItem, ExploreStore, ExploreSyncedCache } from '../types';
import {
  getSyncCooldownRemainingMs,
  loadExploreSyncCooldownState,
  resetSyncOrchestratorForTests,
  rotateWeeklyBookRecommendation,
  runOnDemandExploreSync,
} from './index';
import type { ExploreSyncProgress, FetchLike } from './types';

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

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

function withMockLocalStorage(fn: () => void | Promise<void>): Promise<void> {
  const prev = (globalThis as Record<string, unknown>).localStorage;
  const mem = createMemoryStorage();
  (globalThis as Record<string, unknown>).localStorage = mem;
  resetSyncOrchestratorForTests();
  return Promise.resolve(fn()).finally(() => {
    resetSyncOrchestratorForTests();
    if (prev === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prev;
    }
  });
}

function makeMockFetch({
  failSources = new Set<string>(),
  delayBySource = new Map<string, number>(),
  callLog = [] as string[],
  customBookTitle = 'A Era da Atenção Lenta',
}: {
  failSources?: Set<string>;
  delayBySource?: Map<string, number>;
  callLog?: string[];
  customBookTitle?: string;
} = {}): FetchLike {
  return async (url: string) => {
    const matchSource = (): string => {
      if (url.includes('rss.dw.com')) return 'dw-brasil';
      if (url.includes('agenciabrasil')) return 'agencia-brasil';
      if (url.includes('spaceflightnewsapi')) return 'spaceflight-news';
      if (url.includes('aeon.co')) return 'aeon-essays';
      if (url.includes('quantamagazine')) return 'quanta-magazine';
      if (url.includes('dev.to')) return 'dev-to';
      if (url.includes('crossref.org')) return 'crossref';
      if (url.includes('pt.wikipedia.org')) return 'wikipedia-pt';
      if (url.includes('itunes.apple.com')) return 'apple-podcasts';
      if (url.includes('archive.org')) return 'internet-archive';
      if (url.includes('commons.wikimedia.org')) return 'wikimedia-commons';
      if (url.includes('openlibrary.org')) return 'open-library';
      return 'unknown';
    };

    const sid = matchSource();
    callLog.push(sid);
    const delay = delayBySource.get(sid) ?? 0;
    if (delay > 0) {
      await new Promise((r) => setTimeout(r, delay));
    }

    if (failSources.has(sid)) {
      return new Response('Upstream error', { status: 503 });
    }

    const nowDate = 'Thu, 08 Dec 2026 10:00:00 GMT';
    switch (sid) {
      case 'dw-brasil':
        return new Response(
          `<?xml version="1.0"?><rss><channel><item><title>União Europeia amplia acordo internacional sobre ciência e energia solar</title><link>https://www.dw.com/pt-br/energia-solar/a-101</link><description>Tratado diplomático envolve pesquisa científica, economia global e políticas públicas ambientais.</description><pubDate>${nowDate}</pubDate><category>Mundo</category></item></channel></rss>`,
          { status: 200 },
        );
      case 'agencia-brasil':
        return new Response(
          `<?xml version="1.0"?><rss><channel><item><title>Universidades ampliam pesquisa em psicologia cognitiva e educação pública</title><link>https://agenciabrasil.ebc.com.br/educacao/pesquisa-cognitiva</link><description>Estudo sobre saúde mental, aprendizado e políticas públicas de educação nas redes municipais.</description><pubDate>${nowDate}</pubDate><category>Educação</category></item></channel></rss>`,
          { status: 200 },
        );
      case 'spaceflight-news':
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 501,
                title: 'New telescope mission studies physics of exoplanet atmospheres',
                summary:
                  'Astrophysics research spacecraft observes infrared chemistry across distant planetary orbits.',
                url: 'https://spacenews.com/exoplanet-501',
                news_site: 'SpaceNews',
                published_at: '2026-12-08T09:00:00Z',
                authors: [{ name: 'Jeff Foust' }],
              },
            ],
          }),
          { status: 200 },
        );
      case 'aeon-essays':
        return new Response(
          `<?xml version="1.0"?><rss><channel><item><title>Why stoic philosophy still shapes modern ethics</title><link>https://aeon.co/essays/stoic-ethics</link><description>An inquiry into moral philosophy, epistemic humility and practical wisdom in everyday thought.</description><pubDate>${nowDate}</pubDate></item></channel></rss>`,
          { status: 200 },
        );
      case 'quanta-magazine':
        return new Response(
          `<?xml version="1.0"?><rss><channel><item><title>Mathematics of neural learning and biological computation</title><link>https://www.quantamagazine.org/math-neural-1</link><description>Scientists explore algorithmic geometry, biology and computing principles inside adaptive systems.</description><pubDate>${nowDate}</pubDate></item></channel></rss>`,
          { status: 200 },
        );
      case 'dev-to':
        return new Response(
          JSON.stringify([
            {
              id: 701,
              title: 'Open source software tools for personal research archives',
              description:
                'How TypeScript algorithms and local-first software support calm digital engineering workflows.',
              url: 'https://dev.to/example/calm-archives',
              published_at: '2026-12-07T12:00:00Z',
              tag_list: ['typescript', 'software', 'opensource'],
              user: { name: 'Ana Dev' },
            },
          ]),
          { status: 200 },
        );
      case 'crossref':
        return new Response(
          JSON.stringify({
            message: {
              items: [
                {
                  DOI: '10.1000/atlas-psych-1',
                  title: ['Cognitive psychology and working memory consolidation'],
                  abstract:
                    '<jats:p>Experimental psychology paper studying attention, sleep and long-term memory learning.</jats:p>',
                  URL: 'https://doi.org/10.1000/atlas-psych-1',
                  'container-title': ['Journal of Memory Research'],
                  author: [{ given: 'Clara', family: 'Mendes' }],
                  published: { 'date-parts': [[2026, 11, 15]] },
                },
              ],
            },
          }),
          { status: 200 },
        );
      case 'wikipedia-pt':
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '99': {
                  pageid: 99,
                  title: 'História da filosofia antiga',
                  extract:
                    'A história da filosofia antiga analisa Sócrates, Platão, Aristóteles e a ética clássica.',
                  fullurl: 'https://pt.wikipedia.org/wiki/Hist%C3%B3ria_da_filosofia_antiga',
                  touched: '2026-12-01T00:00:00Z',
                },
              },
            },
          }),
          { status: 200 },
        );
      case 'apple-podcasts':
        return new Response(
          JSON.stringify({
            results: [
              {
                trackId: 8801,
                trackName: 'Memória histórica e arquivos musicais',
                collectionName: 'Rádio Repertório',
                description:
                  'Episódio sobre história cultural, literatura brasileira e preservação de acervos sonoros.',
                trackViewUrl: 'https://podcasts.apple.com/br/podcast/id8801',
                releaseDate: '2026-12-06T08:00:00Z',
                genres: ['History', 'Culture'],
              },
            ],
          }),
          { status: 200 },
        );
      case 'internet-archive':
        return new Response(
          JSON.stringify({
            response: {
              docs: [
                {
                  identifier: 'urban-history-doc',
                  title: 'Architecture and Urban History Documentary',
                  description:
                    'Historical documentary examining museum archives, architecture and civic culture across centuries.',
                  creator: 'Civic Film Archive',
                  year: 1998,
                  subject: ['history', 'architecture', 'documentary'],
                },
              ],
            },
          }),
          { status: 200 },
        );
      case 'wikimedia-commons':
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '301': {
                  pageid: 301,
                  title: 'File:Solar_astronomy_observatory_film.webm',
                  fullurl:
                    'https://commons.wikimedia.org/wiki/File:Solar_astronomy_observatory_film.webm',
                  touched: '2026-11-20T00:00:00Z',
                  imageinfo: [
                    {
                      mime: 'video/webm',
                      extmetadata: {
                        ImageDescription: {
                          value:
                            'Open science documentary showing solar telescope physics and astronomy research.',
                        },
                        Categories: { value: 'Astronomy|Science|Documentary' },
                        Artist: { value: 'Observatory Media' },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200 },
        );
      case 'open-library':
        return new Response(
          JSON.stringify({
            docs: [
              {
                key: '/works/OL2026W',
                title: customBookTitle,
                author_name: ['Helena Ribeiro'],
                first_publish_year: 2021,
                first_sentence:
                  'Investigação sobre filosofia do pensamento, atenção humana e história dos livros pessoais.',
                subject: ['Philosophy', 'Psychology', 'Literature'],
                language: ['por'],
                publisher: ['Editora Atlas Acadêmico'],
                edition_count: 3,
              },
            ],
          }),
          { status: 200 },
        );
      default:
        return new Response('Not found', { status: 404 });
    }
  };
}

const tests: Array<{ name: string; fn: () => Promise<void> | void }> = [];
function test(name: string, fn: () => Promise<void> | void): void {
  tests.push({ name, fn });
}

test('1 & 2. Sincronização manual, fases separadas (Open Library sem bloquear) e bloqueio de cliques simultâneos', async () => {
  await withMockLocalStorage(async () => {
    const events: ExploreSyncProgress[] = [];
    const callLog: string[] = [];
    const fetchImpl = makeMockFetch({
      delayBySource: new Map([
        ['dw-brasil', 10],
        ['open-library', 80],
      ]),
      callLog,
    });

    const p1 = runOnDemandExploreSync({
      fetchImpl,
      cooldownMs: 45_000,
      onProgress: (prog) => events.push(prog),
    });

    // Clique simultâneo imediatamente enquanto p1 está em voo
    const p2 = await runOnDemandExploreSync({
      fetchImpl,
      cooldownMs: 45_000,
    });
    assertEqual(
      p2.status,
      'already_in_progress',
      'segundo clique simultâneo bloqueado',
    );

    const res = await p1;
    assertEqual(res.status, 'success', 'sincronização completa com sucesso');
    assertEqual(callLog.length, 12, 'apenas 1 chamada por fonte (sem duplicar)');
    assert(
      events.some((e) => e.phase === 'fast_ready') &&
        events.some((e) => e.phase === 'completed'),
      'emitiu fase intermediária antes da conclusão do Open Library',
    );
    const fastIdx = events.findIndex((e) => e.phase === 'fast_ready');
    const compIdx = events.findIndex((e) => e.phase === 'completed');
    assert(fastIdx < compIdx, 'fast_ready ocorreu antes de completed');
    assert(res.cache.weeklyBook !== null, 'weeklyBook populado após Open Library');
    assertEqual(
      res.cache.weeklyBook?.title,
      'A Era da Atenção Lenta',
      'título esperado no weeklyBook',
    );
  });
});

test('3. Respeito ao cooldown configurado e atualização de horário', async () => {
  await withMockLocalStorage(async () => {
    const callLog: string[] = [];
    const fetchImpl = makeMockFetch({ callLog });
    const t0 = Date.parse('2026-12-09T10:00:00.000Z');

    const r1 = await runOnDemandExploreSync({
      fetchImpl,
      cooldownMs: 45_000,
      now: t0,
    });
    assertEqual(r1.status, 'success', 'primeira sincronização ok');
    assert(Boolean(r1.updatedAt), 'updatedAt preenchido');
    assertEqual(
      loadExploreSyncCooldownState().lastSuccessAt,
      r1.updatedAt,
      'horário salvo no estado de cooldown',
    );

    // Tentativa após 10s -> bloqueada pelo cooldown
    const r2 = await runOnDemandExploreSync({
      fetchImpl,
      cooldownMs: 45_000,
      now: t0 + 10_000,
    });
    assertEqual(r2.status, 'cooldown', 'bloqueado dentro do cooldown');
    assertEqual(r2.cooldownRemainingMs, 35_000, 'restante exato do cooldown');
    assertEqual(
      getSyncCooldownRemainingMs(45_000, t0 + 10_000),
      35_000,
      'helper getSyncCooldownRemainingMs consistente',
    );
    assertEqual(callLog.length, 12, 'nenhuma requisição disparada durante cooldown');

    // Após expirar 45s -> liberado
    const r3 = await runOnDemandExploreSync({
      fetchImpl,
      cooldownMs: 45_000,
      now: t0 + 46_000,
    });
    assertEqual(r3.status, 'success', 'nova sincronização após cooldown');
    assertEqual(callLog.length, 24, 'executou novas requisições após cooldown');
  });
});

test('4. Falha parcial de uma fonte (Open Library) preserva resultados anteriores sem perder outras fontes', async () => {
  await withMockLocalStorage(async () => {
    const t0 = Date.parse('2026-12-09T10:00:00.000Z');
    const first = await runOnDemandExploreSync({
      fetchImpl: makeMockFetch({ customBookTitle: 'Livro Preservado da Open Library' }),
      cooldownMs: 1000,
      now: t0,
    });
    assertEqual(first.status, 'success', 'primeira sincronização completa');

    const second = await runOnDemandExploreSync({
      fetchImpl: makeMockFetch({ failSources: new Set(['open-library']) }),
      cooldownMs: 1000,
      now: t0 + 5000,
    });

    assertEqual(second.status, 'partial', 'status parcial quando 1 fonte falha');
    assertEqual(second.respondedSources.length, 11, '11 fontes responderam');
    assertEqual(second.failedSources.length, 1, '1 fonte falhou');
    assertEqual(second.failedSources[0].sourceId, 'open-library', 'falha identificada');
    assert(
      second.partialRetentionSources.includes('open-library'),
      'resultados anteriores da Open Library foram retidos',
    );
    assertEqual(
      second.cache.weeklyBook?.title,
      'Livro Preservado da Open Library',
      'weeklyBook anterior preservado quando Open Library falha',
    );
    assert(
      second.cache.items.some((i) => i.type === 'livro'),
      'livro anteriormente sincronizado continua no cache',
    );
  });
});

test('5. Falha total não apaga cache válido nem altera updatedAt', async () => {
  await withMockLocalStorage(async () => {
    const t0 = Date.parse('2026-12-09T10:00:00.000Z');
    const okRun = await runOnDemandExploreSync({
      fetchImpl: makeMockFetch(),
      cooldownMs: 1000,
      now: t0,
    });
    const prevCount = okRun.cache.items.length;
    const prevUpdatedAt = okRun.cache.updatedAt;
    assert(prevCount > 0, 'cache inicial populado');

    const allFail = new Set([
      'dw-brasil',
      'agencia-brasil',
      'spaceflight-news',
      'aeon-essays',
      'quanta-magazine',
      'dev-to',
      'crossref',
      'wikipedia-pt',
      'apple-podcasts',
      'internet-archive',
      'wikimedia-commons',
      'open-library',
    ]);
    const errRun = await runOnDemandExploreSync({
      fetchImpl: makeMockFetch({ failSources: allFail }),
      cooldownMs: 1000,
      now: t0 + 5000,
    });

    assertEqual(errRun.status, 'error', 'status error quando todas falham');
    assertEqual(errRun.persisted, false, 'não sobrescreve storage em falha total');
    const storedAfter = loadExploreSyncCache();
    assertEqual(storedAfter.items.length, prevCount, 'itens em cache preservados');
    assertEqual(storedAfter.updatedAt, prevUpdatedAt, 'updatedAt preservado');
  });
});

test('6 & 7. Salvamento em pastas, conversão para Library, vínculos exploreRefs, preservação após recarga e zero atividade indevida na Home', async () => {
  await withMockLocalStorage(async () => {
    const manualItem: ExploreItem = {
      id: 'manual-keep-1',
      type: 'artigo',
      themeIds: ['filosofia-pensamento'],
      title: 'Anotação manual preservada',
      description: 'Referência cadastrada manualmente pelo usuário.',
      editorialNote: 'Nota própria',
      source: 'Caderno Pessoal',
      url: 'https://caderno.exemplo.org/nota-1',
      createdAt: '2026-12-01T08:00:00.000Z',
      status: 'real',
      origin: 'manual',
    };

    const initialStore: ExploreStore = {
      version: 1,
      items: [manualItem],
      savedIds: [],
      folders: [
        { id: 'fld-pesquisa', name: 'Pesquisa', createdAt: '2026-12-01T08:00:00.000Z' },
      ],
      savedEntries: [],
      weeklyBooks: [],
      preservedSnapshots: {},
    };
    saveExploreStore(initialStore);
    saveAtlasData({
      notes: [],
      cats: DEFAULT_CATS,
      settings: { name: 'Ana', sort: 'updated', view: 'grid' },
    });

    const t0 = Date.parse('2026-12-09T10:00:00.000Z');
    const sync1 = await runOnDemandExploreSync({
      fetchImpl: makeMockFetch({ customBookTitle: 'Livro Sincronizado v1' }),
      cooldownMs: 1000,
      now: t0,
    });
    assertEqual(sync1.status, 'success', 'primeira sincronização');

    const syncedEssay = sync1.cache.items.find((i) => i.syncMeta?.provider === 'aeon-essays')!;
    const syncedBook = sync1.cache.items.find((i) => i.syncMeta?.provider === 'open-library')!;
    assert(Boolean(syncedEssay) && Boolean(syncedBook), 'itens sincronizados encontrados');

    // Salvar item sincronizado em pasta e converter livro para Library + vincular exploreRefs
    const convertedNote: Note = exploreItemToNote(syncedBook, DEFAULT_CATS);
    convertedNote.exploreRefs = [syncedEssay.id];
    saveAtlasData({
      notes: [convertedNote],
      cats: DEFAULT_CATS,
      settings: { name: 'Ana', sort: 'updated', view: 'grid' },
    });

    const storeWithCollection: ExploreStore = {
      ...loadExploreStore(),
      savedIds: [syncedEssay.id],
      savedEntries: [
        {
          itemId: syncedEssay.id,
          folderId: 'fld-pesquisa',
          savedAt: '2026-12-09T10:05:00.000Z',
        },
      ],
    };
    saveExploreStore(storeWithCollection);

    // Verificar que sincronização NÃO gerou atividade manual na Home
    assertEqual(
      loadActivityLog().length,
      0,
      'sincronização não cria eventos em atlas.activity.v1',
    );
    const homeSummaryWithSyncedOnly = buildActivitySummary({
      notes: [],
      exploreItems: sync1.cache.items,
      weeklyBooks: sync1.cache.weeklyBook ? [sync1.cache.weeklyBook] : [],
      events: loadActivityLog(),
      today: new Date('2026-12-09T12:00:00.000Z'),
    });
    assertEqual(
      homeSummaryWithSyncedOnly.totalLast12Months,
      0,
      'buildActivitySummary não contabiliza itens sincronizados nem weeklyBook sincronizado',
    );

    // Nova sincronização onde aeon-essays muda de artigo (rotacionando o anterior para fora do cache)
    const rotatedFetch: FetchLike = async (url, init) => {
      if (url.includes('aeon.co')) {
        return new Response(
          `<?xml version="1.0"?><rss><channel><item><title>Epistemology of memory in digital libraries</title><link>https://aeon.co/essays/new-epistemology</link><description>Philosophy essay on knowledge preservation, attention and memory over centuries.</description><pubDate>Tue, 09 Dec 2026 11:00:00 GMT</pubDate></item></channel></rss>`,
          { status: 200 },
        );
      }
      return makeMockFetch({ customBookTitle: 'Livro Sincronizado v2' })(url, init);
    };

    const sync2 = await runOnDemandExploreSync({
      fetchImpl: rotatedFetch,
      cooldownMs: 1000,
      now: t0 + 5000,
    });
    assertEqual(sync2.status, 'success', 'segunda sincronização');
    assert(
      sync2.preservedSnapshotIds.includes(syncedEssay.id),
      'snapshot do ensaio antigo vinculado/salvo foi preservado na rotação',
    );

    // Simular recarga completa do storage
    const reloadedStore = loadExploreStore();
    const reloadedCache = loadExploreSyncCache();
    const knownPool = buildAllKnownExploreItems(reloadedStore, reloadedCache);
    const mergedDisplay = mergeDisplayExploreItems(
      reloadedStore.items,
      reloadedCache.items,
    );

    assert(
      reloadedStore.items.some((i) => i.id === 'manual-keep-1'),
      'item manual preservado após recarga',
    );
    assertEqual(
      reloadedStore.savedEntries[0].folderId,
      'fld-pesquisa',
      'pasta salva preservada após recarga',
    );
    assert(
      knownPool.some((i) => i.id === syncedEssay.id),
      'item antigo vinculado via exploreRefs permanece acessível via preservedSnapshots',
    );
    assert(
      mergedDisplay.some((i) => i.id === 'manual-keep-1') &&
        mergedDisplay.some((i) => i.origin === 'synced'),
      'mescla manual + synced consistente após recarga',
    );
  });
});

test('8. Livro da semana manual nunca é sobrescrito pelo weeklyBook sincronizado e renderização SSR valida 3 origens e proteções', async () => {
  await withMockLocalStorage(async () => {
    const manualStore: ExploreStore = {
      version: 1,
      items: [
        {
          id: 'manual-ui-1',
          type: 'artigo',
          themeIds: ['arte-literatura'],
          title: 'Item Manual Visível',
          description: 'Descrição real cadastrada manualmente para renderização.',
          editorialNote: 'Justificativa manual',
          source: 'Caderno Pessoal',
          url: 'https://exemplo.org/manual-ui',
          createdAt: '2026-12-01T10:00:00.000Z',
          status: 'real',
          origin: 'manual',
        },
      ],
      savedIds: [],
      folders: [],
      savedEntries: [],
      weeklyBooks: [
        {
          id: 'wb-manual-1',
          title: 'Livro Manual Protegido',
          author: 'Autora Real',
          themeIds: ['filosofia-pensamento'],
          summary: 'Recomendação manual do livro da semana.',
          editorialNote: 'Escolhido manualmente pelo usuário.',
          source: 'Biblioteca Pessoal',
          createdAt: '2026-12-01T10:00:00.000Z',
          status: 'real',
          origin: 'manual',
        },
      ],
      preservedSnapshots: {},
    };
    saveExploreStore(manualStore);

    const syncedCache: ExploreSyncedCache = {
      version: 1,
      items: [
        {
          id: 'sync:aeon-essays:stoic',
          type: 'artigo',
          themeIds: ['filosofia-pensamento'],
          title: 'Ensaio Sincronizado Visível',
          description: 'Ensaio real sincronizado para validação da separação visual.',
          editorialNote: 'Classificação automática por regras no Atlas.',
          source: 'Aeon',
          url: 'https://aeon.co/essays/stoic-vis',
          createdAt: '2026-12-09T10:00:00.000Z',
          status: 'real',
          origin: 'synced',
          syncMeta: {
            provider: 'aeon-essays',
            externalId: 'stoic',
            canonicalUrl: 'https://aeon.co/essays/stoic-vis',
            dedupeKey: 'aeon-essays:stoic',
            relevanceScore: 85,
            lastSyncedAt: '2026-12-09T10:00:00.000Z',
            availability: 'active',
          },
        },
      ],
      weeklyBook: {
        id: 'sync:open-library:OL1W',
        title: 'Livro Sincronizado Cache',
        author: 'Autor Sincronizado',
        themeIds: ['filosofia-pensamento'],
        summary: 'Livro sincronizado no cache.',
        editorialNote: 'Nota automática.',
        source: 'Open Library',
        createdAt: '2026-12-09T10:00:00.000Z',
        status: 'real',
        origin: 'synced',
      },
      updatedAt: '2026-12-09T10:00:00.000Z',
    };
    saveExploreSyncCache(syncedCache);

    assertEqual(resolveItemOrigin(DEMO_WEEKLY_BOOK), 'demo', 'origem demo correta');
    assertEqual(
      resolveItemOrigin(syncedCache.weeklyBook!),
      'synced',
      'origem synced correta',
    );

    const pageHtml = renderToStaticMarkup(
      React.createElement(ExplorePage, {
        notes: [],
        onAddToLibrary: (item) => ({
          note: exploreItemToNote(item, DEFAULT_CATS),
          created: true,
        }),
      }),
    );

    assert(pageHtml.includes('Atualizar conteúdos'), 'botão Atualizar conteúdos presente');
    assert(
      pageHtml.includes('Conteúdos cadastrados por você') &&
        pageHtml.includes('Curadoria sincronizada') &&
        pageHtml.includes('Exemplos demonstrativos (ilustrativos)'),
      'separação visual clara entre as três origens no DOM renderizado',
    );
    assert(
      pageHtml.includes('Item Manual Visível') &&
        pageHtml.includes('Ensaio Sincronizado Visível'),
      'itens manuais e sincronizados renderizados nas respectivas seções',
    );
    assert(
      pageHtml.includes('Livro Manual Protegido') &&
        !pageHtml.includes('Livro Sincronizado Cache'),
      'livro manual da semana protegido contra sobrescrita pelo cache sincronizado',
    );

    // Demo WeeklyBookSpotlight nunca aparece como Curadoria sincronizada
    const demoSpotlightHtml = renderToStaticMarkup(
      React.createElement(WeeklyBookSpotlight, {
        book: DEMO_WEEKLY_BOOK,
        historyCount: 0,
        saved: false,
        folders: [],
        currentFolderId: null,
        onOpenSaveModal: () => {},
        onMoveFolder: () => {},
        onSelectTheme: () => {},
        onOpenForm: () => {},
        onOpenHistory: () => {},
      }),
    );
    assert(
      demoSpotlightHtml.includes('Exemplo demonstrativo') &&
        !demoSpotlightHtml.includes('Curadoria sincronizada'),
      'livro demo claramente rotulado como demonstrativo',
    );

    // ExploreDetailModal nunca exibe Editar/Excluir para itens sincronizados
    const syncedModalHtml = renderToStaticMarkup(
      React.createElement(ExploreDetailModal, {
        item: syncedCache.items[0],
        saved: false,
        folders: [],
        currentFolderId: null,
        onOpenSaveModal: () => {},
        onMoveFolder: () => {},
        onRemoveFromCollection: () => {},
        onEditContent: () => {},
        onDeleteContent: () => {},
        onClose: () => {},
      }),
    );
    assert(
      !syncedModalHtml.includes('>Editar<') &&
        !syncedModalHtml.includes('Excluir conteúdo'),
      'modal bloqueia Editar e Excluir para itens sincronizados',
    );

    // ExploreCard distingue origem corretamente
    const cardHtml = renderToStaticMarkup(
      React.createElement(ExploreCard, {
        item: syncedCache.items[0],
        saved: false,
        onOpen: () => {},
        onToggleSave: () => {},
      }),
    );
    assert(cardHtml.includes('Curadoria sincronizada'), 'badge de origem no card');
  });
});

test('9. Etapa 2D: Compatibilidade com runOnDemandExploreSync filtrando ruído e preservando metadados enriquecidos da Open Library', async () => {
  await withMockLocalStorage(async () => {
    const customFetch: FetchLike = async (url, init) => {
      if (url.includes('dev.to')) {
        return new Response(
          JSON.stringify([
            {
              id: 7771,
              title: 'Top 10 shocking coding hacks you wont believe!!!',
              description: 'Subscribe now #code #ai #tips #viral',
              url: 'https://dev.to/spam/top-10-hacks',
              published_at: '2026-12-08T10:00:00Z',
              tag_list: ['ai', 'programming'],
              user: { name: 'Clickbait Bot' },
            },
            {
              id: 7772,
              title: 'Epistemology of open scientific software archives',
              description:
                'Detailed essay investigating empirical research workflows, documentation standards and history of scientific computing.',
              url: 'https://dev.to/research/epistemology-archives',
              published_at: '2026-12-08T10:00:00Z',
              tag_list: ['science', 'opensource', 'history'],
              user: { name: 'Marina Silva' },
            },
          ]),
          { status: 200 },
        );
      }
      return makeMockFetch({ customBookTitle: 'Filosofia da Atenção Contemporânea' })(
        url,
        init,
      );
    };

    const res = await runOnDemandExploreSync({
      fetchImpl: customFetch,
      cooldownMs: 1000,
      now: Date.parse('2026-12-09T12:00:00.000Z'),
    });

    assertEqual(res.status, 'success', 'sincronização 2D concluída com sucesso');
    assert(
      !res.cache.items.some((i) => i.title.includes('Top 10 shocking')),
      'clickbait descartado pela curadoria na sincronização sob demanda',
    );
    assert(
      res.cache.items.some((i) =>
        i.title.includes('Epistemology of open scientific software archives'),
      ),
      'artigo analítico mantido',
    );
    assertEqual(
      res.cache.weeklyBook?.coverEdition,
      '1ª pub. 2021 · 3 edições · Editora Atlas Acadêmico',
      'coverEdition enriquecido preservado no weeklyBook sincronizado',
    );
  });
});

test('10. Integração completa de livros: aba Livros, destaque automático com capa/metadados, falha ou vazio Open Library, não-duplicação e preservação', async () => {
  await withMockLocalStorage(async () => {
    const manualBook: ExploreItem = {
      id: 'manual-book-keep-1',
      type: 'livro',
      themeIds: ['arte-literatura'],
      title: 'Livro Manual Preservado',
      description: 'Obra cadastrada manualmente pelo usuário na biblioteca pessoal.',
      editorialNote: 'Anotação pessoal',
      source: 'Estante Pessoal',
      author: 'Machado de Assis',
      publisher: 'Garnier',
      language: 'pt',
      url: 'https://exemplo.org/livro-manual',
      createdAt: '2026-12-01T10:00:00.000Z',
      status: 'real',
      origin: 'manual',
    };

    const initialStore: ExploreStore = {
      version: 1,
      items: [manualBook],
      savedIds: [],
      folders: [{ id: 'fld-livros', name: 'Livros Lidos', createdAt: '2026-12-01T10:00:00.000Z' }],
      savedEntries: [],
      weeklyBooks: [],
      preservedSnapshots: {},
    };
    saveExploreStore(initialStore);
    saveAtlasData({
      notes: [],
      cats: DEFAULT_CATS,
      settings: { name: 'Ana', sort: 'updated', view: 'grid' },
    });

    const bookFetchWithCover: FetchLike = async (url, init) => {
      if (url.includes('openlibrary.org')) {
        return new Response(
          JSON.stringify({
            docs: [
              {
                key: '/works/OL3001W',
                title: 'Pensamento Crítico e História Cultural',
                author_name: ['Marina Vasconcelos'],
                first_publish_year: 2021,
                first_sentence:
                  'Análise histórica e filosófica sobre leitura atenta, cultura intelectual e sociedade.',
                subject: ['Philosophy', 'History', 'Culture'],
                language: ['por'],
                publisher: ['Editora Unesp'],
                edition_count: 5,
                cover_i: 8451234,
              },
              {
                key: '/works/OL3002W',
                title: 'Manual de receitas práticas',
                author_name: ['Autor Fora do Escopo'],
                first_publish_year: 2023,
                language: ['por'],
                publisher: ['Editora Qualquer'],
              },
            ],
          }),
          { status: 200 },
        );
      }
      return makeMockFetch()(url, init);
    };

    const t1 = Date.parse('2026-12-09T12:00:00.000Z');
    const sync1 = await runOnDemandExploreSync({
      fetchImpl: bookFetchWithCover,
      cooldownMs: 1000,
      now: t1,
    });
    assertEqual(sync1.status, 'success', 'sincronização inicial com livros bem-sucedida');

    const syncedBooks = sync1.cache.items.filter((i) => i.type === SECTION_TO_TYPE.books);
    assertEqual(syncedBooks.length, 1, 'apenas livro aprovado aparece no catálogo sincronizado');
    assert(
      !sync1.cache.items.some((i) => i.title.includes('Manual de receitas')),
      'livro reprovado não entra no catálogo',
    );

    const curatedBook = syncedBooks[0];
    assertEqual(curatedBook.author, 'Marina Vasconcelos', 'autoria do livro preservada');
    assertEqual(curatedBook.publisher, 'Editora Unesp', 'editora do livro preservada');
    assertEqual(curatedBook.language, 'pt', 'idioma do livro preservado');
    assertEqual(
      curatedBook.coverUrl,
      'https://covers.openlibrary.org/b/id/8451234-M.jpg',
      'capa do livro preservada',
    );
    assertEqual(
      sync1.cache.weeklyBook?.title,
      'Pensamento Crítico e História Cultural',
      'destaque da semana selecionado automaticamente dos livros curados',
    );
    assertEqual(
      sync1.cache.weeklyBook?.coverUrl,
      'https://covers.openlibrary.org/b/id/8451234-M.jpg',
      'capa preservada no weeklyBook',
    );

    // Sincronização repetida com os mesmos dados não duplica livros
    const syncRepeat = await runOnDemandExploreSync({
      fetchImpl: bookFetchWithCover,
      cooldownMs: 1000,
      now: t1 + 5000,
    });
    assertEqual(
      syncRepeat.cache.items.filter((i) => i.type === 'livro').length,
      1,
      'sincronização repetida não duplica livro sincronizado',
    );

    // Renderização SSR do WeeklyBookSpotlight, ExploreCard, ExploreDetailModal e ExplorePage
    const pageHtml = renderToStaticMarkup(
      React.createElement(ExplorePage, {
        notes: [],
        onAddToLibrary: (item) => ({
          note: exploreItemToNote(item, DEFAULT_CATS),
          created: true,
        }),
      }),
    );
    assert(
      pageHtml.includes('class="btn ex-sync-btn"') &&
        pageHtml.includes('Atualizar conteúdos') &&
        pageHtml.includes('Atualizar recomendação') &&
        pageHtml.includes('Pensamento Crítico e História Cultural') &&
        pageHtml.includes('Definir livro manualmente') &&
        pageHtml.includes('Opções') &&
        !pageHtml.includes('Atualizar destaque'),
      'ExplorePage exibe Atualizar recomendação no topo do destaque e Atualizar conteúdos na curadoria sincronizada',
    );
    assert(
      pageHtml.includes('https://covers.openlibrary.org/b/id/8451234-M.jpg') &&
        pageHtml.includes('Editora Unesp'),
      'capa e editora renderizadas no destaque da semana',
    );
    assert(
      pageHtml.includes('Livro Manual Preservado'),
      'livro manual preservado junto ao catálogo sincronizado',
    );

    const cardHtml = renderToStaticMarkup(
      React.createElement(ExploreCard, {
        item: curatedBook,
        saved: false,
        onOpen: () => {},
        onToggleSave: () => {},
      }),
    );
    assert(
      cardHtml.includes('Editora Unesp') && cardHtml.includes('Português'),
      'card de livro exibe editora e idioma quando disponíveis',
    );

    const detailHtml = renderToStaticMarkup(
      React.createElement(ExploreDetailModal, {
        item: curatedBook,
        saved: false,
        folders: initialStore.folders,
        currentFolderId: null,
        onOpenSaveModal: () => {},
        onMoveFolder: () => {},
        onRemoveFromCollection: () => {},
        onClose: () => {},
      }),
    );
    assert(
      detailHtml.includes('Autoria') &&
        detailHtml.includes('Marina Vasconcelos') &&
        detailHtml.includes('Editora / Publicação') &&
        detailHtml.includes('Editora Unesp') &&
        detailHtml.includes('Edição') &&
        detailHtml.includes('Idioma'),
      'modal de detalhes exibe metadados bibliográficos do livro',
    );

    // Salvar em pasta, converter para Library e vincular exploreRefs
    const bookNote: Note = exploreItemToNote(curatedBook, DEFAULT_CATS);
    bookNote.exploreRefs = [curatedBook.id];
    saveAtlasData({
      notes: [bookNote],
      cats: DEFAULT_CATS,
      settings: { name: 'Ana', sort: 'updated', view: 'grid' },
    });
    saveExploreStore({
      ...loadExploreStore(),
      savedIds: [curatedBook.id],
      savedEntries: [
        {
          itemId: curatedBook.id,
          folderId: 'fld-livros',
          savedAt: '2026-12-09T12:10:00.000Z',
        },
      ],
    });

    // Falha da Open Library (503) preserva catálogo de livros e weeklyBook anteriores
    const syncOlFail = await runOnDemandExploreSync({
      fetchImpl: makeMockFetch({ failSources: new Set(['open-library']) }),
      cooldownMs: 1000,
      now: t1 + 10000,
    });
    assertEqual(syncOlFail.status, 'partial', 'falha da Open Library retorna partial sem derrubar outras fontes');
    assert(
      syncOlFail.cache.items.some((i) => i.id === curatedBook.id),
      'livro anterior mantido quando Open Library falha',
    );
    assertEqual(
      syncOlFail.cache.weeklyBook?.id,
      sync1.cache.weeklyBook?.id,
      'destaque da semana preservado quando Open Library falha',
    );

    // Resposta 200 OK da Open Library sem livros aprovados também preserva weeklyBook e snapshot do livro salvo/vinculado
    const syncOlEmpty: FetchLike = async (url, init) => {
      if (url.includes('openlibrary.org')) {
        return new Response(JSON.stringify({ docs: [] }), { status: 200 });
      }
      return makeMockFetch()(url, init);
    };
    const syncAfterEmpty = await runOnDemandExploreSync({
      fetchImpl: syncOlEmpty,
      cooldownMs: 1000,
      now: t1 + 15000,
    });
    assertEqual(
      syncAfterEmpty.cache.weeklyBook?.id,
      sync1.cache.weeklyBook?.id,
      'destaque da semana anterior preservado mesmo quando Open Library retorna 0 livros válidos',
    );
    assert(
      syncAfterEmpty.preservedSnapshotIds.includes(curatedBook.id),
      'snapshot do livro salvo/vinculado preservado quando Open Library não retorna mais o item',
    );

    const reloadedStore = loadExploreStore();
    const reloadedCache = loadExploreSyncCache();
    const knownPool = buildAllKnownExploreItems(reloadedStore, reloadedCache);
    assert(
      knownPool.some((i) => i.id === curatedBook.id),
      'livro vinculado a nota/pasta segue acessível via snapshot após recarga',
    );
    assertEqual(
      loadActivityLog().length,
      0,
      'livros e destaques sincronizados não geram atividade manual em atlas.activity.v1',
    );
    const activitySummary = buildActivitySummary({
      notes: [],
      exploreItems: reloadedCache.items,
      weeklyBooks: reloadedCache.weeklyBook ? [reloadedCache.weeklyBook] : [],
      events: loadActivityLog(),
      today: new Date('2026-12-09T12:30:00.000Z'),
    });
    assertEqual(
      activitySummary.totalLast12Months,
      0,
      'buildActivitySummary mantém zero atividade manual para livros e destaque sincronizados',
    );
  });
});

test('11. Modo automático como padrão, preservação de destaque manual e retorno ao modo automático', async () => {
  await withMockLocalStorage(async () => {
    const callLog: string[] = [];
    const syncRes = await runOnDemandExploreSync({
      fetchImpl: makeMockFetch({ callLog, customBookTitle: 'Filosofia da Atenção Automática' }),
      cooldownMs: 1000,
      now: Date.parse('2026-12-09T14:00:00.000Z'),
    });
    assertEqual(syncRes.status, 'success', 'sincronização inicial concluída');
    assert(callLog.includes('open-library'), 'Open Library consultada durante a sincronização');
    assertEqual(
      syncRes.cache.weeklyBook?.title,
      'Filosofia da Atenção Automática',
      'destaque automático selecionado durante a sincronização',
    );

    // Após recarregar (nova renderização lendo localStorage), destaque automático permanece ativo sem exigir ação manual
    const autoHtml = renderToStaticMarkup(
      React.createElement(ExplorePage, { notes: [] }),
    );
    assert(
      autoHtml.includes('Filosofia da Atenção Automática') &&
        autoHtml.includes('class="btn ex-sync-btn"') &&
        !autoHtml.includes('Voltar ao modo automático'),
      'destaque automático renderizado após recarga com Atualizar conteúdos como ação principal',
    );

    // Usuário define um destaque manualmente via opção secundária
    saveExploreStore({
      ...loadExploreStore(),
      weeklyBookMode: 'manual',
      weeklyBooks: [
        {
          id: 'wb-custom-1',
          title: 'Escolha Manual do Leitor',
          author: 'Autora Manual',
          themeIds: ['filosofia-pensamento'],
          summary: 'Livro definido manualmente como destaque temporário.',
          editorialNote: 'Nota própria do leitor.',
          source: 'Biblioteca Pessoal',
          createdAt: '2026-12-09T14:10:00.000Z',
          status: 'real',
          origin: 'manual',
        },
      ],
    });

    // Nova sincronização atualiza cache automático, mas preserva destaque manual ativo até usuário voltar ao automático
    const syncWhileManual = await runOnDemandExploreSync({
      fetchImpl: makeMockFetch({ customBookTitle: 'Nova Recomendação Curada v2' }),
      cooldownMs: 1000,
      now: Date.parse('2026-12-09T14:20:00.000Z'),
    });
    assertEqual(
      syncWhileManual.cache.weeklyBook?.title,
      'Nova Recomendação Curada v2',
      'cache automático atualizado em segundo plano para quando modo automático for retomado',
    );

    const manualActiveHtml = renderToStaticMarkup(
      React.createElement(ExplorePage, { notes: [] }),
    );
    assert(
      manualActiveHtml.includes('Escolha Manual do Leitor') &&
        manualActiveHtml.includes('Voltar ao modo automático') &&
        manualActiveHtml.includes('Curadoria manual (modo automático pausado)') &&
        !manualActiveHtml.includes('Livro da Semana · Curadoria sincronizada'),
      'destaque manual preservado com opção visível para voltar ao modo automático',
    );

    // Usuário decide voltar ao modo automático: histórico manual é preservado e destaque volta ao curado sincronizado
    const currentStore = loadExploreStore();
    saveExploreStore({
      ...currentStore,
      weeklyBookMode: 'auto',
    });

    const resumedStore = loadExploreStore();
    assertEqual(resumedStore.weeklyBookMode, 'auto', 'weeklyBookMode auto persistido');
    assertEqual(resumedStore.weeklyBooks.length, 1, 'histórico manual mantido após retornar ao automático');

    const resumedHtml = renderToStaticMarkup(
      React.createElement(ExplorePage, { notes: [] }),
    );
    assert(
      resumedHtml.includes('Nova Recomendação Curada v2') &&
        resumedHtml.includes('Atualizar recomendação') &&
        !resumedHtml.includes('Escolha Manual do Leitor'),
      'modo automático retomado exibe imediatamente a recomendação curada após recarga',
    );
  });
});

test('12. Separação estrita: Atualizar recomendação no topo vs Atualizar conteúdos único no rodapé da Curadoria sincronizada', async () => {
  await withMockLocalStorage(async () => {
    const syncCalls: string[] = [];
    const twoBooksFetch: FetchLike = async (url, init) => {
      if (url.includes('openlibrary.org')) {
        syncCalls.push('open-library');
        return new Response(
          JSON.stringify({
            docs: [
              {
                key: '/works/OL4001W',
                title: 'História da Filosofia Ocidental',
                author_name: ['Bertrand Russell'],
                first_publish_year: 2015,
                first_sentence:
                  'Síntese histórica das ideias filosóficas e transformações científicas na cultura ocidental.',
                subject: ['Philosophy', 'History'],
                language: ['por'],
                publisher: ['Nova Fronteira'],
                edition_count: 6,
                cover_i: 5566771,
              },
              {
                key: '/works/OL4002W',
                title: 'Psicologia da Atenção e Leitura Profunda',
                author_name: ['Clara Mendes'],
                first_publish_year: 2021,
                first_sentence:
                  'Estudo sobre psicologia cognitiva, atenção humana e formação do pensamento reflexivo.',
                subject: ['Psychology', 'Philosophy'],
                language: ['por'],
                publisher: ['Editora Vozes'],
                edition_count: 2,
                cover_i: 5566772,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return makeMockFetch({ callLog: syncCalls })(url, init);
    };

    const syncTimestamp = Date.parse('2026-12-09T15:00:00.000Z');
    const initialSync = await runOnDemandExploreSync({
      fetchImpl: twoBooksFetch,
      cooldownMs: 1000,
      now: syncTimestamp,
    });
    assertEqual(initialSync.status, 'success', 'sincronização geral concluída');
    assert(syncCalls.includes('open-library'), 'sincronização geral incluiu Open Library');

    const firstWeekly = initialSync.cache.weeklyBook!;
    const callsBeforeRotate = syncCalls.length;

    // Ação 1: Atualizar recomendação (local, zero chamadas externas, updatedAt inalterado)
    const rotated = rotateWeeklyBookRecommendation(loadExploreSyncCache(), {
      now: syncTimestamp + 120_000,
      persist: true,
    });
    assertEqual(syncCalls.length, callsBeforeRotate, 'Atualizar recomendação não dispara requisições externas');
    assertEqual(rotated.status, 'updated', 'selecionou outro livro já sincronizado');
    assert(
      rotated.weeklyBook?.id !== firstWeekly.id,
      'evitou repetir o livro atualmente destacado',
    );
    assertEqual(
      rotated.cache.updatedAt,
      initialSync.cache.updatedAt,
      'data da última sincronização preservada intacta após Atualizar recomendação',
    );

    const html = renderToStaticMarkup(
      React.createElement(ExplorePage, { notes: [] }),
    );
    const syncBtnMatches = html.match(/class="btn ex-sync-btn"/g) || [];
    assertEqual(
      syncBtnMatches.length,
      1,
      'apenas um botão Atualizar conteúdos renderizado (exclusivamente ao final da Curadoria sincronizada)',
    );
    assert(
      html.includes('ex-synced-footer') &&
        html.includes('Atualizar recomendação') &&
        !html.includes('<div class="ex-sticky-actions"><button type="button" class="btn ex-sync-btn"'),
      'Atualizar conteúdos posicionado no final da Curadoria sincronizada e removido do topo',
    );
    const stickyBarEnd = html.indexOf('class="ex-nav"');
    const syncBtnPos = html.indexOf('class="btn ex-sync-btn"');
    const syncedSectionPos = html.indexOf('ex-synced-section');
    assert(
      stickyBarEnd > 0 && syncBtnPos > syncedSectionPos && syncBtnPos > stickyBarEnd,
      'Atualizar conteúdos aparece somente depois da seção Curadoria sincronizada',
    );
  });
});

async function main() {
  let passed = 0;
  for (const t of tests) {
    await t.fn();
    passed += 1;
    console.log(`PASS: ${t.name}`);
  }
  console.log(`ALL_STAGE2C_TESTS_PASSED (${passed}/${tests.length})`);
}

await main();
