import { norm } from '../../storage';
import { EXPLORE_THEMES, THEME_NAME_BY_ID } from '../data';
import type { ExploreThemeId } from '../types';
import { SOURCE_BY_ID } from './sources';
import type {
  CurationDropReason,
  ExploreSourceId,
  ExploreSourceScope,
  IntellectualDepthAssessment,
  IntellectualDepthDimension,
  NormalizedSyncRecord,
  RecencyEvaluationMode,
  RelevanceScoreBreakdown,
  SemanticItemAssessment,
  SemanticSuperficialityFlag,
  SourceCredibilityAssessment,
  SourceEditorialNature,
  ThemeMatchResult,
} from './types';

export interface QualityAssessmentResult {
  ok: boolean;
  reason?: Extract<
    CurationDropReason,
    | 'demo_excluded'
    | 'low_quality_title'
    | 'low_quality_description'
    | 'low_intellectual_depth'
    | 'insufficient_category_metadata'
  >;
  detail?: string;
}

const NATURE_LABELS_PT: Record<SourceEditorialNature, string> = {
  curated_editorial: 'publicação editorial curada',
  peer_academic: 'publicação acadêmica com revisão e resumo',
  established_journalism: 'veículo jornalístico consolidado',
  specialized_journalism: 'veículo jornalístico especializado',
  bibliographic_catalog: 'catálogo bibliográfico aberto',
  open_publishing: 'plataforma de publicação aberta comunitária',
  encyclopedic_reference: 'referência enciclopédica colaborativa',
  podcast_directory: 'diretório aberto de podcasts',
  open_media_archive: 'repositório audiovisual aberto',
};

const SCOPE_LABELS_PT: Record<ExploreSourceScope, string> = {
  broad_news: 'cobertura jornalística ampla',
  specialized_news: 'cobertura jornalística especializada',
  essays: 'ensaio ou artigo editorial',
  academic: 'publicação acadêmica com resumo',
  encyclopedic: 'verbete enciclopédico de referência',
  podcasts: 'episódio de podcast',
  documentaries: 'registro documental ou audiovisual',
  books: 'registro bibliográfico',
};

const SOURCE_NATURE_FALLBACK: Record<ExploreSourceId, SourceEditorialNature> = {
  'aeon-essays': 'curated_editorial',
  'quanta-magazine': 'curated_editorial',
  crossref: 'peer_academic',
  'dw-brasil': 'established_journalism',
  'agencia-brasil': 'established_journalism',
  'spaceflight-news': 'specialized_journalism',
  'open-library': 'bibliographic_catalog',
  'dev-to': 'open_publishing',
  'wikipedia-pt': 'encyclopedic_reference',
  'apple-podcasts': 'podcast_directory',
  'internet-archive': 'open_media_archive',
  'wikimedia-commons': 'open_media_archive',
};

const GENERIC_TITLE_RE =
  /^(?:sample|test|teste|untitled|sem\s+titulo|file|video|audio|clip|img|dsc|vid|recording|draft|placeholder|dummy)[\s._-]*\d*$/i;
const PURE_DIGITS_OR_SYMBOLS_RE = /^[\d\W_]+$/;
const FILE_EXT_TITLE_RE = /\.(?:mp4|webm|ogv|mov|mkv|mp3|wav|jpg|jpeg|png|pdf)$/i;
const PLACEHOLDER_DESC_RE =
  /(?:lorem\s+ipsum|no\s+description\s+available|test\s+description|sample\s+audio|sample\s+video|conteudo\s+ficticio|exemplo\s+ilustrativo)/i;

const CLICKBAIT_TITLE_OR_DESC_RE =
  /\b(?:top\s+\d+|(?:[3-9]|1\d)\s+(?:ways|reasons|things|tips|hacks|secrets|mistakes|tools|coisas|motivos|dicas|segredos|maneiras)|you\s+wont\s+believe|voce\s+nao\s+vai\s+acreditar|shocking|chocante|mind[\s-]?blowing|imperdivel|in\s+\d+\s+minutes|em\s+\d+\s+minutos|cheat\s+sheet|subscribe\s+now|assine\s+agora|buy\s+now|compre\s+agora|clique\s+aqui|click\s+here|promo(?:cao)?|desconto|free\s+course)\b/i;

const RAW_CLIP_OR_TEASER_RE =
  /\b(?:raw\s+footage|camera\s+test|unlisted\s+clip|trailer|teaser|vinheta)\b/i;

const DISAMBIGUATION_RE =
  /\b(?:pode\s+referir-se\s+a|desambiguacao|may\s+refer\s+to|disambiguation)\b/i;

const DEPTH_PATTERNS: Record<IntellectualDepthDimension, ReadonlyArray<RegExp>> = {
  analysis: [
    /\b(?:analisa|analise|explica|explicacao|investiga|examina|compreender|mecanismo|dinamica|processo|estrutura|funcionamento|como|porque)\b/,
    /\b(?:analyzes?|analysis|explains?|explanation|investigates?|examines?|explores?|mechanism|dynamics|framework|process|how|why)\b/,
  ],
  context: [
    /\b(?:contexto|historico|historica|perspectiva|debate|implicacoes|impacto|transformacao|evolucao|origens|seculo|contemporaneo|publico)\b/,
    /\b(?:context|historical|perspective|debate|implications|impact|transformation|evolution|origins|century|contemporary|society)\b/,
  ],
  argumentation: [
    /\b(?:argumenta|argumento|tese|conceito|teoria|principio|critica|paradoxo|dilema|etica|moral|hipotese|fundamento|questao|reflexao)\b/,
    /\b(?:argues?|argument|thesis|concept|theory|principle|critique|paradox|dilemma|ethics|moral|hypothesis|foundation|inquiry|philosophical)\b/,
  ],
  evidence: [
    /\b(?:estudo|pesquisa|dados|evidencia|evidencias|empirico|empirica|experimento|levantamento|observacao|arquivo|documento|documental|levantamentos|fontes|ensaio|monografia)\b/,
    /\b(?:study|research|data|evidence|empirical|experiment|experimental|survey|observation|archive|document|documentary|findings|essay|literature)\b/,
  ],
};

