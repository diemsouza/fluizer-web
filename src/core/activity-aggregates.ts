import type {
  EvalTipClass,
  Level,
  QuestionFormat,
  QuestionRatingKind,
  QuestionStatus,
} from "../lib/prisma";
import { ANSWER_LANGUAGE_BY_FORMAT } from "../lib/constants";
import type { ScoreMetadata } from "../lib/activity-score";
import type { GeneratedDocMetadata } from "../types/domain";
import { isUnknownAnswerText } from "./answer-language";
import { shouldRegenerateQuestion } from "./question-rating";

// Subir a cada mudanca de regra: diz de qual versao saiu cada linha do banco.
export const ACTIVITY_AGGREGATES_VERSION = 4;

// Poucos exemplos e curtos: sao o que a sugestao le para achar o que se repete,
// e a entrada dela tem tamanho estavel.
export const ERROR_SAMPLES_MAX = 10;
export const ERROR_SAMPLE_MAX_CHARS = 80;

type GradedStatus = Exclude<QuestionStatus, "pending">;

export type ExclusionReason =
  | "question_mismatch"
  | "image_mismatch"
  | "negative_rating"
  | "alternative_right";

// Estado de uma resposta, igual na linha atual da Question e no snapshotData.
export type AttemptState = {
  answeredAt: Date | null;
  questionFormat: QuestionFormat | null;
  status: QuestionStatus | null;
  evalTipClass: EvalTipClass | null;
  answer: string | null;
  answerKeys: string[];
  feedbackText: string | null;
  rating: boolean | null;
  ratingKind: QuestionRatingKind | null;
  metadata: unknown;
};

export type AggregateQuestion = AttemptState & {
  id: string;
  contentItemId: string | null;
  term: string | null;
  meaning: string | null;
  attemptCount: number;
  snapshots: {
    answeredAt: Date;
    questionFormat: QuestionFormat | null;
    status: QuestionStatus | null;
    rating: boolean | null;
    snapshotData: unknown;
  }[];
};

export type AggregateDoubt = {
  questionId: string | null;
  content: string;
  createdAt: Date;
};

export type ActivityAggregatesInput = {
  generatedAt: Date;
  score: number;
  level: Level;
  isPartial: boolean;
  questionsDelivered: number;
  docMetadata: unknown;
  questions: AggregateQuestion[];
  doubts: AggregateDoubt[];
};

export type LexicalAggregate = {
  contentItemId: string | null;
  term: string | null;
  meaning: string | null;
  wrong: number;
  partial: number;
  formats: QuestionFormat[];
};

export type ErrorSample = {
  term: string | null;
  errorClass: EvalTipClass | null;
  answer: string;
  correction: string;
};

export type ActivityAggregates = {
  version: number;
  generatedAt: string;
  // Primeira rodada ainda nao fechou: nao comparar com um consolidado completo.
  isPartial: boolean;
  score: number;
  context: {
    domain: string | null;
    topic: string | null;
    subtopic: string | null;
    focus: string[];
    level: Level;
  };
  lexical: LexicalAggregate[];
  form: {
    evalTipClass: EvalTipClass | "unclassified";
    wrong: number;
    partial: number;
  }[];
  format: {
    format: QuestionFormat | null;
    right: number;
    partial: number;
    wrong: number;
  }[];
  // Ausente em agregado gravado antes da versao 4.
  errorSamples?: ErrorSample[];
  doubts: {
    questionId: string;
    text: string;
    createdAt: string;
    // Tentativa sobre a qual a duvida foi feita; null se ela nao esta no historico.
    answeredAt: string | null;
    isExcluded: boolean;
    exclusionReasons: ExclusionReason[];
  }[];
  excluded: {
    questionId: string;
    answeredAt: string;
    reasons: ExclusionReason[];
  }[];
  coverage: {
    questionsDelivered: number;
    validAttempts: number;
    validQuestions: number;
    attemptsFound: number;
    attemptsCounted: number;
    orphanDoubts: number;
  };
};

export type Attempt = {
  question: AggregateQuestion;
  answeredAt: Date;
  format: QuestionFormat | null;
  status: GradedStatus;
  evalTipClass: EvalTipClass | null;
  answer: string | null;
  correction: string | null;
  reasons: ExclusionReason[];
};

function findExclusionReasons(state: AttemptState): ExclusionReason[] {
  const metadata = (state.metadata as ScoreMetadata | null) ?? {};
  const reasons: ExclusionReason[] = [];
  if (metadata.questionMismatch) reasons.push("question_mismatch");
  if (metadata.imageMismatch) reasons.push("image_mismatch");
  // Motivo de nivel (muito facil, muito dificil) nao e pergunta quebrada.
  if (
    state.rating === false &&
    shouldRegenerateQuestion(state.rating, state.ratingKind)
  ) {
    reasons.push("negative_rating");
  }
  if (state.status === "right" && state.evalTipClass === "alternative") {
    reasons.push("alternative_right");
  }
  return reasons;
}

