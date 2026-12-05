import type {
  ExploreContentType,
  ExploreItem,
  ExploreSectionId,
  ExploreSectionTab,
  ExploreTheme,
  ExploreThemeId,
  WeeklyBookEntry,
} from './types';

export const EXPLORE_SECTIONS: ReadonlyArray<ExploreSectionTab> = [
  {
    id: 'overview',
    label: 'Visão geral',
    description:
      'Livro da semana, temas de interesse e conteúdos cadastrados ao lado dos exemplos demonstrativos.',
  },
  {
    id: 'news',
    label: 'Notícias',
    description:
      'Despachos, boletins e referências jornalísticas cadastradas ou demonstrativas.',
  },
  {
    id: 'articles',
    label: 'Artigos',
    description:
      'Ensaios e textos de leitura aprofundada em humanidades, ciência e cultura.',
  },
  {
    id: 'podcasts',
    label: 'Podcasts',
    description:
      'Episódios, entrevistas e conversas sobre ideias, pesquisa e repertório.',
  },
  {
    id: 'videos',
    label: 'Documentários e vídeos',
    description:
      'Documentários, aulas abertas e ensaios visuais salvos ou demonstrativos.',
  },
  {
    id: 'books',
    label: 'Livros',
    description:
      'Obras selecionadas para leitura prolongada e estantes temáticas.',
  },
  {
    id: 'collection',
    label: 'Minha coleção',
    description:
      'Referências salvas por você neste navegador para consulta rápida e acesso direto.',
  },
];

export const EXPLORE_THEMES: ReadonlyArray<ExploreTheme> = [
  {
    id: 'historia-cultura',
    name: 'História e cultura',
    subtitle: 'Memória coletiva, acervos e práticas culturais',
  },
  {
    id: 'sociedade-politica',
    name: 'Sociedade e política',
    subtitle: 'Instituições, espaço público e vida cívica',
  },
  {
    id: 'psicologia-comportamento',
    name: 'Psicologia e comportamento',
    subtitle: 'Atenção, hábitos, cognição e vínculos',
  },
  {
    id: 'arte-literatura',
    name: 'Arte e literatura',
    subtitle: 'Estética, narrativa, crítica e forma',
  },
  {
    id: 'ciencia-tecnologia',
    name: 'Ciência e tecnologia',
    subtitle: 'Descobertas, método e infraestrutura digital',
  },
  {
    id: 'filosofia-pensamento',
    name: 'Filosofia e pensamento',
    subtitle: 'Ética, epistemologia e ensaios conceituais',
  },
  {
    id: 'atualidades-mundo',
    name: 'Atualidades e mundo',
    subtitle: 'Transformações contemporâneas e contexto global',
  },
];

export const THEME_NAME_BY_ID: Record<ExploreThemeId, string> =
  Object.fromEntries(EXPLORE_THEMES.map((t) => [t.id, t.name])) as Record<
    ExploreThemeId,
    string
  >;

export const CONTENT_TYPE_OPTIONS: ReadonlyArray<{
  value: ExploreContentType;
  label: string;
  section: Exclude<ExploreSectionId, 'overview' | 'collection'>;
}> = [
  { value: 'noticia', label: 'Notícia', section: 'news' },
  { value: 'artigo', label: 'Artigo', section: 'articles' },
  { value: 'podcast', label: 'Podcast', section: 'podcasts' },
  { value: 'video', label: 'Documentário e vídeo', section: 'videos' },
  { value: 'livro', label: 'Livro', section: 'books' },
];

export const TYPE_LABEL_BY_KEY: Record<ExploreContentType, string> = {
  noticia: 'Notícia',
  artigo: 'Artigo',
  podcast: 'Podcast',
  video: 'Documentário e vídeo',
  livro: 'Livro',
};

export const SECTION_TO_TYPE: Record<
  Exclude<ExploreSectionId, 'overview' | 'collection'>,
  ExploreContentType
> = {
  news: 'noticia',
  articles: 'artigo',
  podcasts: 'podcast',
  videos: 'video',
  books: 'livro',
};

export const DEMO_WEEKLY_BOOK: WeeklyBookEntry = {
  id: 'demo-weekly-book',
  title: 'Cartografias da Atenção Lenta (Livro Exemplo)',
  author: 'Helena Vasconcelos · Autora fictícia',
  themeIds: ['filosofia-pensamento'],
  summary:
    'Uma obra fictícia de demonstração que investiga como cadernos de campo, bibliotecas pessoais e leituras pausadas ajudam a transformar informação dispersa em entendimento duradouro.',
  editorialNote:
    'Escolhido como destaque demonstrativo da semana por dialogar diretamente com o propósito de um atlas pessoal de conhecimento: desacelerar a leitura, registrar impressões próprias e construir pontes entre áreas distintas.',
  source: 'Edição Demonstrativa · Série Editorial Atlas',
  url: '',
  publishedAt: '2026',
  createdAt: '2026-12-01T09:00:00.000Z',
  status: 'demo',
  coverKicker: 'Ensaio ilustrativo',
  coverEdition: 'Edição Demo · 2026',
};