function extractAlnumWords(text: string): string[] {
  return norm(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
}

export function isPortugueseRecord(record: NormalizedSyncRecord): boolean {
  if (record.language === 'pt') return true;
  if (
    record.detectedLanguages?.some((l) =>
      /^(?:pt|por|pt-br|portuguese)$/i.test(l),
    )
  ) {
    return true;
  }
  if (
    record.language === 'en' ||
    (record.detectedLanguages && record.detectedLanguages.length > 0)
  ) {
    return false;
  }

  const isSynthetic =
    Boolean(record.hasSyntheticDescription) ||
    /^Autoria:\s/.test(record.description.trim());
  const rawCombined = isSynthetic
    ? `${record.title} ${record.rawTopics.join(' ')}`
    : `${record.title} ${record.description}`;
  if (/[ãõçáéíóúâêôà]/i.test(rawCombined)) {
    return true;
  }

  const words = new Set(extractAlnumWords(rawCombined));
  let ptHits = 0;
  for (const w of ['sobre', 'entre', 'para', 'como', 'historia', 'filosofia', 'ciencia', 'sociedade', 'edicao', 'obra', 'estudo', 'ensaio', 'publica', 'comportamento']) {
    if (words.has(w)) ptHits += 1;
  }
  return ptHits >= 2;
}

export function isDemoLikeRecord(record: NormalizedSyncRecord): boolean {
  const idLower = record.id.trim().toLowerCase();
  const extLower = record.externalId.trim().toLowerCase();
  if (idLower.startsWith('demo-') || extLower.startsWith('demo-')) {
    return true;
  }

  const normalizedTitle = norm(record.title);
  const normalizedSource = norm(record.sourceName);
  const normalizedDesc = norm(record.description);

  if (
    /\(\s*(?:exemplo|demo)\s*\)/.test(normalizedTitle) ||
    /\(\s*demo\s*\)/.test(normalizedSource) ||
    normalizedSource.includes('serie editorial atlas') ||
    normalizedDesc.includes('conteudo ficticio de demonstracao') ||
    normalizedDesc.includes('obra ficticia de demonstracao')
  ) {
    return true;
  }

  return false;
}

export function assessIntellectualDepth(
  record: NormalizedSyncRecord,
): IntellectualDepthAssessment {
  const normalizedTitle = norm(record.title);
  const normalizedDesc = norm(record.description);
  const combined = `${normalizedTitle} ${normalizedDesc}`.trim();

  const dimensions: IntellectualDepthDimension[] = [];
  (
    Object.keys(DEPTH_PATTERNS) as ReadonlyArray<IntellectualDepthDimension>
  ).forEach((dim) => {
    if (DEPTH_PATTERNS[dim].some((re) => re.test(combined))) {
      dimensions.push(dim);
    }
  });

  const descWords = extractAlnumWords(record.description);
  const uniqueDescWords = new Set(descWords).size;
  const lexicalDiversity =
    descWords.length > 0 ? uniqueDescWords / descWords.length : 0;

  const sentenceCount = record.description
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => extractAlnumWords(s).length >= 3).length;

  const hasExclamationHype =
    /!{2,}|\?!/.test(record.title) ||
    /!{2,}|\?!/.test(record.description);
  const isClickbaitOrHype =
    CLICKBAIT_TITLE_OR_DESC_RE.test(combined) || hasExclamationHype;

  // Detecta preenchimento artificial por lista de palavras-chave / hashtags / repetição
  const commaOrPipeSegments = record.description
    .split(/[,;|/#]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const hashtagCount = (record.description.match(/#/g) || []).length;
  const isTagListDump =
    hashtagCount >= 3 ||
    (commaOrPipeSegments.length >= 6 &&
      sentenceCount <= 1 &&
      !record.hasSyntheticDescription &&
      commaOrPipeSegments.every((seg) => extractAlnumWords(seg).length <= 3));
  const isRepetitiveStuffing =
    descWords.length >= 16 && lexicalDiversity < 0.52;
  const hasKeywordStuffing = isTagListDump || isRepetitiveStuffing;

  let penalty = 0;
  if (isClickbaitOrHype) penalty += 6;
  if (hasKeywordStuffing) penalty += 6;

  return {
    dimensions,
    isClickbaitOrHype,
    hasKeywordStuffing,
    lexicalDiversity,
    sentenceCount,
    penalty,
  };
}

export function evaluateSourceCredibility(
  record: NormalizedSyncRecord,
): SourceCredibilityAssessment {
  const def = SOURCE_BY_ID.get(record.sourceId);
  const nature =
    def?.editorialNature ?? SOURCE_NATURE_FALLBACK[record.sourceId] ?? 'open_publishing';
  const natureLabel = NATURE_LABELS_PT[nature];
  const hasAuthor = Boolean(record.author && record.author.trim());
  const hasDate = Boolean(record.publishedAt && record.publishedAt.trim());
  const hasTopics = record.rawTopics.length >= 1;
  const hasRichTopics = record.rawTopics.length >= 2;
  const isSynthetic =
    Boolean(record.hasSyntheticDescription) ||
    /^Autoria:\s/.test(record.description.trim());
  const depth = assessIntellectualDepth(record);
  const limitations: string[] = [];

  let baseScore = 8;
  let transparencyBonus = 0;
  let maxScore = 16;

  switch (nature) {
    case 'curated_editorial': {
      baseScore = 14;
      maxScore = 20;
      if (hasAuthor) transparencyBonus += 2;
      else limitations.push('autoria não informada no feed');
      if (hasDate) transparencyBonus += 2;
      if (hasTopics || depth.dimensions.length >= 2) transparencyBonus += 2;
      break;
    }
    case 'peer_academic': {
      baseScore = 12;
      maxScore = 19;
      const hasNamedJournal =
        Boolean(record.publisher?.trim()) ||
        (record.sourceName.trim() !== '' && record.sourceName.trim() !== 'Crossref');
      if (hasNamedJournal) transparencyBonus += 2;
      else limitations.push('periódico de origem não identificado');
      if (hasAuthor) transparencyBonus += 2;
      else limitations.push('autoria ausente no metadado acadêmico');
      if (record.description.trim().length >= 90 && !record.description.trim().endsWith('…')) {
        transparencyBonus += 2;
      } else {
        transparencyBonus += 1;
      }
      if (hasDate) transparencyBonus += 1;
      break;
    }
    case 'established_journalism': {
      baseScore = 13;
      maxScore = 18;
      if (hasDate) transparencyBonus += 2;
      else limitations.push('data de publicação não informada');
      if (hasAuthor || hasTopics) transparencyBonus += 2;
      if (record.description.trim().length >= 65) transparencyBonus += 1;
      break;
    }
    case 'specialized_journalism': {
      baseScore = 10;
      maxScore = 16;
      const hasDistinctOutlet =
        record.sourceName.trim() !== '' &&
        record.sourceName.trim() !== 'Spaceflight News API';
      if (hasDistinctOutlet) transparencyBonus += 2;
      if (hasAuthor) transparencyBonus += 2;
      if (hasDate && record.description.trim().length >= 65) transparencyBonus += 2;
      break;
    }
    case 'bibliographic_catalog': {
      baseScore = 9;
      maxScore = 17;
      if (hasAuthor) transparencyBonus += 2;
      else limitations.push('autoria não identificada');
      if (hasDate || record.editionInfo) transparencyBonus += 2;
      else limitations.push('ano ou edição não informados');
      if (!isSynthetic && record.description.trim().length >= 45) {
        transparencyBonus += 2;
      } else {
        limitations.push('sem sinopse editorial extensa além do registro catalográfico');
      }
      if (hasRichTopics || record.publisher) transparencyBonus += 2;
      break;
    }
    case 'open_publishing': {
      baseScore = 7;
      maxScore = 14;
      if (hasAuthor) transparencyBonus += 2;
      else limitations.push('autoria não identificada em publicação aberta');
      if (hasRichTopics) transparencyBonus += 2;
      if (depth.dimensions.length >= 2 && !depth.isClickbaitOrHype && !depth.hasKeywordStuffing) {
        transparencyBonus += 3;
      } else if (depth.dimensions.length >= 1 && !depth.isClickbaitOrHype) {
        transparencyBonus += 1;
      }
      limitations.push('plataforma aberta comunitária sem revisão editorial formal');
      break;
    }
    case 'encyclopedic_reference': {
      baseScore = 9;
      maxScore = 14;
      if (record.description.trim().length >= 110) transparencyBonus += 2;
      if (depth.dimensions.length >= 1) transparencyBonus += 2;
      if (hasDate) transparencyBonus += 1;
      limitations.push('verbete enciclopédico introdutório (não substitui ensaio analítico)');
      break;
    }
    case 'podcast_directory': {
      baseScore = 8;
      maxScore = 15;
      const hasShowName =
        hasAuthor ||
        (record.sourceName.trim() !== '' &&
          record.sourceName.trim() !== 'Apple Podcasts');
      if (hasShowName) transparencyBonus += 3;
      else limitations.push('programa de origem não identificado');
      if (hasDate && hasTopics) transparencyBonus += 2;
      if (record.description.trim().length >= 65) transparencyBonus += 2;
      break;
    }
    case 'open_media_archive': {
      baseScore = 6;
      maxScore = 13;
      const hasCreator =
        hasAuthor ||
        (record.sourceName.trim() !== 'Internet Archive' &&
          record.sourceName.trim() !== 'Wikimedia Commons');
      if (hasCreator) transparencyBonus += 3;
      else limitations.push('criador ou instituição não identificados');
      if (hasTopics) transparencyBonus += 2;
      if (hasDate && record.description.trim().length >= 60) transparencyBonus += 2;
      break;
    }
  }

  const score = Math.max(0, Math.min(maxScore, baseScore + transparencyBonus));

  return {
    nature,
    natureLabel,
    baseScore,
    transparencyBonus,
    score,
    maxScore,
    limitations,
  };
}

function parsePublishedTimestamp(publishedAt?: string): number | null {
  if (!publishedAt) return null;
  const trimmed = publishedAt.trim();
  if (/^\d{4}$/.test(trimmed)) {
    const year = Number(trimmed);
    return Date.UTC(year, 6, 1);
  }
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    return Date.UTC(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
    );
  }
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

export function assessCategorySpecificQuality(
  record: NormalizedSyncRecord,
  referenceDate: Date = new Date(),
): QualityAssessmentResult {
  const desc = record.description.trim();
  const descWords = extractAlnumWords(desc);
  const depth = assessIntellectualDepth(record);
  const sourceEval = evaluateSourceCredibility(record);

  if (
    (depth.isClickbaitOrHype &&
      (depth.dimensions.length === 0 || sourceEval.nature === 'open_publishing')) ||
    depth.hasKeywordStuffing
  ) {
    return {
      ok: false,
      reason: 'low_intellectual_depth',
      detail:
        'Conteúdo com sinais de apelo superficial, preenchimento de palavras-chave ou falta de substância analítica.',
    };
  }

  switch (record.type) {
    case 'noticia': {
      const pubMs = parsePublishedTimestamp(record.publishedAt);
      if (pubMs === null) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Notícia descartada por ausência de data de publicação verificável para aferir atualidade.',
        };
      }
      const ageDays = (referenceDate.getTime() - pubMs) / (1000 * 60 * 60 * 24);
      if (ageDays > 90) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Notícia descartada por estar fora da janela recente de atualidade (> 90 dias).',
        };
      }
      if (desc.length < 40 || descWords.length < 7) {
        return {
          ok: false,
          reason: 'low_quality_description',
          detail: 'Notícia com resumo insuficiente para contexto público.',
        };
      }
      return { ok: true };
    }

    case 'artigo': {
      if (sourceEval.nature === 'encyclopedic_reference') {
        if (desc.length < 65 || DISAMBIGUATION_RE.test(norm(desc))) {
          return {
            ok: false,
            reason: 'insufficient_category_metadata',
            detail:
              'Verbete enciclopédico curto demais ou página de desambiguação sem síntese conceitual.',
          };
        }
        return { ok: true };
      }

      if (sourceEval.nature === 'open_publishing') {
        if (!record.author?.trim()) {
          return {
            ok: false,
            reason: 'insufficient_category_metadata',
            detail:
              'Artigo de plataforma aberta sem autoria identificável.',
          };
        }
        if (desc.length < 50 || descWords.length < 8 || depth.dimensions.length === 0) {
          return {
            ok: false,
            reason: 'low_intellectual_depth',
            detail:
              'Post de plataforma aberta sem evidência suficiente de análise, explicação ou contexto.',
          };
        }
        return { ok: true };
      }

      if (sourceEval.nature === 'peer_academic') {
        const hasNamedJournal =
          Boolean(record.publisher?.trim()) ||
          (record.sourceName.trim() !== '' && record.sourceName.trim() !== 'Crossref');
        if (!record.author?.trim() && !hasNamedJournal) {
          return {
            ok: false,
            reason: 'insufficient_category_metadata',
            detail:
              'Artigo acadêmico sem autoria nem periódico identificável.',
          };
        }
        if (desc.length < 55 || descWords.length < 9) {
          return {
            ok: false,
            reason: 'low_quality_description',
            detail: 'Resumo acadêmico insuficiente para leitura contextualizada.',
          };
        }
        return { ok: true };
      }

      // curated_editorial e demais artigos
      if (
        !record.author?.trim() &&
        sourceEval.nature !== 'curated_editorial'
      ) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail: 'Artigo sem autoria nem publicação editorial identificável.',
        };
      }
      return { ok: true };
    }

    case 'podcast': {
      const hasShow =
        Boolean(record.author?.trim()) ||
        (record.sourceName.trim() !== '' &&
          record.sourceName.trim() !== 'Apple Podcasts');
      if (!hasShow) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Episódio de podcast descartado por não identificar o programa de origem.',
        };
      }
      if (
        desc.length < 45 ||
        descWords.length < 8 ||
        (RAW_CLIP_OR_TEASER_RE.test(norm(`${record.title} ${desc}`)) && desc.length < 95)
      ) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Episódio de podcast sem descrição suficiente sobre os temas discutidos.',
        };
      }
      return { ok: true };
    }

    case 'video': {
      const hasCreatorOrOrigin =
        Boolean(record.author?.trim()) ||
        (record.sourceName.trim() !== 'Internet Archive' &&
          record.sourceName.trim() !== 'Wikimedia Commons');
      if (!hasCreatorOrOrigin) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Vídeo/documentário descartado por não identificar criador, instituição ou acervo de origem.',
        };
      }
      if (
        desc.length < 45 ||
        descWords.length < 8 ||
        RAW_CLIP_OR_TEASER_RE.test(norm(`${record.title} ${desc}`))
      ) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Vídeo/documentário sem descrição contextual relevante ou registro bruto sem contexto.',
        };
      }
      return { ok: true };
    }

    case 'livro': {
      if (!record.author?.trim()) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail: 'Livro descartado por ausência de autoria identificada.',
        };
      }
      if (!record.publishedAt?.trim() && !record.editionInfo?.trim()) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Livro descartado por ausência de identificação clara da edição ou ano de publicação.',
        };
      }

      const isSynthetic =
        Boolean(record.hasSyntheticDescription) ||
        /^Autoria:\s/.test(desc);
      const isPt = isPortugueseRecord(record);

      if (isSynthetic && !isPt) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Obra estrangeira sem sinopse/descrição editorial suficiente e sem registro em português.',
        };
      }
      const hasPortugueseCatalogVerification =
        isPt && Boolean(record.publisher?.trim()) && record.rawTopics.length >= 1;
      const hasPortuguesePublisherAndTitleContext =
        isPt &&
        Boolean(record.publisher?.trim()) &&
        extractAlnumWords(record.title).length >= 3;
      if (
        isSynthetic &&
        record.rawTopics.length < 2 &&
        !hasPortugueseCatalogVerification &&
        !hasPortuguesePublisherAndTitleContext
      ) {
        return {
          ok: false,
          reason: 'insufficient_category_metadata',
          detail:
            'Registro bibliográfico sem sinopse nem assuntos suficientes para recomendar a leitura.',
        };
      }
      if (desc.length < 36 || descWords.length < 6) {
        return {
          ok: false,
          reason: 'low_quality_description',
          detail: 'Livro sem informações descritivas suficientes.',
        };
      }
      return { ok: true };
    }
  }
}

