import {
  DOMAINS,
  EVAL_TIP_CLASSES_BY_FORMAT,
  FOCUS_ENUM,
  MAX_ACTIVITY_FOCUS,
  type DomainId,
} from "../lib/constants";
import {
  SUMMARY_ERROR_CLASSES,
  type ActivitySuggestionResult,
  type SummaryErrorClass,
  type SummarySkill,
} from "../lib/llm-schemas";
import type { Level, QuestionFormat } from "../lib/prisma";
import type { GeneratedDocMetadata } from "../types/domain";
import {
  MIN_VALID_QUESTIONS_FOR_GUIDED_PATH,
  type ActivityAggregates,
  type ErrorSample,
} from "./activity-aggregates";
import { DEFAULT_FOCUS_KEY, isDomainId } from "./activity-request";
import { SKILL_BY_FORMAT, type ActivitySummary } from "./activity-summary";
import { resolveErrorItemCap } from "./content-data";
import { isValidFocusKey } from "./focus";

// Subir a cada mudanca de prompt, entrada, saida ou trava.
export const ACTIVITY_SUGGESTION_VERSION = 3;

export const SUGGESTION_MAX_FOCUS_STREAK = 2;
// Quantas atividades anteriores com resumo entram no diagnostico.
export const SUGGESTION_PREVIOUS_SUMMARIES = 2;
export const SUGGESTION_MAX_TITLE_WORDS = 6;
// Um erro sozinho nao e padrao.
export const SUGGESTION_MIN_PATTERN_EXAMPLES = 2;
// O mesmo numero esta escrito em prompts/gen-content.md.
export const SUGGESTION_PATTERN_ITEMS = 3;
// Tetos da entrada: ela nao cresce com o uso.
export const SUGGESTION_MAX_SAMPLES = 15;
export const SUGGESTION_MAX_CANDIDATES = 15;
export const SUGGESTION_MAX_TOPICS_IN_PROMPT = 30;
export const SUGGESTION_MAX_SOURCE_TERMS = 15;
// Vocabulario geral e o foco padrao de quase toda atividade, nao um reforco:
// fica fora do teto de focos seguidos.
const FOCUS_STREAK_EXEMPT_KEYS = [DEFAULT_FOCUS_KEY];

export type ReseedTerm = {
  activityId: string;
  contentItemId: string;
  term: string | null;
  // Formatos em que errou ou ficou parcial: a volta do termo sai em outro.
  avoidFormats: QuestionFormat[];
};

// Confusao que se repete, de qualquer tipo, descrita pelo modelo em texto livre.
export type SuggestionErrorPattern = {
  description: string;
  examples: { answer: string; correction: string }[];
};

// Um tipo so: assunto novo, com os erros dentro. topic e o titulo do card, da
// modal e da atividade criada, e o tema da geracao de conteudo.
export type ActivitySuggestion = {
  version: number;
  generatedAt: string;
  // Diagnostico de onde saiu: diferente do gravado, a sugestao ficou para tras.
  diagnosisGeneratedAt: string;
  level: Level;
  model: string;
  domainKey: DomainId;
  topic: string;
  subtopics: string[];
  focusKeys: string[];
  reseedTerms: ReseedTerm[];
  errorPattern: SuggestionErrorPattern | null;
};

export type StoredLearningData = {
  aggregates?: ActivityAggregates;
  diagnosis?: ActivitySummary;
  suggestion?: ActivitySuggestion;
};

export type SuggestionEvidence = {
  activityId: string;
  aggregates: ActivityAggregates;
  diagnosis: ActivitySummary;
};

// Uma entrada por atividade do usuario, da mais nova para a mais antiga, com a
// atual primeiro. metadata null: lista ou material.
export type SuggestionHistoryEntry = {
  activityId: string;
  metadata: GeneratedDocMetadata | null;
};

// Lista ou material nao tem objetivo nem assunto: o modelo le o titulo e os
// termos e escolhe o objetivo.
export type SuggestionSource = {
  metadata: GeneratedDocMetadata | null;
  title: string | null;
  terms: string[];
};

export type ReseedCandidate = ReseedTerm & { index: number };

