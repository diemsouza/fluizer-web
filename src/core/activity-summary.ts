import type {
  ActivitySummaryResult,
  SummaryErrorClass,
  SummaryFormatMeaning,
  SummaryFormatSignal,
  SummarySkill,
} from "../lib/llm-schemas";
import type { EvalTipClass, QuestionFormat } from "../lib/prisma";
import {
  isValidAttempt,
  listAttempts,
  MIN_VALID_QUESTIONS_FOR_GUIDED_PATH,
  type ActivityAggregates,
  type AggregateQuestion,
  type Attempt,
  type ExclusionReason,
} from "./activity-aggregates";

// Subir a cada mudanca de prompt, entrada ou formato da saida.
export const ACTIVITY_SUMMARY_VERSION = 2;

// Os mesmos tetos estao escritos em prompts/activity-summary.md.
export const SUMMARY_MAX_STRENGTHS = 3;
export const SUMMARY_MAX_GAPS = 3;
export const SUMMARY_MAX_LINES_PER_FINDING = 5;
export const SUMMARY_MAX_REVIEW_TERMS = 8;
export const SUMMARY_MAX_FORMAT_READINGS = 3;

// A habilidade depende so do formato: vai pronta na entrada e confere a saida.
// Audio vem antes de escolher e montar: o que limita ali e o ouvido.
const SKILL_BY_FORMAT: Record<QuestionFormat, SummarySkill> = {
  choice: "recognition",
  image_recognition: "recognition",
  recall_inverted: "recognition",
  recall: "production",
  gap_fill: "production",
  scenario: "production",
  image_transcription: "production",
  open_text: "production",
  open_question: "production",
  word_order: "sentence_building",
  audio_choice: "listening",
  audio_transcription: "listening",
  audio_translation: "listening",
  audio_word_order: "listening",
};

type SummaryLine = {
  line: number;
  term: string | null;
  attemptCount: number;
  attempts: {
    format: QuestionFormat | null;
    skill: SummarySkill | null;
    status: Attempt["status"];
    errorClass: EvalTipClass | null;
    answer: string | null;
  }[];
};

type SummaryDoubt = {
  line: number | null;
  term: string | null;
  text: string;
  isExcluded: boolean;
  exclusionReasons: ExclusionReason[];
};

export type ActivitySummaryInput = {
  context: ActivityAggregates["context"];
  isPartial: boolean;
  coverage: ActivityAggregates["coverage"];
  counts: {
    byErrorClass: ActivityAggregates["form"];
    byFormat: ActivityAggregates["format"];
    byTerm: { term: string | null; wrong: number; partial: number }[];
  };
  questions: SummaryLine[];
  doubts: SummaryDoubt[];
};

export type SummaryTerm = {
  // So para depurar contra a entrada da mesma execucao: a posicao muda entre elas.
  line: number;
  contentItemId: string | null;
  term: string | null;
};

export type ActivitySummary = {
  version: number;
  generatedAt: string;
  // Agregado de onde saiu: diferente do gravado, o resumo ficou para tras.
  aggregatesGeneratedAt: string;
  model: string;
  confidence: "low" | "normal";
  strengths: { skill: SummarySkill; terms: SummaryTerm[] }[];
  gaps: { errorClass: SummaryErrorClass; terms: SummaryTerm[] }[];
  reviewTerms: SummaryTerm[];
  formatReadings: {
    strongerFormat: QuestionFormat;
    weakerFormat: QuestionFormat;
    meaning: SummaryFormatMeaning;
    signal: SummaryFormatSignal;
  }[];
};

export type ActivityEvidence = {
  aggregates: ActivityAggregates;
  questions: AggregateQuestion[];
};

// Uma entrada por pergunta, na ordem da primeira tentativa valida. O numero da
// linha e a posicao aqui, e e por ele que o modelo aponta o termo.
function groupValidAttempts(questions: AggregateQuestion[]): Attempt[][] {
  const groups = new Map<string, Attempt[]>();
  for (const attempt of listAttempts(questions).filter(isValidAttempt)) {
    const { id } = attempt.question;
    groups.set(id, [...(groups.get(id) ?? []), attempt]);
  }
  return Array.from(groups.values());
}

function toSummaryLine(attempts: Attempt[], index: number): SummaryLine {
  const { term, attemptCount } = attempts[0].question;
  return {
    line: index + 1,
    term,
    attemptCount,
    attempts: attempts.map(({ format, status, evalTipClass, answer }) => ({
      format,
      skill: format && SKILL_BY_FORMAT[format],
      status,
      errorClass: evalTipClass,
      answer,
    })),
  };
}