export function assessRecordQuality(
  record: NormalizedSyncRecord,
): QualityAssessmentResult {
  if (isDemoLikeRecord(record)) {
    return {
      ok: false,
      reason: 'demo_excluded',
      detail: 'Conteúdo demonstrativo excluído das recomendações sincronizadas.',
    };
  }

  const title = record.title.trim();
  const titleWords = extractAlnumWords(title);

  if (
    title.length < 6 ||
    GENERIC_TITLE_RE.test(title) ||
    PURE_DIGITS_OR_SYMBOLS_RE.test(title) ||
    /^https?:\/\//i.test(title) ||
    FILE_EXT_TITLE_RE.test(title) ||
    titleWords.length === 0
  ) {
    return {
      ok: false,
      reason: 'low_quality_title',
      detail: 'Título ausente, genérico ou insuficiente para curadoria.',
    };
  }

  const singleWordAllowed =
    record.type === 'livro' || record.sourceScope === 'encyclopedic';
  if (
    titleWords.length < 2 &&
    !(singleWordAllowed && titleWords[0].length >= 5)
  ) {
    return {
      ok: false,
      reason: 'low_quality_title',
      detail: 'Título curto demais sem contexto suficiente.',
    };
  }

  const description = record.description.trim();
  const descWords = extractAlnumWords(description);
  if (
    description.length < 28 ||
    descWords.length < 5 ||
    PLACEHOLDER_DESC_RE.test(norm(description))
  ) {
    return {
      ok: false,
      reason: 'low_quality_description',
      detail: 'Descrição ausente, muito curta ou de preenchimento genérico.',
    };
  }

  return { ok: true };
}