export type SuggestionRejection =
  | "below_evidence_floor"
  | "generation_failed"
  | "no_domain"
  | "missing_topic"
  | "title_too_long"
  | "topic_practiced"
  | "no_focus"
  | "moderation_rejected"
  | "focus_blocked";

export function readLearningData(value: unknown): StoredLearningData {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as StoredLearningData;
}

export function toSuggestionEvidence(
  activityId: string,
  data: StoredLearningData,
): SuggestionEvidence | null {
  const { aggregates, diagnosis } = data;
  if (!aggregates || !diagnosis) return null;
  return { activityId, aggregates, diagnosis };
}

export function hasSuggestionEvidence(evidence: SuggestionEvidence | null): boolean {
  if (!evidence) return false;
  const { validQuestions } = evidence.aggregates.coverage;
  return validQuestions >= MIN_VALID_QUESTIONS_FOR_GUIDED_PATH;
}

// Gravada de outra versao ou de outro diagnostico nao vale. Depois que o card
// saiu ela fica fixa: a modal mostra o mesmo titulo que a pessoa ja viu.
export function isSuggestionCurrent(
  data: StoredLearningData,
  isCardSent: boolean,
): boolean {
  const { suggestion, diagnosis } = data;
  if (suggestion?.version !== ACTIVITY_SUGGESTION_VERSION) return false;
  if (isCardSent) return true;
  return !!diagnosis && suggestion.diagnosisGeneratedAt === diagnosis.generatedAt;
}

export function hasSuggestionErrors(suggestion: ActivitySuggestion): boolean {
  return suggestion.reseedTerms.length > 0 || suggestion.errorPattern !== null;
}

export function normalizeTopic(value: string): string {
  return (
    value
      .normalize("NFD")
      // eslint-disable-next-line no-misleading-character-class
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim()
  );
}

// Sem janela: e o que impede a repeticao, a janela dos resumos so diagnostica.
// Da mais nova para a mais antiga.
export function listPracticedTopics(history: SuggestionHistoryEntry[]): string[] {
  const byKey = new Map<string, string>();
  for (const { metadata } of history) {
    if (!metadata?.topic) continue;
    const key = normalizeTopic(metadata.topic);
    if (!byKey.has(key)) byKey.set(key, metadata.topic);
  }
  return Array.from(byKey.values());
}

export function findBlockedFocusKeys(history: SuggestionHistoryEntry[]): string[] {
  const streak = history.slice(0, SUGGESTION_MAX_FOCUS_STREAK);
  if (streak.length < SUGGESTION_MAX_FOCUS_STREAK) return [];
  const [first, ...rest] = streak.map(({ metadata }) => metadata?.focusKeys ?? []);
  return first.filter(
    (key) =>
      !FOCUS_STREAK_EXEMPT_KEYS.includes(key) &&
      rest.every((keys) => keys.includes(key)),
  );
}

type AxisCell = {
  activityId: string;
  practiced: boolean;
  right: number;
  partial: number;
  wrong: number;
};

type SkillAxis = { axis: "skill"; skill: SummarySkill; byActivity: AxisCell[] };

type ErrorClassAxis = {
  axis: "error_class";
  errorClass: SummaryErrorClass;
  byActivity: { activityId: string; practiced: boolean; gapTerms: number }[];
};

export type SuggestionAxis = SkillAxis | ErrorClassAxis;

const SKILLS: SummarySkill[] = Array.from(new Set(Object.values(SKILL_BY_FORMAT)));

function toSkillCell(skill: SummarySkill, evidence: SuggestionEvidence): AxisCell {
  const cell = { activityId: evidence.activityId, practiced: false, right: 0, partial: 0, wrong: 0 };
  for (const { format, right, partial, wrong } of evidence.aggregates.format) {
    if (!format || SKILL_BY_FORMAT[format] !== skill) continue;
    cell.right += right;
    cell.partial += partial;
    cell.wrong += wrong;
  }
  cell.practiced = cell.right + cell.partial + cell.wrong > 0;
  return cell;
}

