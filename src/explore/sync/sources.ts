import type { ExploreSourceDefinition } from './types';

function encodeQuery(raw: string | undefined, fallback: string): string {
  const clean = (raw || '').trim() || fallback;
  return encodeURIComponent(clean);
}

export const EXPLORE_SYNC_SOURCES: ReadonlyArray<ExploreSourceDefinition> = [
  {
    id: 'dw-brasil',
    name: 'DW Brasil',
    category: 'noticia',
    scope: 'broad_news',
    editorialNature: 'established_journalism',
    format: 'rss',
    language: 'pt',
    description: 'Cobertura jornalística internacional e nacional em português via feed RSS público.',
    buildRequestUrl: () => 'https://rss.dw.com/xml/rss-br-all',
  },
  {
    id: 'agencia-brasil',
    name: 'Agência Brasil',
    category: 'noticia',
    scope: 'broad_news',
    editorialNature: 'established_journalism',
    format: 'rss',
    language: 'pt',
    description: 'Notícias públicas brasileiras via feed RSS aberto da EBC.',
    buildRequestUrl: () =>
      'https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml',
  },
  {
    id: 'spaceflight-news',
    name: 'Spaceflight News API',
    category: 'noticia',
    scope: 'specialized_news',
    editorialNature: 'specialized_journalism',
    format: 'json',
    language: 'en',
    description:
      'Cobertura jornalística especializada em ciência espacial e tecnologia (não representa noticiário geral).',
    buildRequestUrl: (query) => {
      const base = 'https://api.spaceflightnewsapi.net/v4/articles/?limit=10';
      return query?.trim()
        ? `${base}&search=${encodeQuery(query, '')}`
        : base;
    },
  },
  {
    id: 'aeon-essays',
    name: 'Aeon',
    category: 'artigo',
    scope: 'essays',
    editorialNature: 'curated_editorial',
    format: 'rss',
    language: 'en',
    description: 'Ensaios de filosofia, psicologia, cultura e humanidades via RSS.',
    buildRequestUrl: () => 'https://aeon.co/feed.rss',
  },
  {
    id: 'quanta-magazine',
    name: 'Quanta Magazine',
    category: 'artigo',
    scope: 'essays',
    editorialNature: 'curated_editorial',
    format: 'rss',
    language: 'en',
    description: 'Artigos aprofundados de ciência, matemática e computação via RSS.',
    buildRequestUrl: () => 'https://www.quantamagazine.org/feed/',
  },
  {
    id: 'dev-to',
    name: 'DEV Community',
    category: 'artigo',
    scope: 'essays',
    editorialNature: 'open_publishing',
    format: 'json',
    language: 'multi',
    description: 'Artigos técnicos e ensaios de engenharia de software via API pública Forem.',
    buildRequestUrl: (query) =>
      query?.trim()
        ? `https://dev.to/api/articles?per_page=10&tag=${encodeQuery(query.toLowerCase().replace(/\s+/g, ''), 'technology')}`
        : 'https://dev.to/api/articles?per_page=10&top=7',
  },
  {
    id: 'crossref',
    name: 'Crossref',
    category: 'artigo',
    scope: 'academic',
    editorialNature: 'peer_academic',
    format: 'json',
    language: 'multi',
    description: 'Artigos científicos e acadêmicos com resumo via API aberta Crossref.',
    buildRequestUrl: (query) =>
      `https://api.crossref.org/works?filter=has-abstract:true,type:journal-article&query=${encodeQuery(query, 'philosophy psychology science')}&rows=10&select=DOI,title,abstract,URL,author,container-title,published,created`,
  },
  {
    id: 'wikipedia-pt',
    name: 'Wikipédia (PT)',
    category: 'artigo',
    scope: 'encyclopedic',
    editorialNature: 'encyclopedic_reference',
    format: 'json',
    language: 'pt',
    description:
      'Verbetes enciclopédicos de referência em português via MediaWiki API (escopo enciclopédico, não jornalístico).',
    buildRequestUrl: (query) =>
      `https://pt.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeQuery(query, 'filosofia historia ciencia')}&gsrlimit=8&prop=extracts|info&exintro=1&explaintext=1&inprop=url&format=json&origin=*`,
  },
  {
    id: 'apple-podcasts',
    name: 'Apple Podcasts',
    category: 'podcast',
    scope: 'podcasts',
    editorialNature: 'podcast_directory',
    format: 'json',
    language: 'multi',
    description: 'Episódios de podcasts indexados pela API pública de busca da Apple.',
    buildRequestUrl: (query) =>
      `https://itunes.apple.com/search?term=${encodeQuery(query, 'filosofia psicologia historia ciencia')}&media=podcast&entity=podcastEpisode&limit=12`,
  },
  {
    id: 'internet-archive',
    name: 'Internet Archive',
    category: 'video',
    scope: 'documentaries',
    editorialNature: 'open_media_archive',
    format: 'json',
    language: 'multi',
    description: 'Documentários e registros audiovisuais abertos no acervo do Internet Archive.',
    buildRequestUrl: (query) => {
      const qExpr = query?.trim()
        ? `mediatype:movies AND subject:documentary AND (${query.trim()})`
        : 'mediatype:movies AND subject:documentary';
      return `https://archive.org/advancedsearch.php?q=${encodeURIComponent(qExpr)}&fl[]=identifier,title,description,creator,year,date,publicdate,subject&sort[]=downloads+desc&rows=12&output=json`;
    },
  },
  {
    id: 'wikimedia-commons',
    name: 'Wikimedia Commons',
    category: 'video',
    scope: 'documentaries',
    editorialNature: 'open_media_archive',
    format: 'json',
    language: 'multi',
    description: 'Documentários e arquivos de vídeo em domínio público ou licença aberta.',
    buildRequestUrl: (query) =>
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeQuery(query ? `filetype:video ${query}` : 'filetype:video documentary', 'filetype:video documentary')}&gsrnamespace=6&gsrlimit=10&prop=info|imageinfo&inprop=url&iiprop=url|mime|extmetadata&format=json&origin=*`,
  },
  {
    id: 'open-library',
    name: 'Open Library',
    category: 'livro',
    scope: 'books',
    editorialNature: 'bibliographic_catalog',
    format: 'json',
    language: 'multi',
    description: 'Catálogo bibliográfico aberto via Open Library Search API.',
    buildRequestUrl: (query) => {
      const fields =
        'key,title,author_name,first_publish_year,first_sentence,subject,language,publisher,edition_count,cover_i';
      if (query?.trim()) {
        return `https://openlibrary.org/search.json?q=${encodeQuery(query, 'filosofia historia')}&limit=12&fields=${fields}`;
      }
      return `https://openlibrary.org/search.json?q=filosofia+historia&language=por&limit=12&fields=${fields}`;
    },
  },
];

export const SOURCE_BY_ID = new Map(
  EXPLORE_SYNC_SOURCES.map((source) => [source.id, source]),
);
