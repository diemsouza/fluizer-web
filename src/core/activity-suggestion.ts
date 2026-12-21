import {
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
} from "./activity-aggregates";
import { DEFAULT_FOCUS_KEY, isDomainId } from "./activity-request";
import { SKILL_BY_FORMAT, type ActivitySummary } from "./activity-summary";
import { isValidFocusKey } from "./focus";

// Subir a cada mudanca de prompt, entrada, saida ou trava.
export const ACTIVITY_SUGGESTION_VERSION = 1;

export const SUGGESTION_MIN_RESEED_TERMS = 3;
export const SUGGESTION_MAX_RESEED_TERMS = 5;
// Com 2 seguidas no mesmo assunto, a proxima troca.
export const SUGGESTION_MAX_TOPIC_STREAK = 2;
export const SUGGESTION_MAX_FOCUS_STREAK = 2;
// Quantas atividades anteriores com resumo entram no diagnostico.
export const SUGGESTION_PREVIOUS_SUMMARIES = 2;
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

type SuggestionBase = {
  version: number;
  generatedAt: string;
  // Resumo de onde saiu: diferente do gravado, a sugestao ficou para tras.
  summaryGeneratedAt: string;
  level: Level;
  reseedTerms: ReseedTerm[];
};

// Atividade de texto: outro assunto ou subtopico dentro do mesmo objetivo.
export type TopicSuggestion = SuggestionBase & {
  kind: "topic";
  model: string;
  domainKey: DomainId;
  topicMode: ActivitySuggestionResult["topicMode"];
  topic: string;
  subtopics: string[];
  subtopic: string;
  focusKeys: string[];
};

// Lista ou material: nao tem objetivo nem assunto, volta a mesma fonte.
export type SourceSuggestion = SuggestionBase & {
  kind: "source";
  docId: string;
};

export type ActivitySuggestion = TopicSuggestion | SourceSuggestion;

export type StoredSummaryData = {
  aggregates?: ActivityAggregates;
  summary?: ActivitySummary;
  suggestion?: ActivitySuggestion;
};

export type SuggestionEvidence = {
  activityId: string;
  aggregates: ActivityAggregates;
  summary: ActivitySummary;
};

// Uma entrada por atividade do usuario, da mais nova para a mais antiga, com a
// atual primeiro. metadata null: lista ou material.
export type SuggestionHistoryEntry = {
  activityId: string;
  metadata: GeneratedDocMetadata | null;
};

export type PracticedTopic = { topic: string; subtopics: string[] };

export type ReseedCandidate = ReseedTerm & { index: number };

export type SuggestionRejection =
  | "below_evidence_floor"
  | "no_domain"
  | "no_reseed_terms"
  | "generation_failed"
  | "continue_blocked"
  | "missing_topic"
  | "topic_practiced"
  | "no_focus"
  | "moderation_rejected";

export function readSummaryData(value: unknown): StoredSummaryData {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as StoredSummaryData;
}

export function toSuggestionEvidence(
  activityId: string,
  data: StoredSummaryData,
): SuggestionEvidence | null {
  const { aggregates, summary } = data;
  if (!aggregates || !summary) return null;
  return { activityId, aggregates, summary };
}

export function hasSuggestionEvidence(evidence: SuggestionEvidence | null): boolean {
  if (!evidence) return false;
  const { validQuestions } = evidence.aggregates.coverage;
  return validQuestions >= MIN_VALID_QUESTIONS_FOR_GUIDED_PATH;
}