export const DEMO_EXPLORE_ITEMS: ReadonlyArray<ExploreItem> = [
  {
    id: 'demo-1',
    type: 'artigo',
    themeIds: ['arte-literatura'],
    title: 'Arquivos íntimos e a reinvenção da leitura crítica (Exemplo)',
    description:
      'Conteúdo fictício de demonstração sobre como anotações marginais atravessam séculos como diálogo silencioso entre leitores.',
    editorialNote:
      'Exemplo editorial ilustrativo para demonstrar artigos de leitura longa.',
    source: 'Revista Caderno Aberto (Demo)',
    url: '',
    publishedAt: 'Nov 2026',
    createdAt: '2026-11-18T10:00:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-2',
    type: 'noticia',
    themeIds: ['sociedade-politica'],
    title:
      'Redes de bibliotecas públicas ampliam acervos digitais comunitários (Exemplo)',
    description:
      'Nota demonstrativa fictícia ilustrando o formato de sínteses curtas sobre iniciativas culturais e acesso ao conhecimento.',
    editorialNote:
      'Exemplo ilustrativo de registro jornalístico de interesse cívico.',
    source: 'Boletim Horizonte (Demo)',
    url: '',
    publishedAt: '2 Dez 2026',
    createdAt: '2026-12-02T08:30:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-3',
    type: 'podcast',
    themeIds: ['psicologia-comportamento'],
    title: 'Episódio 14: Por que esquecemos o que lemos com pressa (Exemplo)',
    description:
      'Conversa fictícia de demonstração sobre ritmo cognitivo, intervalos de revisão e o papel da escrita manual na consolidação da memória.',
    editorialNote:
      'Exemplo ilustrativo de episódio de podcast para pesquisa pessoal.',
    source: 'Rádio Ensaio (Demo)',
    url: '',
    publishedAt: 'Nov 2026',
    createdAt: '2026-11-14T14:00:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-4',
    type: 'video',
    themeIds: ['historia-cultura'],
    title: 'A cidade como documento vivo: arquitetura e memória urbana (Exemplo)',
    description:
      'Documentário ilustrativo fictício examinando mapas antigos, fotografias de bairro e transformações silenciosas do espaço comum.',
    editorialNote:
      'Exemplo ilustrativo de ensaio documental sobre memória urbana.',
    source: 'CineArquivo Cultural (Demo)',
    url: '',
    publishedAt: 'Out 2026',
    createdAt: '2026-10-20T16:00:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-5',
    type: 'artigo',
    themeIds: ['ciencia-tecnologia'],
    title: 'Ferramentas calmas e infraestrutura para pensar a longo prazo (Exemplo)',
    description:
      'Ensaio fictício de demonstração sobre softwares discretos, formatos abertos e preservação pessoal de pesquisa.',
    editorialNote:
      'Exemplo ilustrativo sobre tecnologia centrada no pensamento calmo.',
    source: 'Caderno de Sistemas (Demo)',
    url: '',
    publishedAt: 'Nov 2026',
    createdAt: '2026-11-10T11:00:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-6',
    type: 'livro',
    themeIds: ['filosofia-pensamento'],
    title: 'Pequeno tratado sobre o espanto cotidiano (Exemplo)',
    description:
      'Livro fictício demonstrativo reunindo fragmentos filosóficos curtos sobre observação, dúvida e curiosidade intelectual.',
    editorialNote:
      'Exemplo ilustrativo de indicação bibliográfica em filosofia.',
    source: 'Editora Margem (Demo)',
    url: '',
    publishedAt: '2026',
    createdAt: '2026-11-05T09:00:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-7',
    type: 'noticia',
    themeIds: ['atualidades-mundo'],
    title:
      'Relatório ilustrativo aponta crescimento de clubes de leitura independentes (Exemplo)',
    description:
      'Registro demonstrativo fictício sobre encontros presenciais de leitura e circulação de ensaios contemporâneos.',
    editorialNote:
      'Exemplo ilustrativo acompanhando movimentos contemporâneos de leitura.',
    source: 'Observatório Cultural (Demo)',
    url: '',
    publishedAt: '29 Nov 2026',
    createdAt: '2026-11-29T12:00:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-8',
    type: 'podcast',
    themeIds: ['ciencia-tecnologia'],
    title: 'Diálogos sobre ciência cidadã e observação astronômica amadora (Exemplo)',
    description:
      'Episódio demonstrativo fictício dedicado a projetos colaborativos de coleta de dados científicos abertos ao público.',
    editorialNote:
      'Exemplo ilustrativo sobre participação cidadã na ciência.',
    source: 'Frequência Natural (Demo)',
    url: '',
    publishedAt: 'Out 2026',
    createdAt: '2026-10-12T15:00:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-9',
    type: 'video',
    themeIds: ['arte-literatura'],
    title:
      'Oficinas de tipografia e o cuidado artesanal com o texto impresso (Exemplo)',
    description:
      'Curta documental fictício mostrando compositores tipográficos e encadernadores independentes.',
    editorialNote:
      'Exemplo ilustrativo sobre ofícios gráficos e cultura editorial.',
    source: 'Estúdio Monografia (Demo)',
    url: '',
    publishedAt: 'Set 2026',
    createdAt: '2026-09-24T17:00:00.000Z',
    status: 'demo',
  },
  {
    id: 'demo-10',
    type: 'livro',
    themeIds: ['historia-cultura'],
    title:
      'História breve das praças e mercados como espaços de debate (Exemplo)',
    description:
      'Obra fictícia de demonstração sobre sociabilidade urbana, imprensa local e circulação de ideias ao longo do tempo.',
    editorialNote:
      'Exemplo ilustrativo de livro sobre história cultural e vida pública.',
    source: 'Editora Margem (Demo)',
    url: '',
    publishedAt: '2025',
    createdAt: '2026-09-10T10:00:00.000Z',
    status: 'demo',
  },
];
