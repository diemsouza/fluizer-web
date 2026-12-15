import { z } from "zod";
import type { AnswerType, Question, QuestionStatus } from "./prisma";

export type ScoreMetadata = {
  attemptCount?: number;
  wrongCount?: number;
  revisionCount?: number;
  rightCount?: number;
  partialCount?: number;
  audioRightCount?: number;
  audioWrongCount?: number;
  audioPartialCount?: number;
  audioPlayedCount?: number;
  imageMismatch?: boolean;
  imageMismatchReason?: string;
  questionMismatch?: boolean;
  questionMismatchReason?: string;
};

const scoreWeightsSchema = z
  .object({
    right: z.number().min(0),
    partial: z.number().min(0),
    wrong: z.number().min(0),
    voiceAnswer: z.number().min(0),
    revision: z.number().min(0),
    revisionMax: z.number().min(0),
    listening: z.number().min(0),
    passiveCap: z.number().min(0),
  })
  .strict();

export type ScoreWeights = z.infer<typeof scoreWeightsSchema>;

export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = {
  right: 5,
  partial: 2,
  wrong: 0,
  voiceAnswer: 1,
  revision: 1,
  revisionMax: 3,
  listening: 1,
  passiveCap: 4,
};

// Mudar os pesos nao refaz nota gravada: depois do deploy, rodar
// scripts/recalculate-question-scores.sql com os mesmos valores.
export function parseScoreWeights(raw: string | undefined): ScoreWeights {
  if (!raw?.trim()) return DEFAULT_SCORE_WEIGHTS;
  try {
    const overrides = scoreWeightsSchema.partial().parse(JSON.parse(raw));
    return { ...DEFAULT_SCORE_WEIGHTS, ...overrides };
  } catch (err) {
    console.error("[parseScoreWeights] invalid QUESTION_SCORE_WEIGHTS:", err);
    return DEFAULT_SCORE_WEIGHTS;
  }
}

const SCORE_WEIGHTS = parseScoreWeights(process.env.QUESTION_SCORE_WEIGHTS);
export const QUESTION_CAP = 10;
export const ACTIVITY_ELIGIBLE_SCORE = 7;

function omitZero(metadata: ScoreMetadata): ScoreMetadata {
  return Object.fromEntries(
    Object.entries(metadata).filter(
      ([, value]) =>
        value !== undefined && (typeof value !== "number" || value > 0),
    ),
  ) as ScoreMetadata;
}

// Monitoramento do image_transcription: a flag so liga, nunca volta a false,
// porque a mesma pergunta e avaliada de novo nas revisoes.
export function applyImageMismatch(
  metadata: ScoreMetadata,
  isMismatch: boolean,
  reason: string | null | undefined,
): ScoreMetadata {
  if (!isMismatch) return metadata;
  return {
    ...metadata,
    imageMismatch: true,
    imageMismatchReason: reason?.trim() || metadata.imageMismatchReason,
  };
}

// Enunciado que aceita como resposta completa algo menor que o termo
// ("desenhar" para draw pictures). Mesma regra da imagem: so liga.
export function applyQuestionMismatch(
  metadata: ScoreMetadata,
  isMismatch: boolean,
  reason: string | null | undefined,
): ScoreMetadata {
  if (!isMismatch) return metadata;
  return {
    ...metadata,
    questionMismatch: true,
    questionMismatchReason: reason?.trim() || metadata.questionMismatchReason,
  };
}

// A pergunta regenerada tem outro enunciado, outra imagem e outro audio: os
// avisos e a escuta da versao antiga nao valem mais.
export function clearContentMetadata(metadata: ScoreMetadata): ScoreMetadata {
  const {
    imageMismatch,
    imageMismatchReason,
    questionMismatch,
    questionMismatchReason,
    audioPlayedCount,
    ...rest
  } = metadata;
  return rest;
}

export function updateScoreMetadata(
  question: Pick<
    Question,
    "attemptCount" | "wrongCount" | "revisionCount" | "metadata"
  >,
  status: "right" | "partial" | "wrong",
  answerType: AnswerType,
  isRealRevision: boolean,
): ScoreMetadata {
  const current = (question.metadata as ScoreMetadata | null) ?? {};
  const isWrongOrPartial = status === "wrong" || status === "partial";

  return omitZero({
    ...current,
    attemptCount: (current.attemptCount ?? question.attemptCount) + 1,
    wrongCount:
      (current.wrongCount ?? question.wrongCount) +
      (isWrongOrPartial ? 1 : 0),
    revisionCount:
      (current.revisionCount ?? question.revisionCount) +
      (isRealRevision ? 1 : 0),
    rightCount: (current.rightCount ?? 0) + (status === "right" ? 1 : 0),
    partialCount:
      (current.partialCount ?? 0) + (status === "partial" ? 1 : 0),
    audioRightCount:
      (current.audioRightCount ?? 0) +
      (status === "right" && answerType === "audio" ? 1 : 0),
    audioWrongCount:
      (current.audioWrongCount ?? 0) +
      (status === "wrong" && answerType === "audio" ? 1 : 0),
    audioPartialCount:
      (current.audioPartialCount ?? 0) +
      (status === "partial" && answerType === "audio" ? 1 : 0),
  });
}

export function computeActivityScore(questionScores: number[]): number {
  if (questionScores.length === 0) return 0;
  const sum = questionScores.reduce((acc, s) => acc + s, 0);
  return Math.trunc((sum / questionScores.length) * 10) / 10;
}

// Nota da situacao atual mais os bonus, nunca a soma das tentativas: quem erra
// e depois acerta nao pode tirar mais que quem acerta de primeira. hasAudio
// false (sem audio na pergunta nem no feedback) concede o ponto de escuta.
export function computeQuestionScore(
  params: {
    status: QuestionStatus | null;
    answerType: AnswerType | null;
    metadata: ScoreMetadata;
    hasAudio: boolean;
  },
  weights: ScoreWeights = SCORE_WEIGHTS,
): number {
  const { status, answerType, metadata, hasAudio } = params;
  if (!status || status === "pending") return 0;
  const voice =
    status === "right" && answerType === "audio" ? weights.voiceAnswer : 0;
  const revision = Math.min(
    weights.revisionMax,
    (metadata.revisionCount ?? 0) * weights.revision,
  );
  const hasListened = !hasAudio || (metadata.audioPlayedCount ?? 0) > 0;
  const passive = Math.min(
    weights.passiveCap,
    revision + (hasListened ? weights.listening : 0),
  );
  return Math.min(QUESTION_CAP, weights[status] + voice + passive);
}
