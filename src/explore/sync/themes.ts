import { norm } from '../../storage';
import type { ExploreThemeId } from '../types';
import type {
  ExploreSourceScope,
  NormalizedSyncRecord,
  ThemeMatchResult,
} from './types';

interface ThemeRule {
  id: ExploreThemeId;
  coreTerms: ReadonlyArray<string>;
  contextTerms: ReadonlyArray<string>;
  stemPrefixes: ReadonlyArray<string>;
  scopePriors?: Partial<Record<ExploreSourceScope, number>>;
}

const MIN_TEXTUAL_THEME_EVIDENCE = 5;
const MAX_THEMES_PER_ITEM = 3;

const THEME_RULES: ReadonlyArray<ThemeRule> = [
  {
    id: 'historia-cultura',
    coreTerms: [
      'historia',
      'history',
      'historiografia',
      'historiography',
      'patrimonio',
      'heritage',
      'acervo',
      'museu',
      'museum',
      'antiguidade',
      'antiquity',
      'medieval',
      'renascimento',
      'renaissance',
      'imperio',
      'empire',
      'tradicao',
      'tradition',
      'cultura',
      'culture',
      'cultural',
      'antropologia',
      'anthropology',
      'mitologia',
      'mythology',
      'folclore',
      'folklore',
      'biografia',
      'biography',
      'idade media',
      'middle ages',
      'historia urbana',
      'oral history',
      'memoria coletiva',
      'patrimonio cultural',
      'colonialismo',
      'colonialism',
      'world war',
      'guerra mundial',
      'civil war',
      'guerra civil',
      'documentario historico',
    ],
    contextTerms: [
      'memoria',
      'memory',
      'seculo',
      'century',
      'indigenous',
      'indigena',
      'indigenas',
      'colonial',
    ],
    stemPrefixes: [
      'histori',
      'arqueolog',
      'antropolog',
      'civilizac',
      'civiliz',
      'arquiv',
      'patrimon',
      'revoluc',
    ],
    scopePriors: {
      documentaries: 1,
    },
  },
  {
    id: 'sociedade-politica',
    coreTerms: [
      'politica',
      'politics',
      'political',
      'sociedade',
      'society',
      'governo',
      'government',
      'parlamento',
      'parliament',
      'congresso',
      'congress',
      'senado',
      'constituicao',
      'constitution',
      'direitos humanos',
      'human rights',
      'cidadania',
      'citizenship',
      'justica',
      'justice',
      'tribunal',
      'stf',
      'economia',
      'economy',
      'economic',
      'desigualdade',
      'inequality',
      'educacao',
      'education',
      'saude publica',
      'public health',
      'politica publica',
      'politicas publicas',
      'public policy',
      'urbanismo',
      'moradia',
      'housing',
      'legislacao',
      'legislation',
      'movimento social',
      'sindicato',
      'instituicao',
      'institutions',
      'civic',
      'civico',
      'eleicao',
      'eleicoes',
      'election',
      'elections',
      'ministerio publico',
      'regulacao',
      'regulation',
    ],
    contextTerms: [
      'social',
      'estado',
      'camara',
      'trabalho',
      'labor',
      'labour',
      'voto',
      'voting',
      'direito',
      'lei',
    ],
    stemPrefixes: [
      'democrac',
      'democrat',
      'sociolog',
      'geopolit',
      'govern',
      'instituc',
      'econom',
      'polit',
    ],
    scopePriors: {
      broad_news: 1,
    },
  },
  {
    id: 'psicologia-comportamento',
    coreTerms: [
      'psicologia',
      'psychology',
      'psychological',
      'comportamento',
      'behavior',
      'behaviour',
      'cognicao',
      'cognition',
      'habito',
      'habitos',
      'habit',
      'habits',
      'emocao',
      'emocoes',
      'emotion',
      'emotions',
      'ansiedade',
      'anxiety',
      'depressao',
      'depression',
      'trauma',
      'terapia',
      'therapy',
      'psychotherapy',
      'psicoterapia',
      'psicanalise',
      'psychoanalysis',
      'consciencia',
      'consciousness',
      'motivacao',
      'motivation',
      'empatia',
      'empathy',
      'saude mental',
      'mental health',
      'personalidade',
      'personality',
      'solidao',
      'loneliness',
      'mindfulness',
      'decision making',
      'working memory',
      'cognitive',
      'cognitivo',
      'cognitiva',
      'behavioral',
      'comportamental',
      'neurociencia',
      'neuroscience',
    ],
    contextTerms: [
      'atencao',
      'attention',
      'cerebro',
      'brain',
      'mente',
      'mind',
      'sono',
      'sleep',
      'vies',
      'bias',
      'relacionamento',
      'aprendizado',
      'learning',
      'estresse',
      'stress',
    ],
    stemPrefixes: [
      'psicolog',
      'neurocienc',
      'neuroscienc',
      'cognit',
      'comportament',
      'psicanal',
    ],
  },
  {
    id: 'arte-literatura',
    coreTerms: [
      'literatura',
      'literature',
      'literary',
      'romance',
      'novel',
      'poesia',
      'poetry',
      'poema',
      'poem',
      'conto',
      'short story',
      'critica literaria',
      'literary criticism',
      'cinema',
      'teatro',
      'theater',
      'theatre',
      'pintura',
      'painting',
      'escultura',
      'sculpture',
      'arquitetura',
      'architecture',
      'fotografia',
      'photography',
      'tipografia',
      'typography',
      'estetica',
      'aesthetics',
      'escritor',
      'escritora',
      'romancista',
      'narrativa',
      'narrative',
      'ficcao',
      'fiction',
      'exposicao',
      'exhibition',
      'opera',
      'artes',
      'artistic',
      'artistico',
      'artistica',
    ],
    contextTerms: [
      'arte',
      'art',
      'arts',
      'musica',
      'music',
      'musical',
      'film',
      'filme',
      'design',
      'writer',
      'poeta',
      'poet',
      'galeria',
      'gallery',
      'danca',
      'dance',
      'quadrinhos',
      'comics',
      'drama',
    ],
    stemPrefixes: [
      'literar',
      'estetic',
      'cinematograf',
      'arquiteton',
      'poetic',
      'fotograf',
    ],
  },
  {
    id: 'ciencia-tecnologia',
    coreTerms: [
      'ciencia',
      'science',
      'scientific',
      'tecnologia',
      'technology',
      'technological',
      'fisica',
      'physics',
      'quimica',
      'chemistry',
      'biologia',
      'biology',
      'genetica',
      'genetics',
      'matematica',
      'mathematics',
      'astronomia',
      'astronomy',
      'spaceflight',
      'spacecraft',
      'telescopio',
      'telescope',
      'computacao',
      'computing',
      'computer science',
      'inteligencia artificial',
      'artificial intelligence',
      'machine learning',
      'deep learning',
      'algoritmo',
      'algorithm',
      'algorithms',
      'data science',
      'engenharia',
      'engineering',
      'medicina',
      'medicine',
      'vacina',
      'vaccine',
      'ecologia',
      'ecology',
      'climate change',
      'mudanca climatica',
      'evolucao',
      'evolution',
      'quantica',
      'quantum',
      'robotica',
      'robotics',
      'neurociencia',
      'neuroscience',
      'open source',
      'biodiversidade',
      'biodiversity',
      'sustentabilidade',
      'sustainability',
    ],
    contextTerms: [
      'dna',
      'rna',
      'math',
      'espaco',
      'space',
      'rocket',
      'foguete',
      'orbita',
      'orbit',
      'nasa',
      'esa',
      'spacex',
      'satelite',
      'satellite',
      'llm',
      'software',
      'programacao',
      'programming',
      'typescript',
      'javascript',
      'python',
      'rust',
      'linux',
      'energia',
      'energy',
      'solar',
      'nuclear',
      'fusion',
      'pesquisa',
      'research',
      'laboratorio',
      'laboratory',
      'clima',
      'climate',
      'webdev',
      'devops',
      'cloud',
      'database',
      'api',
      'carbono',
      'carbon',
      'meio ambiente',
      'ambiental',
      'ambientais',
      'environment',
      'environmental',
      'floresta',
      'florestas',
      'forest',
      'forests',
      'data center',
      'data centers',
    ],
    stemPrefixes: [
      'cientif',
      'tecnolog',
      'astrofis',
      'astrophys',
      'astronom',
      'exoplanet',
      'observator',
      'spectroscop',
      'biolog',
      'genet',
      'computac',
      'matemat',
      'climat',
      'ecolog',
      'robot',
      'quantic',
    ],
    scopePriors: {
      specialized_news: 1,
      academic: 1,
    },
  },
  {
    id: 'filosofia-pensamento',
    coreTerms: [
      'filosofia',
      'philosophy',
      'philosophical',
      'pensador',
      'thinker',
      'etica',
      'ethics',
      'ethical',
      'moralidade',
      'morality',
      'epistemologia',
      'epistemology',
      'epistemic',
      'ontologia',
      'ontology',
      'metafisica',
      'metaphysics',
      'logica',
      'logic',
      'racionalidade',
      'rationality',
      'estoicismo',
      'stoicism',
      'stoic',
      'fenomenologia',
      'phenomenology',
      'existencialismo',
      'existentialism',
      'humanismo',
      'humanism',
      'iluminismo',
      'enlightenment',
      'hermeneutica',
      'hermeneutics',
      'virtude',
      'virtue',
      'sabedoria',
      'wisdom',
      'ceticismo',
      'skepticism',
      'livre arbitrio',
      'free will',
      'dialetica',
      'dialectic',
      'platao',
      'plato',
      'aristoteles',
      'aristotle',
      'kant',
      'nietzsche',
      'spinoza',
      'hannah arendt',
      'foucault',
      'descartes',
      'socrates',
      'wittgenstein',
    ],
    contextTerms: [
      'pensamento',
      'thought',
      'moral',
      'razao',
      'reason',
      'verdade',
      'truth',
      'tratado',
      'treatise',
      'meaning',
    ],
    stemPrefixes: [
      'filosof',
      'philosoph',
      'epistemolog',
      'existencial',
      'fenomenolog',
      'metafisic',
    ],
  },
  {
    id: 'atualidades-mundo',
    coreTerms: [
      'atualidades',
      'current events',
      'internacional',
      'international',
      'diplomacia',
      'diplomacy',
      'cupula',
      'summit',
      'nacoes unidas',
      'united nations',
      'uniao europeia',
      'european union',
      'refugiados',
      'refugees',
      'migracao',
      'migration',
      'seguranca alimentar',
      'food security',
      'inflacao',
      'inflation',
      'banco central',
      'central bank',
      'acordo internacional',
      'tratado internacional',
      'conjuntura',
      'tarifas',
      'tariffs',
      'sancoes',
      'sanctions',
      'geopolitica',
      'geopolitics',
    ],
    contextTerms: [
      'mundo',
      'world',
      'global',
      'conflito',
      'conflict',
      'crise',
      'crisis',
      'comercio',
      'trade',
      'onu',
      'un',
      'brasil',
      'brazil',
      'america latina',
      'latin america',
      'europa',
      'europe',
      'asia',
      'africa',
      'oriente medio',
      'middle east',
      'ucrania',
      'ukraine',
      'china',
      'eua',
      'usa',
      'united states',
      'emergencia',
      'emergency',
      'fronteira',
      'border',
      'noticias',
      'ultimas noticias',
    ],
    stemPrefixes: [
      'internacion',
      'geopolit',
      'diplomat',
      'migrac',
      'humanitar',
      'mundial',
    ],
    scopePriors: {
      broad_news: 1,
    },
  },
];

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildExactMatcher(term: string): RegExp {
  const normalized = norm(term).trim();
  const escaped = escapeRegex(normalized).replace(/\s+/g, '\\s+');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`);
}

function buildStemMatcher(stem: string): RegExp {
  const normalized = norm(stem).trim();
  const escaped = escapeRegex(normalized);
  return new RegExp(`(?:^|[^a-z0-9])${escaped}[a-z0-9]*(?:$|[^a-z0-9])`);
}

function sanitizeForThemeMatching(normalizedText: string): string {
  if (!normalizedText) return '';
  return normalizedText
    .replace(/\bstate of the art\b/g, ' ')
    .replace(/\bestado da arte\b/g, ' ')
    .replace(/\b(?:keep|bear|never|change)\s+in\s+mind\b/g, ' ')
    .replace(/\b(?:for\s+that|no)\s+reason\b/g, ' ')
    .replace(/\breason\s+why\b/g, ' ')
    .replace(/\b(?:hello|real|around\s+the)\s+world\b/g, ' ')
    .replace(/\b(?:social\s+media|social\s+network(?:s)?|redes?\s+sociais?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface CompiledThemeRule {
  id: ExploreThemeId;
  coreMatchers: Array<{ label: string; regex: RegExp }>;
  contextMatchers: Array<{ label: string; regex: RegExp }>;
  stemMatchers: Array<{ label: string; regex: RegExp }>;
  scopePriors?: Partial<Record<ExploreSourceScope, number>>;
}

const COMPILED_RULES: ReadonlyArray<CompiledThemeRule> = THEME_RULES.map(
  (rule) => ({
    id: rule.id,
    coreMatchers: rule.coreTerms.map((term) => ({
      label: term,
      regex: buildExactMatcher(term),
    })),
    contextMatchers: rule.contextTerms.map((term) => ({
      label: term,
      regex: buildExactMatcher(term),
    })),
    stemMatchers: rule.stemPrefixes.map((stem) => ({
      label: stem,
      regex: buildStemMatcher(stem),
    })),
    scopePriors: rule.scopePriors,
  }),
);

interface FieldMatchHits {
  coreHits: string[];
  contextHits: string[];
  allHits: string[];
}

function findRuleMatches(
  text: string,
  rule: CompiledThemeRule,
): FieldMatchHits {
  if (!text) return { coreHits: [], contextHits: [], allHits: [] };
  const coreHits: string[] = [];
  const contextHits: string[] = [];
  const seen = new Set<string>();

  for (const m of rule.coreMatchers) {
    if (m.regex.test(text) && !seen.has(m.label)) {
      seen.add(m.label);
      coreHits.push(m.label);
    }
  }
  for (const m of rule.stemMatchers) {
    if (m.regex.test(text) && !seen.has(m.label)) {
      seen.add(m.label);
      coreHits.push(m.label);
    }
  }
  for (const m of rule.contextMatchers) {
    if (m.regex.test(text) && !seen.has(m.label)) {
      seen.add(m.label);
      contextHits.push(m.label);
    }
  }

  return {
    coreHits,
    contextHits,
    allHits: [...coreHits, ...contextHits],
  };
}

export interface ThemeClassificationOutcome {
  matches: ThemeMatchResult[];
  themeIds: ExploreThemeId[];
  rejectedReason?: 'no_theme_match';
  diagnosticDetail?: string;
}

export function classifyRecordThemes(
  record: NormalizedSyncRecord,
): ThemeClassificationOutcome {
  const normalizedTitle = sanitizeForThemeMatching(norm(record.title));
  const normalizedTopics = sanitizeForThemeMatching(
    norm(record.rawTopics.join(' · ')),
  );
  const normalizedDescription = sanitizeForThemeMatching(
    norm(record.description),
  );

  const scored: Array<
    ThemeMatchResult & { coreCount: number; distinctHitCount: number }
  > = [];

  for (const rule of COMPILED_RULES) {
    const titleRes = findRuleMatches(normalizedTitle, rule);
    const topicRes = findRuleMatches(normalizedTopics, rule);
    const descRes = findRuleMatches(normalizedDescription, rule);

    const matchedFields: ThemeMatchResult['matchedFields'] = [];
    let textualScore = 0;

    if (titleRes.allHits.length > 0) {
      matchedFields.push('title');
      const titlePts = titleRes.coreHits.length * 4 + titleRes.contextHits.length * 2;
      textualScore += Math.min(titlePts, 12);
    }
    if (topicRes.allHits.length > 0) {
      matchedFields.push('topics');
      const topicPts = topicRes.coreHits.length * 3 + topicRes.contextHits.length * 2;
      textualScore += Math.min(topicPts, 10);
    }
    if (descRes.allHits.length > 0) {
      matchedFields.push('description');
      const descPts = descRes.coreHits.length * 2 + descRes.contextHits.length * 1;
      textualScore += Math.min(descPts, 10);
    }

    const coreSet = new Set([
      ...titleRes.coreHits,
      ...topicRes.coreHits,
      ...descRes.coreHits,
    ]);
    const allDistinct = new Set([
      ...titleRes.allHits,
      ...topicRes.allHits,
      ...descRes.allHits,
    ]);

    // Exige evidência temática real e evita correspondência superficial isolada:
    // - pontuação textual mínima de 5;
    // - ao menos 2 sinais distintos OU 2 campos distintos corroborando;
    // - se não houver termo nuclear (core/stem), exige pelo menos 3 sinais distintos em >= 2 campos.
    const hasCoreEvidence = coreSet.size >= 1;
    const hasCorroboration =
      allDistinct.size >= 2 || matchedFields.length >= 2;
    const hasStrongContextOnlyEvidence =
      allDistinct.size >= 3 && matchedFields.length >= 2;

    if (
      textualScore < MIN_TEXTUAL_THEME_EVIDENCE ||
      !hasCorroboration ||
      (!hasCoreEvidence && !hasStrongContextOnlyEvidence)
    ) {
      continue;
    }

    const scopePrior = rule.scopePriors?.[record.sourceScope] ?? 0;
    if (scopePrior > 0) {
      matchedFields.push('scope');
    }

    const combinedKeywords = [
      ...new Set([
        ...titleRes.coreHits,
        ...topicRes.coreHits,
        ...descRes.coreHits,
        ...titleRes.contextHits,
        ...topicRes.contextHits,
        ...descRes.contextHits,
      ]),
    ].slice(0, 6);

    scored.push({
      themeId: rule.id,
      score: textualScore + scopePrior,
      textualScore,
      matchedKeywords: combinedKeywords,
      matchedFields,
      coreCount: coreSet.size,
      distinctHitCount: allDistinct.size,
    });
  }

  if (scored.length === 0) {
    return {
      matches: [],
      themeIds: [],
      rejectedReason: 'no_theme_match',
      diagnosticDetail:
        'Evidência temática insuficiente ou superficial no título, tópicos e descrição para classificação nas 7 categorias do Atlas.',
    };
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.textualScore - a.textualScore ||
      b.coreCount - a.coreCount ||
      a.themeId.localeCompare(b.themeId),
  );

  const top = scored[0];
  const secondaryThreshold = Math.max(6, Math.ceil(top.textualScore * 0.58));
  const selected = scored
    .filter(
      (entry, idx) =>
        idx === 0 ||
        (entry.textualScore >= secondaryThreshold &&
          entry.coreCount >= 1 &&
          entry.distinctHitCount >= 2),
    )
    .slice(0, MAX_THEMES_PER_ITEM)
    .map(({ coreCount: _c, distinctHitCount: _d, ...rest }) => rest);

  return {
    matches: selected,
    themeIds: selected.map((m) => m.themeId),
  };
}