// Gravada de outra versao ou de outro resumo nao vale: o arquivamento refaz o resumo.
export function isSuggestionCurrent(data: StoredSummaryData): boolean {
  const { suggestion, summary } = data;
  if (!suggestion || !summary) return false;
  return (
    suggestion.version === ACTIVITY_SUGGESTION_VERSION &&
    suggestion.summaryGeneratedAt === summary.generatedAt
  );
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

function isSameTopic(
  metadata: GeneratedDocMetadata | null,
  current: GeneratedDocMetadata,
): boolean {
  return (
    metadata?.domainKey === current.domainKey &&
    normalizeTopic(metadata.topic) === normalizeTopic(current.topic)
  );
}

// Sem janela: e o que impede o looping, a janela dos resumos so diagnostica.
export function buildPracticedTopics(
  history: SuggestionHistoryEntry[],
  domainKey: string,
): PracticedTopic[] {
  const byTopic = new Map<string, PracticedTopic>();
  for (const { metadata } of history) {
    if (metadata?.domainKey !== domainKey || !metadata.topic) continue;
    const key = normalizeTopic(metadata.topic);
    const entry = byTopic.get(key) ?? { topic: metadata.topic, subtopics: [] };
    if (metadata.subtopic && !entry.subtopics.includes(metadata.subtopic)) {
      entry.subtopics.push(metadata.subtopic);
    }
    byTopic.set(key, entry);
  }
  return Array.from(byTopic.values());
}

export function listRemainingSubtopics(
  current: GeneratedDocMetadata,
  practiced: PracticedTopic[],
): string[] {
  const key = normalizeTopic(current.topic);
  const done = practiced.find(({ topic }) => normalizeTopic(topic) === key);
  const used = new Set((done?.subtopics ?? []).map(normalizeTopic));
  return (current.subtopics ?? []).filter((s) => !used.has(normalizeTopic(s)));
}

export function countTopicStreak(
  history: SuggestionHistoryEntry[],
  current: GeneratedDocMetadata,
): number {
  const breakAt = history.findIndex(({ metadata }) => !isSameTopic(metadata, current));
  return breakAt === -1 ? history.length : breakAt;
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

export function isTopicChangeRequired(
  remainingSubtopics: string[],
  topicStreak: number,
): boolean {
  return (
    remainingSubtopics.length === 0 || topicStreak >= SUGGESTION_MAX_TOPIC_STREAK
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
  const gap = evidence.summary.gaps.find((g) => g.errorClass === errorClass);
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

function findAvoidFormats(
  contentItemId: string,
  aggregates: ActivityAggregates,
): QuestionFormat[] {
  const lexical = aggregates.lexical.find((l) => l.contentItemId === contentItemId);
  return Array.from(new Set(lexical?.formats ?? []));
}

// Atual primeiro; o mesmo termo em duas atividades entra uma vez, pela mais nova.
export function buildReseedCandidates(
  newestFirst: SuggestionEvidence[],
): ReseedCandidate[] {
  const candidates: ReseedCandidate[] = [];
  const seen = new Set<string>();
  for (const { activityId, aggregates, summary } of newestFirst) {
    for (const { contentItemId, term } of summary.reviewTerms) {
      if (!contentItemId) continue;
      const key = term ? normalizeTopic(term) : contentItemId;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({
        index: candidates.length + 1,
        activityId,
        contentItemId,
        term,
        avoidFormats: findAvoidFormats(contentItemId, aggregates),
      });
    }
  }
  return candidates;
}

// Reforco e sempre minoria do que a proxima atividade vai ter.
export function resolveReseedCap(nextItemCount: number): number {
  const minority = Math.max(0, Math.floor((nextItemCount - 1) / 2));
  return Math.min(SUGGESTION_MAX_RESEED_TERMS, minority);
}

function toReseedTerm(candidate: ReseedCandidate): ReseedTerm {
  const { activityId, contentItemId, term, avoidFormats } = candidate;
  return { activityId, contentItemId, term, avoidFormats };
}

// Os indicados vem primeiro; faltando para o minimo, completa pela ordem.
export function pickReseedTerms(
  candidates: ReseedCandidate[],
  indexes: number[],
  cap: number,
): ReseedTerm[] {
  const picked: ReseedCandidate[] = [];
  for (const index of indexes) {
    const candidate = candidates[index - 1];
    if (candidate && !picked.includes(candidate)) picked.push(candidate);
  }
  const minimum = Math.min(SUGGESTION_MIN_RESEED_TERMS, cap);
  for (const candidate of candidates) {
    if (picked.length >= minimum) break;
    if (!picked.includes(candidate)) picked.push(candidate);
  }
  return picked.slice(0, cap).map(toReseedTerm);
}

export function buildSourceSuggestion(params: {
  evidence: SuggestionEvidence;
  docId: string;
  activeItemCount: number;
  level: Level;
  generatedAt: Date;
}): SourceSuggestion | SuggestionRejection {
  const { evidence, docId, activeItemCount, level, generatedAt } = params;
  const candidates = buildReseedCandidates([evidence]);
  const reseedTerms = pickReseedTerms(
    candidates,
    [],
    resolveReseedCap(activeItemCount),
  );
  if (reseedTerms.length === 0) return "no_reseed_terms";
  return {
    kind: "source",
    version: ACTIVITY_SUGGESTION_VERSION,
    generatedAt: generatedAt.toISOString(),
    summaryGeneratedAt: evidence.summary.generatedAt,
    level,
    reseedTerms,
    docId,
  };
}

export type TopicSuggestionContext = {
  domainKey: DomainId;
  current: GeneratedDocMetadata;
  practicedTopics: PracticedTopic[];
  remainingSubtopics: string[];
  topicStreak: number;
  isTopicChangeRequired: boolean;
  blockedFocusKeys: string[];
  candidates: ReseedCandidate[];
  reseedCap: number;
};

export function buildTopicSuggestionContext(params: {
  current: GeneratedDocMetadata;
  history: SuggestionHistoryEntry[];
  newestFirst: SuggestionEvidence[];
  nextItemCount: number;
}): TopicSuggestionContext | SuggestionRejection {
  const { current, history, newestFirst, nextItemCount } = params;
  if (!isDomainId(current.domainKey)) return "no_domain";
  const practicedTopics = buildPracticedTopics(history, current.domainKey);
  const remainingSubtopics = listRemainingSubtopics(current, practicedTopics);
  const topicStreak = countTopicStreak(history, current);
  return {
    domainKey: current.domainKey,
    current,
    practicedTopics,
    remainingSubtopics,
    topicStreak,
    isTopicChangeRequired: isTopicChangeRequired(remainingSubtopics, topicStreak),
    blockedFocusKeys: findBlockedFocusKeys(history),
    candidates: buildReseedCandidates(newestFirst),
    reseedCap: resolveReseedCap(nextItemCount),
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

export type TopicSuggestionInput = {
  current: Pick<GeneratedDocMetadata, "domain" | "topic" | "subtopic" | "focusKeys">;
  summaries: SummaryReading[];
  axes: SuggestionAxis[];
  practicedTopics: PracticedTopic[];
  remainingSubtopics: number;
  topicStreak: number;
  mustChangeTopic: boolean;
  blockedFocusKeys: string[];
  focusOptions: { key: string; label: string }[];
  reseedCandidates: { index: number; term: string | null; avoidFormats: QuestionFormat[] }[];
};

function toSummaryReading(
  evidence: SuggestionEvidence,
  isCurrent: boolean,
): SummaryReading {
  const { activityId, aggregates, summary } = evidence;
  return {
    activityId,
    isCurrent,
    context: aggregates.context,
    isPartial: aggregates.isPartial,
    validQuestions: aggregates.coverage.validQuestions,
    score: aggregates.score,
    confidence: summary.confidence,
    strengths: summary.strengths.map(({ skill, terms }) => ({ skill, terms: terms.length })),
    gaps: summary.gaps.map(({ errorClass, terms }) => ({ errorClass, terms: terms.length })),
    formatReadings: summary.formatReadings,
  };
}

// Os resumos vao da mais antiga para a atual, a mesma ordem das colunas dos eixos.
export function buildTopicSuggestionInput(
  context: TopicSuggestionContext,
  newestFirst: SuggestionEvidence[],
): TopicSuggestionInput {
  const oldestFirst = [...newestFirst].reverse();
  const currentId = newestFirst[0]?.activityId;
  return {
    current: {
      domain: context.current.domain,
      topic: context.current.topic,
      subtopic: context.current.subtopic,
      focusKeys: context.current.focusKeys,
    },
    summaries: oldestFirst.map((e) => toSummaryReading(e, e.activityId === currentId)),
    axes: buildAxes(oldestFirst),
    practicedTopics: context.practicedTopics,
    remainingSubtopics: context.remainingSubtopics.length,
    topicStreak: context.topicStreak,
    mustChangeTopic: context.isTopicChangeRequired,
    blockedFocusKeys: context.blockedFocusKeys,
    focusOptions: FOCUS_ENUM.map(({ key, labelPt }) => ({ key, label: labelPt })),
    reseedCandidates: context.candidates.map(({ index, term, avoidFormats }) => ({
      index,
      term,
      avoidFormats,
    })),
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

function isTopicPracticed(topic: string, practiced: PracticedTopic[]): boolean {
  const key = normalizeTopic(topic);
  return practiced.some((p) => normalizeTopic(p.topic) === key);
}

// Sugestao de texto antes da moderacao: em new_topic os subtopicos saem dela.
export type TopicSuggestionDraft = {
  topicMode: TopicSuggestion["topicMode"];
  topic: string;
  subtopics: string[];
  focusKeys: string[];
  reseedTerms: ReseedTerm[];
};

function resolveTopic(
  result: ActivitySuggestionResult,
  context: TopicSuggestionContext,
): Pick<TopicSuggestionDraft, "topic" | "subtopics"> | SuggestionRejection {
  if (result.topicMode === "continue") {
    if (context.isTopicChangeRequired) return "continue_blocked";
    return { topic: context.current.topic, subtopics: context.current.subtopics };
  }
  const topic = result.topic?.trim();
  if (!topic) return "missing_topic";
  if (isTopicPracticed(topic, context.practicedTopics)) return "topic_practiced";
  return { topic, subtopics: [] };
}

export function resolveTopicSuggestion(
  result: ActivitySuggestionResult,
  context: TopicSuggestionContext,
): TopicSuggestionDraft | SuggestionRejection {
  const topic = resolveTopic(result, context);
  if (typeof topic === "string") return topic;
  const focusKeys = resolveFocusKeys(result.focusKeys, context.blockedFocusKeys);
  if (focusKeys.length === 0) return "no_focus";
  return {
    topicMode: result.topicMode,
    ...topic,
    focusKeys,
    reseedTerms: pickReseedTerms(
      context.candidates,
      result.reseedIndexes,
      context.reseedCap,
    ),
  };
}

// continue: primeiro subtopico que resta; new_topic: o primeiro da moderacao,
// que ninguem praticou ainda.
export function completeTopicSuggestion(params: {
  draft: TopicSuggestionDraft;
  context: TopicSuggestionContext;
  moderatedSubtopics: string[] | null;
  evidence: SuggestionEvidence;
  level: Level;
  model: string;
  generatedAt: Date;
}): TopicSuggestion | SuggestionRejection {
  const { draft, context, moderatedSubtopics, evidence, level, model, generatedAt } =
    params;
  const isNew = draft.topicMode === "new_topic";
  const subtopics = isNew ? (moderatedSubtopics ?? []) : draft.subtopics;
  const subtopic = isNew ? subtopics[0] : context.remainingSubtopics[0];
  if (!subtopic) return isNew ? "moderation_rejected" : "continue_blocked";
  return {
    kind: "topic",
    version: ACTIVITY_SUGGESTION_VERSION,
    generatedAt: generatedAt.toISOString(),
    summaryGeneratedAt: evidence.summary.generatedAt,
    level,
    reseedTerms: draft.reseedTerms,
    model,
    domainKey: context.domainKey,
    topicMode: draft.topicMode,
    topic: draft.topic,
    subtopics,
    subtopic,
    focusKeys: draft.focusKeys,
  };
}