export function resolveRecencyMode(
  record: NormalizedSyncRecord,
): RecencyEvaluationMode {
  if (record.type === 'noticia') {
    return 'news_decay';
  }
  if (
    record.type === 'livro' ||
    record.type === 'video' ||
    record.sourceScope === 'academic' ||
    record.sourceScope === 'encyclopedic'
  ) {
    return 'timeless_or_longform';
  }
  return 'article_decay';
}

export function evaluateRecencyScore(
  record: NormalizedSyncRecord,
  referenceDate: Date = new Date(),
): { score: number; mode: RecencyEvaluationMode } {
  const mode = resolveRecencyMode(record);
  const pubMs = parsePublishedTimestamp(record.publishedAt);

  if (pubMs === null) {
    if (mode === 'news_decay') return { score: 1, mode };
    if (mode === 'article_decay') return { score: 4, mode };
    return { score: 6, mode };
  }

  const ageDays = Math.max(
    0,
    (referenceDate.getTime() - pubMs) / (1000 * 60 * 60 * 24),
  );

  if (mode === 'news_decay') {
    if (ageDays <= 2) return { score: 12, mode };
    if (ageDays <= 5) return { score: 10, mode };
    if (ageDays <= 14) return { score: 7, mode };
    if (ageDays <= 30) return { score: 4, mode };
    if (ageDays <= 90) return { score: 2, mode };
    return { score: 1, mode };
  }

  if (mode === 'article_decay') {
    if (ageDays <= 30) return { score: 12, mode };
    if (ageDays <= 90) return { score: 10, mode };
    if (ageDays <= 365) return { score: 8, mode };
    if (ageDays <= 365 * 3) return { score: 6, mode };
    return { score: 4, mode };
  }

  // Livros, documentários, artigos acadêmicos e verbetes preservam validade temporal
  if (ageDays <= 365) return { score: 11, mode };
  if (ageDays <= 365 * 5) return { score: 10, mode };
  return { score: 9, mode };
}