// Classe so e praticada se algum formato da atividade a exercita, ou se o resumo
// a achou: sem isso, ausencia de erro nao e melhora.
function isErrorClassPracticed(
  errorClass: SummaryErrorClass,
  evidence: SuggestionEvidence,
  gapTerms: number,
): boolean {
  if (gapTerms > 0) return true;
  if (errorClass === "unknown_term" || errorClass === "undetermined") {
    return evidence.aggregates.coverage.validQuestions > 0;
  }
  return evidence.aggregates.format.some(
    ({ format }) =>
      !!format &&
      EVAL_TIP_CLASSES_BY_FORMAT[format].some((tipClass) => tipClass === errorClass),
  );
}

function toErrorClassCell(
  errorClass: SummaryErrorClass,
  evidence: SuggestionEvidence,
): ErrorClassAxis["byActivity"][number] {
  const gap = evidence.diagnosis.gaps.find((g) => g.errorClass === errorClass);
  const gapTerms = gap?.terms.length ?? 0;
  return {
    activityId: evidence.activityId,
    practiced: isErrorClassPracticed(errorClass, evidence, gapTerms),
    gapTerms,
  };
}

// Da mais antiga para a atual. Eixo que nenhuma atividade praticou sai.
export function buildAxes(oldestFirst: SuggestionEvidence[]): SuggestionAxis[] {
  const skills: SuggestionAxis[] = SKILLS.map((skill) => ({
    axis: "skill" as const,
    skill,
    byActivity: oldestFirst.map((evidence) => toSkillCell(skill, evidence)),
  }));
  const classes: SuggestionAxis[] = SUMMARY_ERROR_CLASSES.map((errorClass) => ({
    axis: "error_class" as const,
    errorClass,
    byActivity: oldestFirst.map((evidence) => toErrorClassCell(errorClass, evidence)),
  }));
  return [...skills, ...classes].filter(({ byActivity }) =>
    byActivity.some(({ practiced }) => practiced),
  );
}

// Atual primeiro. O termo de uma anterior que ja voltou na atual nao volta de
// novo, e o mesmo termo em duas atividades entra uma vez, pela mais nova.
export function buildReseedCandidates(
  newestFirst: SuggestionEvidence[],
  currentTerms: string[],
): ReseedCandidate[] {
  const candidates: ReseedCandidate[] = [];
  const current = new Set(currentTerms.map(normalizeTopic));
  const seen = new Set<string>();
  newestFirst.forEach(({ activityId, aggregates }, position) => {
    for (const { contentItemId, term, formats } of aggregates.lexical) {
      if (!contentItemId) continue;
      const key = term ? normalizeTopic(term) : contentItemId;
      if (seen.has(key) || (position > 0 && current.has(key))) continue;
      seen.add(key);
      const index = candidates.length + 1;
      candidates.push({ index, activityId, contentItemId, term, avoidFormats: formats });
    }
  });
  return candidates.slice(0, SUGGESTION_MAX_CANDIDATES);
}

function toReseedTerm(candidate: ReseedCandidate): ReseedTerm {
  const { activityId, contentItemId, term, avoidFormats } = candidate;
  return { activityId, contentItemId, term, avoidFormats };
}

// Os indicados vem primeiro; depois completa o teto pela ordem.
export function pickReseedTerms(
  candidates: ReseedCandidate[],
  indexes: number[],
  cap: number,
): ReseedTerm[] {
  const indicated = indexes.flatMap((index) => candidates[index - 1] ?? []);
  return Array.from(new Set([...indicated, ...candidates]))
    .slice(0, cap)
    .map(toReseedTerm);
}

export function collectSamples(newestFirst: SuggestionEvidence[]): ErrorSample[] {
  return newestFirst
    .flatMap(({ aggregates }) => aggregates.errorSamples ?? [])
    .slice(0, SUGGESTION_MAX_SAMPLES);
}

export type SuggestionContext = {
  // null em lista e material: quem escolhe e o modelo.
  domainKey: DomainId | null;
  source: SuggestionSource;
  practicedTopics: string[];
  blockedFocusKeys: string[];
  candidates: ReseedCandidate[];
  samples: ErrorSample[];
  errorItemCap: number;
};