export function buildActivitySummaryInput(
  evidence: ActivityEvidence,
): ActivitySummaryInput {
  const { aggregates, questions } = evidence;
  const groups = groupValidAttempts(questions);
  const lineByQuestion = new Map(
    groups.map((group, index) => [group[0].question.id, index + 1]),
  );
  const termByQuestion = new Map(questions.map(({ id, term }) => [id, term]));
  return {
    context: aggregates.context,
    isPartial: aggregates.isPartial,
    coverage: aggregates.coverage,
    counts: {
      byErrorClass: aggregates.form,
      byFormat: aggregates.format,
      byTerm: aggregates.lexical.map(({ term, wrong, partial }) => ({
        term,
        wrong,
        partial,
      })),
    },
    questions: groups.map(toSummaryLine),
    doubts: aggregates.doubts.map((doubt) => ({
      line: lineByQuestion.get(doubt.questionId) ?? null,
      term: termByQuestion.get(doubt.questionId) ?? null,
      text: doubt.text,
      isExcluded: doubt.isExcluded,
      exclusionReasons: doubt.exclusionReasons,
    })),
  };
}

// Linha que nao existe e descartada; o mesmo item em duas linhas sai uma vez.
function resolveTerms(
  lines: number[],
  groups: Attempt[][],
  max: number,
): SummaryTerm[] {
  const terms = new Map<string, SummaryTerm>();
  for (const line of lines) {
    const question = groups[line - 1]?.[0].question;
    if (!question) continue;
    const { id, contentItemId, term } = question;
    const key = contentItemId ?? id;
    if (!terms.has(key)) terms.set(key, { line, contentItemId, term });
  }
  return Array.from(terms.values()).slice(0, max);
}

function hasRightAttempt(
  attempts: Attempt[] | undefined,
  skill: SummarySkill,
): boolean {
  return (attempts ?? []).some(
    ({ status, format }) =>
      status === "right" && !!format && SKILL_BY_FORMAT[format] === skill,
  );
}

function resolveFormatReadings(
  readings: ActivitySummaryResult["formatReadings"],
  aggregates: ActivityAggregates,
): ActivitySummary["formatReadings"] {
  const practiced = new Set(aggregates.format.map(({ format }) => format));
  return readings
    .filter(
      ({ strongerFormat, weakerFormat }) =>
        strongerFormat !== weakerFormat &&
        practiced.has(strongerFormat) &&
        practiced.has(weakerFormat),
    )
    .slice(0, SUMMARY_MAX_FORMAT_READINGS);
}

export function resolveActivitySummary(params: {
  result: ActivitySummaryResult;
  evidence: ActivityEvidence;
  model: string;
  generatedAt: Date;
}): ActivitySummary {
  const { result, evidence, model, generatedAt } = params;
  const { aggregates, questions } = evidence;
  const groups = groupValidAttempts(questions);
  const toTerms = (lines: number[]): SummaryTerm[] =>
    resolveTerms(lines, groups, SUMMARY_MAX_LINES_PER_FINDING);
  const isLow =
    aggregates.coverage.validQuestions < MIN_VALID_QUESTIONS_FOR_GUIDED_PATH;
  return {
    version: ACTIVITY_SUMMARY_VERSION,
    generatedAt: generatedAt.toISOString(),
    aggregatesGeneratedAt: aggregates.generatedAt,
    model,
    confidence: isLow ? "low" : "normal",
    strengths: result.strengths
      .map(({ skill, lines }) => ({
        skill,
        terms: toTerms(
          lines.filter((line) => hasRightAttempt(groups[line - 1], skill)),
        ),
      }))
      .filter(({ terms }) => terms.length > 0)
      .slice(0, SUMMARY_MAX_STRENGTHS),
    gaps: result.gaps
      .map(({ errorClass, lines }) => ({ errorClass, terms: toTerms(lines) }))
      .filter(({ terms }) => terms.length > 0)
      .slice(0, SUMMARY_MAX_GAPS),
    reviewTerms: resolveTerms(
      result.reviewLines,
      groups,
      SUMMARY_MAX_REVIEW_TERMS,
    ),
    formatReadings: resolveFormatReadings(result.formatReadings, aggregates),
  };
}