export function scoreCuratedCandidate(
  record: NormalizedSyncRecord,
  themeMatches: ReadonlyArray<ThemeMatchResult>,
  referenceDate: Date = new Date(),
): RelevanceScoreBreakdown {
  const title = record.title.trim();
  const titleWords = extractAlnumWords(title);
  const depth = assessIntellectualDepth(record);
  const sourceEval = evaluateSourceCredibility(record);

  // 1. Title quality (0-12): clareza descritiva sem premiar sensacionalismo
  let titleQuality = 6;
  if (title.length >= 18 && title.length <= 120) titleQuality += 3;
  else if (title.length > 120) titleQuality += 1;
  if (titleWords.length >= 4) titleQuality += 2;
  else if (titleWords.length >= 2) titleQuality += 1;
  const isAllCaps = title === title.toUpperCase() && /[A-Z]/.test(title);
  if (!isAllCaps && !title.endsWith('…')) titleQuality += 1;
  if (isAllCaps) titleQuality -= 2;
  if (depth.isClickbaitOrHype) titleQuality -= 3;
  titleQuality = Math.max(0, Math.min(12, titleQuality));

  // 2. Description quality & intellectual depth (0-28):
  //    não confunde tamanho longo com profundidade; premia análise, contexto,
  //    argumentação e evidências com diversidade lexical.
  const desc = record.description.trim();
  const descWords = extractAlnumWords(desc);
  const isSynthetic =
    Boolean(record.hasSyntheticDescription) || /^Autoria:\s/.test(desc);

  // Clareza concisa (0-8): estabiliza em descrições objetivas bem estruturadas
  let clarityPts = 0;
  if (desc.length >= 90 && descWords.length >= 12) clarityPts += 4;
  else if (desc.length >= 50 && descWords.length >= 8) clarityPts += 3;
  else clarityPts += 1;

  if (depth.lexicalDiversity >= 0.72 && descWords.length >= 10) clarityPts += 2;
  else if (depth.lexicalDiversity >= 0.58) clarityPts += 1;

  if (depth.sentenceCount >= 2 || (depth.sentenceCount >= 1 && descWords.length >= 10)) {
    clarityPts += 2;
  }

  // Sinais verificáveis de profundidade intelectual (0-14): 4 dimensões * 3.5 pts
  const depthPts = Math.min(
    14,
    Math.round(depth.dimensions.length * 3.5),
  );

  // Substância editorial (0-6)
  const substancePts = isSynthetic ? 2 : 6;

  const descriptionQuality = Math.max(
    0,
    Math.min(28, clarityPts + depthPts + substancePts - depth.penalty),
  );

  // 3. Source reliability (0-20): avaliação diferenciada por natureza editorial + metadados
  const sourceReliability = sourceEval.score;

  // 4. Theme alignment (0-20): evidência temática real sem forçar múltiplos temas
  const topThemeScore = themeMatches[0]?.score ?? 0;
  const secondaryThemes = Math.max(0, themeMatches.length - 1);
  const themeAlignment = Math.max(
    0,
    Math.min(
      20,
      Math.round(topThemeScore * 1.45) + Math.min(4, secondaryThemes * 2),
    ),
  );

  // 5. Recency (0-12)
  const { score: recency, mode: recencyMode } = evaluateRecencyScore(
    record,
    referenceDate,
  );

  // 6. Metadata richness & book language priority (0-8)
  let metadataRichness = 0;
  if (record.type === 'livro') {
    if (record.author && record.author.trim()) metadataRichness += 2;
    if (record.publishedAt?.trim() || record.editionInfo?.trim()) {
      metadataRichness += 2;
    }
    if (record.rawTopics.length >= 2) metadataRichness += 1;
    // Prioriza edição/registro em português quando confiável; obras estrangeiras
    // com descrição real e metadados completos permanecem elegíveis com +1
    if (isPortugueseRecord(record)) metadataRichness += 3;
    else if (!isSynthetic) metadataRichness += 1;
  } else {
    if (record.author && record.author.trim()) metadataRichness += 3;
    if (record.rawTopics.length >= 2) metadataRichness += 3;
    else if (record.rawTopics.length === 1) metadataRichness += 2;
    if (record.publishedAt && record.publishedAt.trim()) metadataRichness += 2;
  }

  const total = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        titleQuality +
          descriptionQuality +
          sourceReliability +
          themeAlignment +
          recency +
          metadataRichness,
      ),
    ),
  );

  return {
    total,
    titleQuality,
    descriptionQuality,
    sourceReliability,
    themeAlignment,
    recency,
    metadataRichness,
    recencyMode,
  };
}