// Todo corte de quantidade desta feature conta pergunta respondida valida
// (countValidQuestions), nunca pergunta entregue nem tentativa. A validade pode mudar depois da resposta, com o voto negativo.
export const MIN_VALID_QUESTIONS_FOR_MILESTONE = 10;
export const MIN_VALID_QUESTIONS_FOR_GUIDED_PATH = 8;

export function isValidAttempt(attempt: Attempt): boolean {
  return attempt.reasons.length === 0;
}

// Basta uma tentativa valida; repetir a mesma pergunta nao soma.
function countValidQuestions(attempts: Attempt[]): number {
  return new Set(
    attempts.filter(isValidAttempt).map(({ question }) => question.id),
  ).size;
}

// Sem answeredAt nao ha resposta: pergunta nova ou reaberta, cuja tentativa
// anterior ja esta no snapshot.
function toAttempt(
  question: AggregateQuestion,
  state: AttemptState,
): Attempt | null {
  const { answeredAt, status } = state;
  if (!answeredAt || !status || status === "pending") return null;
  return {
    question,
    answeredAt,
    format: state.questionFormat,
    status,
    evalTipClass: state.evalTipClass,
    answer: state.answer,
    correction: state.feedbackText?.trim() || state.answerKeys[0] || null,
    reasons: findExclusionReasons(state),
  };
}

function readSnapshotState(
  snapshot: AggregateQuestion["snapshots"][number],
): AttemptState {
  const data = (snapshot.snapshotData ?? {}) as Partial<AttemptState>;
  return {
    answeredAt: snapshot.answeredAt,
    questionFormat: snapshot.questionFormat,
    status: snapshot.status,
    rating: snapshot.rating,
    evalTipClass: data.evalTipClass ?? null,
    answer: data.answer ?? null,
    answerKeys: data.answerKeys ?? [],
    feedbackText: data.feedbackText ?? null,
    ratingKind: data.ratingKind ?? null,
    metadata: data.metadata ?? null,
  };
}

export function listAttempts(questions: AggregateQuestion[]): Attempt[] {
  return questions
    .flatMap((question) =>
      [...question.snapshots.map(readSnapshotState), question].map((state) =>
        toAttempt(question, state),
      ),
    )
    .filter((attempt) => attempt !== null)
    .sort((a, b) => a.answeredAt.getTime() - b.answeredAt.getTime());
}