export function buildSuggestionContext(params: {
  source: SuggestionSource;
  history: SuggestionHistoryEntry[];
  newestFirst: SuggestionEvidence[];
  nextItemCount: number;
}): SuggestionContext {
  const { source, history, newestFirst, nextItemCount } = params;
  const domainKey = source.metadata?.domainKey ?? null;
  return {
    domainKey: isDomainId(domainKey) ? domainKey : null,
    source,
    practicedTopics: listPracticedTopics(history),
    blockedFocusKeys: findBlockedFocusKeys(history),
    candidates: buildReseedCandidates(newestFirst, source.terms),
    samples: collectSamples(newestFirst),
    errorItemCap: resolveErrorItemCap(nextItemCount),
  };
}

type SummaryReading = {
  activityId: string;
  isCurrent: boolean;
  context: ActivityAggregates["context"];
  isPartial: boolean;
  validQuestions: number;
  score: number;
  confidence: ActivitySummary["confidence"];
  strengths: { skill: SummarySkill; terms: number }[];
  gaps: { errorClass: SummaryErrorClass; terms: number }[];
  formatReadings: ActivitySummary["formatReadings"];
};

type NumberedSample = ErrorSample & { index: number };

export type SuggestionInput = {
  current: {
    domain: string | null;
    topic: string | null;
    title: string | null;
    focusKeys: string[];
    // So em lista e material, no lugar do assunto.
    terms: string[];
  };
  // Vazio quando o objetivo ja esta definido.
  domainOptions: { key: string; label: string }[];
  summaries: SummaryReading[];
  axes: SuggestionAxis[];
  practicedTopics: string[];
  blockedFocusKeys: string[];
  focusOptions: { key: string; label: string }[];
  reseedCandidates: { index: number; term: string | null }[];
  errorSamples: NumberedSample[];
};

function toSummaryReading(
  evidence: SuggestionEvidence,
  isCurrent: boolean,
): SummaryReading {
  const { activityId, aggregates, diagnosis } = evidence;
  return {
    activityId,
    isCurrent,
    context: aggregates.context,
    isPartial: aggregates.isPartial,
    validQuestions: aggregates.coverage.validQuestions,
    score: aggregates.score,
    confidence: diagnosis.confidence,
    strengths: diagnosis.strengths.map(({ skill, terms }) => ({ skill, terms: terms.length })),
    gaps: diagnosis.gaps.map(({ errorClass, terms }) => ({ errorClass, terms: terms.length })),
    formatReadings: diagnosis.formatReadings,
  };
}

function toCurrentInput(context: SuggestionContext): SuggestionInput["current"] {
  const { metadata, title, terms } = context.source;
  return {
    domain: metadata?.domain ?? null,
    topic: metadata?.topic ?? null,
    title,
    focusKeys: metadata?.focusKeys ?? [],
    terms: metadata ? [] : terms.slice(0, SUGGESTION_MAX_SOURCE_TERMS),
  };
}

// Os resumos vao da mais antiga para a atual, a mesma ordem das colunas dos eixos.
export function buildSuggestionInput(
  context: SuggestionContext,
  newestFirst: SuggestionEvidence[],
): SuggestionInput {
  const oldestFirst = [...newestFirst].reverse();
  const currentId = newestFirst[0]?.activityId;
  return {
    current: toCurrentInput(context),
    domainOptions: context.domainKey
      ? []
      : DOMAINS.map(({ id, label }) => ({ key: id, label })),
    summaries: oldestFirst.map((e) => toSummaryReading(e, e.activityId === currentId)),
    axes: buildAxes(oldestFirst),
    practicedTopics: context.practicedTopics.slice(0, SUGGESTION_MAX_TOPICS_IN_PROMPT),
    blockedFocusKeys: context.blockedFocusKeys,
    focusOptions: FOCUS_ENUM.map(({ key, labelPt }) => ({ key, label: labelPt })),
    reseedCandidates: context.candidates.map(({ index, term }) => ({ index, term })),
    errorSamples: context.samples.map((sample, i) => ({ index: i + 1, ...sample })),
  };
}

export function resolveFocusKeys(
  focusKeys: string[],
  blocked: string[],
): string[] {
  const valid = Array.from(new Set(focusKeys.filter(isValidFocusKey)))
    .filter((key) => !blocked.includes(key))
    .slice(0, MAX_ACTIVITY_FOCUS);
  if (valid.length > 0) return valid;
  return blocked.includes(DEFAULT_FOCUS_KEY) ? [] : [DEFAULT_FOCUS_KEY];
}