function buildIntellectualContributionClause(
  record: NormalizedSyncRecord,
  depth: IntellectualDepthAssessment,
  sourceEval: SourceCredibilityAssessment,
): string {
  if (sourceEval.nature === 'encyclopedic_reference') {
    return 'oferece síntese introdutória de referência sobre o assunto (escopo enciclopédico, sem aprofundamento analítico próprio)';
  }

  const isSynthetic =
    Boolean(record.hasSyntheticDescription) ||
    /^Autoria:\s/.test(record.description.trim());
  if (record.type === 'livro' && isSynthetic) {
    return 'traz obra bibliográfica com autoria e edição identificadas nos metadados (limitação: resumo restrito aos assuntos catalogados, sem sinopse extensa)';
  }

  const dims = new Set(depth.dimensions);
  if (dims.has('analysis') && dims.has('evidence')) {
    return 'apresenta análise explicativa apoiada em estudo, dados ou registros citados na descrição';
  }
  if (dims.has('argumentation') && dims.has('context')) {
    return 'discute conceitos ou argumentos situando o tema em contexto histórico ou social';
  }
  if (dims.has('analysis') && dims.has('argumentation')) {
    return 'articula explicação e discussão conceitual com base no resumo disponível';
  }
  if (dims.has('analysis')) {
    return 'propõe abordagem explicativa e analítica sobre o fenômeno tratado';
  }
  if (dims.has('context')) {
    return 'oferece contextualização histórica, cultural ou social relevante para o tema';
  }
  if (dims.has('evidence')) {
    return 'apoia-se em pesquisa, levantamento ou registro documental indicado pela fonte';
  }
  if (dims.has('argumentation')) {
    return 'aborda conceitos e perspectivas reflexivas ligadas ao tema';
  }
  if (record.type === 'noticia') {
    return 'acompanha acontecimento ou debate público recente registrado pela cobertura jornalística';
  }
  return 'apresenta introdução descritiva compatível com o tema segundo os metadados disponíveis';
}