function groupBy<T>(items: T[], getKey: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = getKey(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return Array.from(groups.values());
}

function countStatus(attempts: Attempt[], status: GradedStatus): number {
  return attempts.filter((attempt) => attempt.status === status).length;
}

function aggregateLexical(misses: Attempt[]): LexicalAggregate[] {
  return groupBy(
    misses,
    ({ question }) => question.contentItemId ?? question.id,
  )
    .map((group) => {
      const { contentItemId, term, meaning } = group[0].question;
      const formats = group.flatMap(({ format }) => (format ? [format] : []));
      return {
        contentItemId,
        term,
        meaning,
        wrong: countStatus(group, "wrong"),
        partial: countStatus(group, "partial"),
        formats: Array.from(new Set(formats)),
      };
    })
    .sort((a, b) => b.wrong + b.partial - (a.wrong + a.partial));
}

// Resposta em portugues nao mostra erro de ingles. As opcoes do audio_choice sao
// em portugues, mas o mapa nao marca o idioma dele.
function isEnglishAnswer(format: QuestionFormat | null): boolean {
  if (!format || format === "audio_choice") return false;
  return ANSWER_LANGUAGE_BY_FORMAT[format] !== "pt";
}

function toSampleText(value: string): string {
  const plain = value.replace(/[*_~]/g, "").replace(/\s+/g, " ").trim();
  return plain.slice(0, ERROR_SAMPLE_MAX_CHARS);
}

function toErrorSample(attempt: Attempt): ErrorSample | null {
  const { question, format, evalTipClass, answer, correction } = attempt;
  if (!answer?.trim() || !correction || !isEnglishAnswer(format)) return null;
  if (isUnknownAnswerText(answer)) return null;
  return {
    term: question.term,
    errorClass: evalTipClass,
    answer: toSampleText(answer),
    correction: toSampleText(correction),
  };
}

// Um por termo, o erro mais recente. Com classe gravada primeiro: diz mais que
// uma resposta sem relacao com o termo.
function collectErrorSamples(misses: Attempt[]): ErrorSample[] {
  const byTerm = new Map<string, ErrorSample>();
  for (const attempt of [...misses].reverse()) {
    const key = attempt.question.contentItemId ?? attempt.question.id;
    const sample = byTerm.has(key) ? null : toErrorSample(attempt);
    if (sample) byTerm.set(key, sample);
  }
  return Array.from(byTerm.values())
    .sort((a, b) => Number(!a.errorClass) - Number(!b.errorClass))
    .slice(0, ERROR_SAMPLES_MAX);
}

function aggregateForm(misses: Attempt[]): ActivityAggregates["form"] {
  return groupBy(misses, ({ evalTipClass }) => evalTipClass ?? "unclassified")
    .map((group) => ({
      evalTipClass: group[0].evalTipClass ?? ("unclassified" as const),
      wrong: countStatus(group, "wrong"),
      partial: countStatus(group, "partial"),
    }))
    .sort((a, b) => b.wrong + b.partial - (a.wrong + a.partial));
}

function aggregateFormat(attempts: Attempt[]): ActivityAggregates["format"] {
  return groupBy(attempts, ({ format }) => format ?? "").map((group) => ({
    format: group[0].format,
    right: countStatus(group, "right"),
    partial: countStatus(group, "partial"),
    wrong: countStatus(group, "wrong"),
  }));
}

// questionId aponta para a pergunta, que pode ter voltado em outro formato: a
// duvida e da ultima tentativa respondida antes dela.
function findDoubtAttempt(
  createdAt: Date,
  questionAttempts: Attempt[],
): Attempt | undefined {
  return questionAttempts.findLast(({ answeredAt }) => answeredAt <= createdAt);
}

// Defeito e da pergunta e vale para toda tentativa dela. Acerto por alternativa
// e resultado de uma tentativa: sozinho nao marca duvida.
function findQuestionDefects(questionAttempts: Attempt[]): ExclusionReason[] {
  const reasons = questionAttempts.flatMap((attempt) => attempt.reasons);
  return Array.from(new Set(reasons)).filter(
    (reason) => reason !== "alternative_right",
  );
}

function collectDoubts(
  doubts: AggregateDoubt[],
  questions: AggregateQuestion[],
  attempts: Attempt[],
): ActivityAggregates["doubts"] {
  const knownIds = new Set(questions.map((question) => question.id));
  return doubts.flatMap(({ questionId, content, createdAt }) => {
    if (!questionId || !knownIds.has(questionId)) return [];
    const questionAttempts = attempts.filter(
      ({ question }) => question.id === questionId,
    );
    const attempt = findDoubtAttempt(createdAt, questionAttempts);
    const exclusionReasons = findQuestionDefects(questionAttempts);
    return [
      {
        questionId,
        text: content,
        createdAt: createdAt.toISOString(),
        answeredAt: attempt?.answeredAt.toISOString() ?? null,
        isExcluded: exclusionReasons.length > 0,
        exclusionReasons,
      },
    ];
  });
}

// Lista e material nao tem objetivo nem assunto: so o nivel.
function buildContext(
  docMetadata: unknown,
  level: Level,
): ActivityAggregates["context"] {
  const metadata = (docMetadata ?? {}) as Partial<GeneratedDocMetadata>;
  return {
    domain: metadata.domain ?? null,
    topic: metadata.topic ?? null,
    subtopic: metadata.subtopic ?? null,
    focus: metadata.focus ?? [],
    level,
  };
}

// Diferente da nota, partial aqui e sinal proprio e nunca soma em wrong.
export function aggregateActivity(
  input: ActivityAggregatesInput,
): ActivityAggregates {
  const { generatedAt, score, level, docMetadata, questions } = input;
  const attempts = listAttempts(questions);
  const included = attempts.filter(isValidAttempt);
  const misses = included.filter(({ status }) => status !== "right");
  const doubts = collectDoubts(input.doubts, questions, attempts);
  return {
    version: ACTIVITY_AGGREGATES_VERSION,
    generatedAt: generatedAt.toISOString(),
    isPartial: input.isPartial,
    score,
    context: buildContext(docMetadata, level),
    lexical: aggregateLexical(misses),
    form: aggregateForm(misses),
    format: aggregateFormat(included),
    errorSamples: collectErrorSamples(misses),
    doubts,
    excluded: attempts
      .filter((attempt) => !isValidAttempt(attempt))
      .map(({ question, answeredAt, reasons }) => ({
        questionId: question.id,
        answeredAt: answeredAt.toISOString(),
        reasons,
      })),
    coverage: {
      questionsDelivered: input.questionsDelivered,
      validAttempts: included.length,
      validQuestions: countValidQuestions(attempts),
      attemptsFound: attempts.length,
      attemptsCounted: questions.reduce((sum, q) => sum + q.attemptCount, 0),
      orphanDoubts: input.doubts.length - doubts.length,
    },
  };
}