function isTopicPracticed(topic: string, practicedTopics: string[]): boolean {
  const key = normalizeTopic(topic);
  return practicedTopics.some((practiced) => normalizeTopic(practiced) === key);
}

function findTopicRejection(
  topic: string,
  practicedTopics: string[],
): SuggestionRejection | null {
  if (!topic) return "missing_topic";
  if (topic.split(/\s+/).length > SUGGESTION_MAX_TITLE_WORDS) return "title_too_long";
  return isTopicPracticed(topic, practicedTopics) ? "topic_practiced" : null;
}

// So vale com exemplos de termos diferentes: errar o mesmo termo duas vezes e
// problema com o termo, nao um padrao.
export function resolveErrorPattern(
  result: ActivitySuggestionResult["errorPattern"],
  samples: ErrorSample[],
): SuggestionErrorPattern | null {
  const description = result?.description.trim();
  if (!result || !description) return null;
  const byTerm = new Map<string, ErrorSample>();
  for (const index of result.exampleIndexes) {
    const sample = samples[index - 1];
    if (!sample) continue;
    const key = normalizeTopic(sample.term ?? sample.correction);
    if (!byTerm.has(key)) byTerm.set(key, sample);
  }
  if (byTerm.size < SUGGESTION_MIN_PATTERN_EXAMPLES) return null;
  const examples = Array.from(byTerm.values()).map(({ answer, correction }) => ({
    answer,
    correction,
  }));
  return { description, examples };
}

// Sugestao antes da moderacao, de onde saem os subtopicos.
export type SuggestionDraft = Pick<
  ActivitySuggestion,
  "domainKey" | "topic" | "focusKeys" | "reseedTerms" | "errorPattern"
>;

export function resolveSuggestionDraft(
  result: ActivitySuggestionResult,
  context: SuggestionContext,
): SuggestionDraft | SuggestionRejection {
  const domainKey = context.domainKey ?? result.domainKey;
  if (!isDomainId(domainKey)) return "no_domain";
  const topic = result.topic.trim().replace(/\.$/, "");
  const rejection = findTopicRejection(topic, context.practicedTopics);
  if (rejection) return rejection;
  const focusKeys = resolveFocusKeys(result.focusKeys, context.blockedFocusKeys);
  if (focusKeys.length === 0) return "no_focus";
  const errorPattern = resolveErrorPattern(result.errorPattern, context.samples);
  const termCap = context.errorItemCap - (errorPattern ? SUGGESTION_PATTERN_ITEMS : 0);
  const reseedTerms = pickReseedTerms(
    context.candidates,
    result.reseedIndexes,
    Math.max(0, termCap),
  );
  return { domainKey, topic, focusKeys, reseedTerms, errorPattern };
}

export function completeSuggestion(params: {
  draft: SuggestionDraft;
  subtopics: string[] | null;
  evidence: SuggestionEvidence;
  level: Level;
  model: string;
  generatedAt: Date;
}): ActivitySuggestion | SuggestionRejection {
  const { draft, subtopics, evidence, level, model, generatedAt } = params;
  if (!subtopics?.length) return "moderation_rejected";
  return {
    version: ACTIVITY_SUGGESTION_VERSION,
    generatedAt: generatedAt.toISOString(),
    diagnosisGeneratedAt: evidence.diagnosis.generatedAt,
    level,
    model,
    subtopics,
    ...draft,
  };
}

// No uso, com o historico de agora: a sugestao pode ter envelhecido (atividade
// do mesmo assunto criada a mao depois dela).
export function revalidateSuggestion(
  suggestion: ActivitySuggestion,
  history: SuggestionHistoryEntry[],
): SuggestionRejection | null {
  if (isTopicPracticed(suggestion.topic, listPracticedTopics(history))) {
    return "topic_practiced";
  }
  const blocked = findBlockedFocusKeys(history);
  return suggestion.focusKeys.some((key) => blocked.includes(key)) ? "focus_blocked" : null;
}