export function buildTransparentEditorialNote(
  record: NormalizedSyncRecord,
  themeMatches: ReadonlyArray<ThemeMatchResult>,
  breakdown: RelevanceScoreBreakdown,
): string {
  const themeNames = themeMatches
    .map((m) => THEME_NAME_BY_ID[m.themeId])
    .filter(Boolean);
  const themeText =
    themeNames.length > 0 ? themeNames.join(' e ') : 'tema identificado por regras';

  const signals = [
    ...new Set([
      ...themeMatches.flatMap((m) => m.matchedKeywords),
      ...record.rawTopics,
    ]),
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  const signalPart =
    signals.length > 0 ? ` (sinais verificáveis: ${signals.join(', ')})` : '';
  const scopeLabel = SCOPE_LABELS_PT[record.sourceScope] || record.sourceScope;
  const sourceEval = evaluateSourceCredibility(record);
  const depth = assessIntellectualDepth(record);
  const contribution = buildIntellectualContributionClause(
    record,
    depth,
    sourceEval,
  );

  const metaBits: string[] = [];
  if (record.author) metaBits.push(`autoria: ${record.author}`);
  if (record.editionInfo) metaBits.push(record.editionInfo);
  else if (record.publishedAt) metaBits.push(`data: ${record.publishedAt}`);
  const metaSuffix = metaBits.length > 0 ? ` · ${metaBits.join(' · ')}` : '';

  const limitations = [...sourceEval.limitations];
  if (record.type === 'livro' && !isPortugueseRecord(record)) {
    limitations.push('obra registrada em idioma estrangeiro');
  }
  const limitationNote =
    limitations.length > 0
      ? ` Limitação registrada nos metadados: ${[...new Set(limitations)].slice(0, 2).join('; ')}.`
      : '';

  return (
    `Tema no Atlas: ${themeText}${signalPart}. ` +
    `Contribuição intelectual: ${contribution}. ` +
    `Seleção por Classificação automática por regras no Atlas — fonte ${record.sourceName} (${scopeLabel} · ${sourceEval.natureLabel})${metaSuffix}; ` +
    `pontuação objetiva ${breakdown.total}/100.` +
    limitationNote
  );
}

export const SEMANTIC_MIN_ADJUSTMENT = -18;
export const SEMANTIC_MAX_ADJUSTMENT = 15;

const OFFICIAL_THEME_ID_SET = new Set<ExploreThemeId>(
  EXPLORE_THEMES.map((t) => t.id),
);

const VALID_SUPERFICIALITY_FLAGS = new Set<SemanticSuperficialityFlag>([
  'none',
  'promotional',
  'clickbait',
  'hollow',
]);

const FORBIDDEN_EDITORIAL_CLAIMS_RE =
  /\b(?:imperd[ií]vel|genial|obra-prima|revolucion[aá]ri[oa]|melhor\s+do\s+mundo|curadoria\s+humana)\b|https?:\/\//i;

export interface SemanticValidationResult {
  ok: boolean;
  value?: SemanticItemAssessment;
  reason?: string;
}

export function validateSemanticItemAssessment(
  raw: unknown,
): SemanticValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      reason: 'Avaliação semântica ausente ou em formato não estruturado.',
    };
  }

  const o = raw as Record<string, unknown>;
  const id = typeof o.id === 'string' ? o.id.trim() : '';
  if (!id) {
    return { ok: false, reason: 'ID ausente na avaliação semântica.' };
  }

  if (!Array.isArray(o.themeIds) || o.themeIds.length < 1 || o.themeIds.length > 3) {
    return {
      ok: false,
      reason: 'themeIds deve conter entre 1 e 3 temas oficiais do Explore.',
    };
  }

  const validatedThemes: ExploreThemeId[] = [];
  for (const t of o.themeIds) {
    if (typeof t !== 'string' || !OFFICIAL_THEME_ID_SET.has(t as ExploreThemeId)) {
      return {
        ok: false,
        reason: `Tema inválido ou inexistente na avaliação semântica: ${String(t)}.`,
      };
    }
    const themeId = t as ExploreThemeId;
    if (!validatedThemes.includes(themeId)) {
      validatedThemes.push(themeId);
    }
  }
  if (validatedThemes.length < 1 || validatedThemes.length > 3) {
    return {
      ok: false,
      reason: 'Quantidade inválida de temas únicos na avaliação semântica.',
    };
  }

  if (
    typeof o.semanticContextScore !== 'number' ||
    !Number.isFinite(o.semanticContextScore) ||
    o.semanticContextScore < 0 ||
    o.semanticContextScore > 10
  ) {
    return {
      ok: false,
      reason: 'semanticContextScore fora do intervalo permitido (0–10).',
    };
  }

  if (
    typeof o.depthQualityScore !== 'number' ||
    !Number.isFinite(o.depthQualityScore) ||
    o.depthQualityScore < 0 ||
    o.depthQualityScore > 10
  ) {
    return {
      ok: false,
      reason: 'depthQualityScore fora do intervalo permitido (0–10).',
    };
  }

  if (
    typeof o.superficialityFlag !== 'string' ||
    !VALID_SUPERFICIALITY_FLAGS.has(o.superficialityFlag as SemanticSuperficialityFlag)
  ) {
    return {
      ok: false,
      reason: `superficialityFlag inválido: ${String(o.superficialityFlag)}.`,
    };
  }

  const editorialSummary =
    typeof o.editorialSummary === 'string'
      ? o.editorialSummary.replace(/\s+/g, ' ').trim()
      : '';
  if (
    editorialSummary.length < 12 ||
    editorialSummary.length > 320 ||
    !/[a-zA-ZÀ-ÿ]{3,}/.test(editorialSummary) ||
    FORBIDDEN_EDITORIAL_CLAIMS_RE.test(editorialSummary)
  ) {
    return {
      ok: false,
      reason:
        'editorialSummary ausente, fora dos limites (12–320 caracteres) ou com alegação não permitida.',
    };
  }

  return {
    ok: true,
    value: {
      id,
      themeIds: validatedThemes,
      semanticContextScore: o.semanticContextScore,
      depthQualityScore: o.depthQualityScore,
      superficialityFlag: o.superficialityFlag as SemanticSuperficialityFlag,
      editorialSummary,
    },
  };
}

export function computeSemanticScoreAdjustment(
  assessment: SemanticItemAssessment,
): number {
  const contextDelta = (assessment.semanticContextScore - 5) * 1.4; // -7 .. +7
  const depthDelta = (assessment.depthQualityScore - 5) * 1.6; // -8 .. +8
  let rawDelta = contextDelta + depthDelta; // -15 .. +15

  switch (assessment.superficialityFlag) {
    case 'promotional':
      rawDelta = Math.min(rawDelta - 10, -10);
      break;
    case 'hollow':
      rawDelta = Math.min(rawDelta - 12, -12);
      break;
    case 'clickbait':
      rawDelta = Math.min(rawDelta - 16, -16);
      break;
    case 'none':
      break;
  }

  return Math.max(
    SEMANTIC_MIN_ADJUSTMENT,
    Math.min(SEMANTIC_MAX_ADJUSTMENT, Math.round(rawDelta)),
  );
}

