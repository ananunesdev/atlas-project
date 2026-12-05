import { norm } from '../../storage';
import type { ExploreThemeId } from '../types';
import type {
  ExploreSourceScope,
  NormalizedSyncRecord,
  ThemeMatchResult,
} from './types';

interface ThemeRule {
  id: ExploreThemeId;
  exactTerms: ReadonlyArray<string>;
  stemPrefixes: ReadonlyArray<string>;
  scopePriors?: Partial<Record<ExploreSourceScope, number>>;
}

const MIN_TEXTUAL_THEME_EVIDENCE = 4;
const MAX_THEMES_PER_ITEM = 3;

const THEME_RULES: ReadonlyArray<ThemeRule> = [
  {
    id: 'historia-cultura',
    exactTerms: [
      'historia',
      'history',
      'memoria',
      'memory',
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
      'seculo',
      'century',
      'idade media',
      'middle ages',
      'historia urbana',
      'oral history',
      'memoria coletiva',
      'patrimonio cultural',
      'indigenous',
      'indigena',
      'indigenas',
      'colonial',
      'colonialism',
      'colonialismo',
      'world war',
      'guerra mundial',
      'civil war',
      'guerra civil',
      'documentario historico',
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
    exactTerms: [
      'politica',
      'politics',
      'political',
      'sociedade',
      'society',
      'social',
      'estado',
      'governo',
      'government',
      'parlamento',
      'parliament',
      'congresso',
      'congress',
      'senado',
      'camara',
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
      'trabalho',
      'labor',
      'labour',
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
      'voto',
      'voting',
      'eleicao',
      'eleicoes',
      'election',
      'elections',
      'direito',
      'ministerio publico',
      'regulacao',
      'regulation',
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
    exactTerms: [
      'psicologia',
      'psychology',
      'psychological',
      'comportamento',
      'behavior',
      'behaviour',
      'cognicao',
      'cognition',
      'atencao',
      'attention',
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
      'cerebro',
      'brain',
      'mente',
      'mind',
      'consciencia',
      'consciousness',
      'sono',
      'sleep',
      'motivacao',
      'motivation',
      'vies',
      'bias',
      'empatia',
      'empathy',
      'relacionamento',
      'saude mental',
      'mental health',
      'aprendizado',
      'learning',
      'personalidade',
      'personality',
      'estresse',
      'stress',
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
    exactTerms: [
      'arte',
      'artes',
      'art',
      'arts',
      'artistic',
      'artistico',
      'artistica',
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
      'musica',
      'music',
      'musical',
      'cinema',
      'film',
      'filme',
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
      'design',
      'tipografia',
      'typography',
      'estetica',
      'aesthetics',
      'escritor',
      'escritora',
      'writer',
      'poeta',
      'poet',
      'romancista',
      'narrativa',
      'narrative',
      'ficcao',
      'fiction',
      'exposicao',
      'exhibition',
      'galeria',
      'gallery',
      'opera',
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
    exactTerms: [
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
      'dna',
      'rna',
      'matematica',
      'mathematics',
      'math',
      'astronomia',
      'astronomy',
      'espaco',
      'space',
      'spacecraft',
      'spaceflight',
      'rocket',
      'foguete',
      'orbita',
      'orbit',
      'nasa',
      'esa',
      'spacex',
      'satelite',
      'satellite',
      'telescopio',
      'telescope',
      'computacao',
      'computing',
      'computer science',
      'inteligencia artificial',
      'artificial intelligence',
      'machine learning',
      'deep learning',
      'llm',
      'software',
      'programacao',
      'programming',
      'typescript',
      'javascript',
      'python',
      'rust',
      'linux',
      'open source',
      'algoritmo',
      'algorithm',
      'algorithms',
      'data science',
      'engenharia',
      'engineering',
      'energia',
      'energy',
      'solar',
      'nuclear',
      'fusion',
      'medicina',
      'medicine',
      'vacina',
      'vaccine',
      'pesquisa',
      'research',
      'laboratorio',
      'laboratory',
      'ecologia',
      'ecology',
      'clima',
      'climate',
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
      'sustentabilidade',
      'sustainability',
      'biodiversidade',
      'biodiversity',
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
      'astronom',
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
    exactTerms: [
      'filosofia',
      'philosophy',
      'philosophical',
      'pensamento',
      'thought',
      'pensador',
      'thinker',
      'etica',
      'ethics',
      'ethical',
      'moral',
      'morality',
      'moralidade',
      'epistemologia',
      'epistemology',
      'ontologia',
      'ontology',
      'metafisica',
      'metaphysics',
      'logica',
      'logic',
      'razao',
      'reason',
      'rationality',
      'racionalidade',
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
      'verdade',
      'truth',
      'livre arbitrio',
      'free will',
      'dialetica',
      'dialectic',
      'tratado',
      'treatise',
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
      'meaning',
      'epistemic',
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
    exactTerms: [
      'atualidades',
      'current events',
      'mundo',
      'world',
      'global',
      'internacional',
      'international',
      'conflito',
      'conflict',
      'crise',
      'crisis',
      'comercio',
      'trade',
      'cupula',
      'summit',
      'onu',
      'un',
      'nacoes unidas',
      'united nations',
      'uniao europeia',
      'european union',
      'refugiados',
      'refugees',
      'migracao',
      'migration',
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
      'seguranca alimentar',
      'food security',
      'inflacao',
      'inflation',
      'banco central',
      'central bank',
      'emergencia',
      'emergency',
      'acordo internacional',
      'tratado internacional',
      'fronteira',
      'border',
      'conjuntura',
      'diplomacia',
      'diplomacy',
      'tarifas',
      'tariffs',
      'sancoes',
      'sanctions',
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

interface CompiledThemeRule {
  id: ExploreThemeId;
  exactMatchers: Array<{ label: string; regex: RegExp }>;
  stemMatchers: Array<{ label: string; regex: RegExp }>;
  scopePriors?: Partial<Record<ExploreSourceScope, number>>;
}

const COMPILED_RULES: ReadonlyArray<CompiledThemeRule> = THEME_RULES.map(
  (rule) => ({
    id: rule.id,
    exactMatchers: rule.exactTerms.map((term) => ({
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

function findRuleMatches(
  text: string,
  rule: CompiledThemeRule,
): string[] {
  if (!text) return [];
  const hits: string[] = [];
  const seen = new Set<string>();

  for (const m of rule.exactMatchers) {
    if (m.regex.test(text)) {
      if (!seen.has(m.label)) {
        seen.add(m.label);
        hits.push(m.label);
      }
    }
  }
  for (const m of rule.stemMatchers) {
    if (m.regex.test(text)) {
      if (!seen.has(m.label)) {
        seen.add(m.label);
        hits.push(m.label);
      }
    }
  }

  return hits;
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
  const normalizedTitle = norm(record.title);
  const normalizedTopics = norm(record.rawTopics.join(' · '));
  const normalizedDescription = norm(record.description);

  const scored: ThemeMatchResult[] = [];

  for (const rule of COMPILED_RULES) {
    const titleHits = findRuleMatches(normalizedTitle, rule);
    const topicHits = findRuleMatches(normalizedTopics, rule);
    const descHits = findRuleMatches(normalizedDescription, rule);

    const matchedFields: ThemeMatchResult['matchedFields'] = [];
    let textualScore = 0;

    if (titleHits.length > 0) {
      matchedFields.push('title');
      textualScore += Math.min(titleHits.length * 4, 12);
    }
    if (topicHits.length > 0) {
      matchedFields.push('topics');
      textualScore += Math.min(topicHits.length * 4, 12);
    }
    if (descHits.length > 0) {
      matchedFields.push('description');
      textualScore += Math.min(descHits.length * 2, 8);
    }

    if (textualScore < MIN_TEXTUAL_THEME_EVIDENCE) {
      continue;
    }

    const scopePrior = rule.scopePriors?.[record.sourceScope] ?? 0;
    if (scopePrior > 0) {
      matchedFields.push('scope');
    }

    const combinedKeywords = [...new Set([...titleHits, ...topicHits, ...descHits])].slice(
      0,
      6,
    );

    scored.push({
      themeId: rule.id,
      score: textualScore + scopePrior,
      textualScore,
      matchedKeywords: combinedKeywords,
      matchedFields,
    });
  }

  if (scored.length === 0) {
    return {
      matches: [],
      themeIds: [],
      rejectedReason: 'no_theme_match',
      diagnosticDetail:
        'Evidência temática insuficiente no título, tópicos e descrição para classificação nas 7 categorias do Atlas.',
    };
  }

  scored.sort((a, b) => b.score - a.score || b.textualScore - a.textualScore || a.themeId.localeCompare(b.themeId));

  const top = scored[0];
  const secondaryThreshold = Math.max(5, Math.ceil(top.score * 0.55));
  const selected = scored
    .filter((entry, idx) => idx === 0 || entry.textualScore >= secondaryThreshold)
    .slice(0, MAX_THEMES_PER_ITEM);

  return {
    matches: selected,
    themeIds: selected.map((m) => m.themeId),
  };
}