export interface SemanticScoreFusionResult {
  breakdown: RelevanceScoreBreakdown;
  rejectedBySuperficiality: boolean;
  rejectionDetail?: string;
}

export function fuseSemanticScoreBreakdown(
  record: NormalizedSyncRecord,
  baselineBreakdown: RelevanceScoreBreakdown,
  assessment: SemanticItemAssessment,
  minRelevanceScore = 44,
): SemanticScoreFusionResult {
  const baselineTotal = baselineBreakdown.total;
  const semanticAdjustment = computeSemanticScoreAdjustment(assessment);
  const fusedTotal = Math.max(
    0,
    Math.min(100, Math.round(baselineTotal + semanticAdjustment)),
  );

  // Preserva integralmente os critérios objetivos determinísticos (credibilidade, recência e metadados)
  const breakdown: RelevanceScoreBreakdown = {
    ...baselineBreakdown,
    total: fusedTotal,
    baselineTotal,
    semanticAdjustment,
    curationMethod: 'rules+semantic',
  };

  const sourceEval = evaluateSourceCredibility(record);
  let rejectedBySuperficiality = false;
  let rejectionDetail: string | undefined;

  if (assessment.superficialityFlag === 'clickbait') {
    if (
      fusedTotal < minRelevanceScore ||
      baselineTotal < 65 ||
      sourceEval.nature === 'open_publishing'
    ) {
      rejectedBySuperficiality = true;
      rejectionDetail =
        'Conteúdo descartado por sinal semântico de clickbait aliado à pontuação determinística insuficiente.';
    }
  } else if (assessment.superficialityFlag === 'hollow') {
    if (
      fusedTotal < minRelevanceScore ||
      assessment.depthQualityScore <= 3 ||
      baselineTotal < 58
    ) {
      rejectedBySuperficiality = true;
      rejectionDetail =
        'Conteúdo descartado por avaliação semântica de baixa substância (hollow) sem base determinística suficiente.';
    }
  } else if (assessment.superficialityFlag === 'promotional') {
    if (fusedTotal < minRelevanceScore || baselineTotal < 56) {
      rejectedBySuperficiality = true;
      rejectionDetail =
        'Conteúdo descartado por caráter promocional sem relevância editorial suficiente.';
    }
  }

  return {
    breakdown,
    rejectedBySuperficiality,
    rejectionDetail,
  };
}

export function buildHybridEditorialNote(
  record: NormalizedSyncRecord,
  themeMatches: ReadonlyArray<ThemeMatchResult>,
  breakdown: RelevanceScoreBreakdown,
  semanticAssessment?: SemanticItemAssessment,
): string {
  if (!semanticAssessment) {
    return buildTransparentEditorialNote(record, themeMatches, breakdown);
  }

  const check = validateSemanticItemAssessment(semanticAssessment);
  if (!check.ok || !check.value) {
    return buildTransparentEditorialNote(record, themeMatches, breakdown);
  }

  const valid = check.value;
  const themeNames = themeMatches
    .map((m) => THEME_NAME_BY_ID[m.themeId])
    .filter(Boolean);
  const fallbackThemeNames = valid.themeIds
    .map((id) => THEME_NAME_BY_ID[id])
    .filter(Boolean);
  const resolvedThemes =
    themeNames.length > 0 ? themeNames : fallbackThemeNames;
  const themeText =
    resolvedThemes.length > 0
      ? resolvedThemes.join(' e ')
      : 'tema identificado por regras';

  const scopeLabel = SCOPE_LABELS_PT[record.sourceScope] || record.sourceScope;
  const sourceEval = evaluateSourceCredibility(record);
  const depth = assessIntellectualDepth(record);
  const contribution = buildIntellectualContributionClause(
    record,
    depth,
    sourceEval,
  );

  const summaryClean = valid.editorialSummary.replace(/[.!?]+$/, '');
  const metaBits: string[] = [];
  if (record.author) metaBits.push(`autoria: ${record.author}`);
  if (record.editionInfo) metaBits.push(record.editionInfo);
  else if (record.publishedAt) metaBits.push(`data: ${record.publishedAt}`);
  const metaSuffix = metaBits.length > 0 ? ` · ${metaBits.join(' · ')}` : '';

  const limitations = [...sourceEval.limitations];
  if (record.type === 'livro' && !isPortugueseRecord(record)) {
    limitations.push('obra registrada em idioma estrangeiro');
  }
  const limitationNote =
    limitations.length > 0
      ? ` Limitação registrada nos metadados: ${[...new Set(limitations)].slice(0, 2).join('; ')}.`
      : '';

  const baseScore = breakdown.baselineTotal ?? breakdown.total;
  const adj = breakdown.semanticAdjustment ?? 0;
  const adjLabel = adj >= 0 ? `+${adj}` : String(adj);

  return (
    `Tema no Atlas: ${themeText}. ` +
    `Leitura editorial: ${summaryClean}. ` +
    `Contribuição intelectual: ${contribution}. ` +
    `Seleção híbrida (regras + análise semântica no Atlas) — fonte ${record.sourceName} (${scopeLabel} · ${sourceEval.natureLabel})${metaSuffix}; ` +
    `pontuação ${breakdown.total}/100 (base ${baseScore}/100, ajuste semântico ${adjLabel}).` +
    limitationNote
  );
}

