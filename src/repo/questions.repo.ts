import {
  Question,
  QuestionFormat,
  QuestionStatus,
  AnswerType,
  QuestionType,
  AiProvider,
  EvalTipClass,
  QuestionRatingKind,
  Prisma,
} from "../lib/prisma";
import { prisma } from "../lib/prisma";
import { runSerializable } from "./serializable";
import {
  readQuestionRating,
  type QuestionRatingMark,
} from "../core/question-rating";

export type CreateQuestionData = {
  id?: string;
  question: string;
  answerKeys: string[];
  questionFormat?: QuestionFormat;
  questionOptions?: string[];
  term?: string;
  meaning?: string;
  termHint?: string;
  sourceContent?: string;
  contentItemId?: string;
  provider?: AiProvider;
  model?: string;
  questionImageMediaId?: string;
  questionImageDescription?: string;
  questionAudioMediaId?: string;
};

export type RegeneratedQuestionContent = Pick<
  CreateQuestionData,
  | "question"
  | "answerKeys"
  | "questionFormat"
  | "questionOptions"
  | "questionImageMediaId"
  | "questionImageDescription"
  | "questionAudioMediaId"
> & { metadata: Record<string, unknown> };

export async function findQuestionSnapshotFormats(
  questionId: string,
  userId: string,
): Promise<QuestionFormat[]> {
  const snapshots = await prisma.questionSnapshot.findMany({
    where: { questionId, userId, questionFormat: { not: null } },
    select: { questionFormat: true },
    distinct: ["questionFormat"],
  });
  return snapshots.flatMap((s) => (s.questionFormat ? [s.questionFormat] : []));
}

export async function createQuestions(
  activity: { id: string; userId: string },
  questions: CreateQuestionData[],
): Promise<void> {
  await prisma.question.createMany({
    data: questions.map((q) => ({
      ...(q.id ? { id: q.id } : {}),
      activityId: activity.id,
      userId: activity.userId,
      question: q.question,
      answerKeys: q.answerKeys,
      ...(q.questionFormat ? { questionFormat: q.questionFormat } : {}),
      questionOptions: q.questionOptions ?? [],
      term: q.term,
      meaning: q.meaning,
      provider: q.provider,
      model: q.model,
      termHint: q.termHint,
      sourceContent: q.sourceContent,
      contentItemId: q.contentItemId,
      questionImageMediaId: q.questionImageMediaId,
      questionImageDescription: q.questionImageDescription,
      questionAudioMediaId: q.questionAudioMediaId,
    })),
  });
}

export async function findQuestionScoresByActivity(
  activityId: string,
): Promise<{ score: number; reviewedAt: Date | null }[]> {
  return prisma.question.findMany({
    where: { activityId },
    select: { score: true, reviewedAt: true },
  });
}

const AGGREGATE_SELECT = {
  id: true,
  contentItemId: true,
  term: true,
  meaning: true,
  attemptCount: true,
  answeredAt: true,
  questionFormat: true,
  status: true,
  evalTipClass: true,
  answer: true,
  rating: true,
  ratingKind: true,
  metadata: true,
  snapshots: {
    select: {
      answeredAt: true,
      questionFormat: true,
      status: true,
      rating: true,
      snapshotData: true,
    },
  },
} satisfies Prisma.QuestionSelect;

export async function findQuestionsForAggregates(
  activityId: string,
  userId: string,
): Promise<Prisma.QuestionGetPayload<{ select: typeof AGGREGATE_SELECT }>[]> {
  return prisma.question.findMany({
    where: { activityId, userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: AGGREGATE_SELECT,
  });
}

export async function findNextUnansweredQuestion(
  activityId: string,
  lastQuestionId: string | null,
): Promise<Question | null> {
  return prisma.question.findFirst({
    where: {
      activityId,
      deletedAt: null,
      status: null,
      ...(lastQuestionId ? { NOT: { id: lastQuestionId } } : {}),
      activity: { deletedAt: null },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function findSm2EligibleQuestion(
  activityId: string,
  lastQuestionId: string | null,
): Promise<Question | null> {
  return prisma.question.findFirst({
    where: {
      activityId,
      deletedAt: null,
      nextRevisionAt: { lte: new Date() },
      ...(lastQuestionId ? { NOT: { id: lastQuestionId } } : {}),
    },
    orderBy: { nextRevisionAt: "asc" },
  });
}

export async function countSm2EligibleQuestions(
  activityId: string,
): Promise<number> {
  return prisma.question.count({
    where: {
      activityId,
      deletedAt: null,
      nextRevisionAt: { lte: new Date() },
    },
  });
}

export async function countAnsweredQuestions(
  activityId: string,
  userId: string,
): Promise<number> {
  return prisma.question.count({
    where: { activityId, userId, deletedAt: null, attemptCount: { gt: 0 } },
  });
}

// Respondidas na primeira rodada e ainda sem a revisao.
export async function findUnreviewedAnsweredQuestions(
  activityId: string,
  userId: string,
): Promise<{ contentItemId: string | null; questionFormat: QuestionFormat | null }[]> {
  return prisma.question.findMany({
    where: {
      activityId,
      userId,
      deletedAt: null,
      attemptCount: { gt: 0 },
      reviewedAt: null,
    },
    orderBy: { createdAt: "asc" },
    select: { contentItemId: true, questionFormat: true },
  });
}

export async function countReviewedQuestions(
  activityId: string,
  userId: string,
): Promise<number> {
  return prisma.question.count({
    where: { activityId, userId, deletedAt: null, reviewedAt: { not: null } },
  });
}

export async function countSm2EligibleQuestionsByUser(
  userId: string,
): Promise<number> {
  return prisma.question.count({
    where: {
      deletedAt: null,
      nextRevisionAt: { lte: new Date() },
      activity: { userId, status: "active", deletedAt: null },
    },
  });
}

export async function findNextGeneralQuestion(
  activityId: string,
  lastQuestionId: string | null,
): Promise<Question | null> {
  const now = new Date();
  const baseWhere = {
    activityId,
    deletedAt: null,
    ...(lastQuestionId ? { NOT: { id: lastQuestionId } } : {}),
  };

  const sm2Eligible = await prisma.question.findFirst({
    where: { ...baseWhere, nextRevisionAt: { lte: now } },
    orderBy: { nextRevisionAt: "asc" },
  });
  if (sm2Eligible) return sm2Eligible;

  const wrongOrPartial = await prisma.question.findFirst({
    where: { ...baseWhere, status: { in: ["wrong", "partial"] } },
    orderBy: { updatedAt: "asc" },
  });
  if (wrongOrPartial) return wrongOrPartial;

  return prisma.question.findFirst({
    where: baseWhere,
    orderBy: { updatedAt: "asc" },
  });
}

export async function findPendingQuestion(
  activityId: string,
): Promise<Question | null> {
  return prisma.question.findFirst({
    where: { activityId, status: "pending", deletedAt: null },
    orderBy: { updatedAt: "desc" },
  });
}

export async function countQuestionFormatsByActivity(
  activityId: string,
  userId: string,
): Promise<Partial<Record<QuestionFormat, number>>> {
  const groups = await prisma.question.groupBy({
    by: ["questionFormat"],
    where: { activityId, userId, deletedAt: null },
    _count: { _all: true },
  });
  const counts: Partial<Record<QuestionFormat, number>> = {};
  for (const group of groups) {
    if (group.questionFormat) counts[group.questionFormat] = group._count._all;
  }
  return counts;
}

export async function findQuestionById(id: string): Promise<Question | null> {
  return prisma.question.findFirst({ where: { id, deletedAt: null } });
}

export async function findLatestUnansweredQuestion(
  activityId: string,
): Promise<Question | null> {
  return prisma.question.findFirst({
    where: { activityId, status: null, deletedAt: null },
    orderBy: { createdAt: "desc" },
  });
}

export async function findUsedContentItemIds(
  activityId: string,
  userId: string,
): Promise<string[]> {
  const rows = await prisma.question.findMany({
    where: { activityId, userId, contentItemId: { not: null } },
    select: { contentItemId: true },
  });
  return rows.flatMap((row) => (row.contentItemId ? [row.contentItemId] : []));
}

export async function findUserQuestionById(
  id: string,
  userId: string,
): Promise<Pick<Question, "id" | "answeredAt" | "rating"> | null> {
  return prisma.question.findFirst({
    where: { id, userId, deletedAt: null },
    select: { id: true, answeredAt: true, rating: true },
  });
}

export type DoubtQuestion = Pick<
  Question,
  | "id"
  | "question"
  | "questionFormat"
  | "questionOptions"
  | "termHint"
  | "answerKeys"
  | "answer"
  | "status"
  | "questionImageDescription"
  | "feedbackText"
  | "feedbackTranslation"
  | "evalTip"
  | "evalTipClass"
>;

export async function findDoubtQuestion(
  id: string,
  userId: string,
): Promise<DoubtQuestion | null> {
  return prisma.question.findFirst({
    where: { id, userId, deletedAt: null },
    select: {
      id: true,
      question: true,
      questionFormat: true,
      questionOptions: true,
      termHint: true,
      answerKeys: true,
      answer: true,
      status: true,
      questionImageDescription: true,
      feedbackText: true,
      feedbackTranslation: true,
      evalTip: true,
      evalTipClass: true,
    },
  });
}

async function writeMessageRating(
  tx: Prisma.TransactionClient,
  message: { id: string; userId: string; metadata: Prisma.JsonValue },
  questionRating: QuestionRatingMark,
): Promise<void> {
  const { id, userId, metadata } = message;
  await tx.message.updateMany({
    where: { id, userId },
    data: {
      metadata: { ...(metadata as Prisma.JsonObject), questionRating },
    },
  });
}

export async function saveQuestionRating(params: {
  id: string;
  userId: string;
  messageId: string;
  rating: boolean;
  ratingKind: QuestionRatingKind | null;
  ratingNote: string | null;
  hasProblem: boolean;
}): Promise<boolean> {
  const { id, userId, messageId, hasProblem, ...data } = params;
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.question.updateMany({
      where: { id, userId, ratedAt: null, deletedAt: null },
      // O voto so liga a marca: false apagaria a que a avaliacao gravou.
      data: {
        ...data,
        ratedAt: new Date(),
        ...(hasProblem ? { regenerate: true } : {}),
      },
    });
    if (count === 0) return false;
    const message = await tx.message.findFirst({
      where: { id: messageId, userId },
      select: { id: true, userId: true, metadata: true },
    });
    if (message) {
      await writeMessageRating(tx, message, { rating: data.rating });
    }
    return true;
  });
}

export async function findFeedbackTranslationsByIds(
  ids: string[],
): Promise<Pick<Question, "id" | "feedbackTranslation">[]> {
  return prisma.question.findMany({
    where: { id: { in: ids } },
    select: { id: true, feedbackTranslation: true },
  });
}

export async function countQuestionsEligibleForAudioCleanup(
  threshold: Date,
): Promise<number> {
  return prisma.question.count({
    where: {
      deletedAt: null,
      OR: [
        { questionAudioMediaId: { not: null } },
        { feedbackAudioMediaId: { not: null } },
        { answerAudioMediaId: { not: null } },
      ],
      activity: {
        status: { in: ["archived", "cancelled"] },
        statusUpdatedAt: { lte: threshold },
        deletedAt: null,
      },
    },
  });
}

export async function findQuestionsEligibleForAudioCleanup(
  threshold: Date,
  limit: number,
): Promise<Question[]> {
  return prisma.question.findMany({
    where: {
      deletedAt: null,
      OR: [
        { questionAudioMediaId: { not: null } },
        { feedbackAudioMediaId: { not: null } },
        { answerAudioMediaId: { not: null } },
      ],
      activity: {
        status: { in: ["archived", "cancelled"] },
        statusUpdatedAt: { lte: threshold },
        deletedAt: null,
      },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
}

export type QuestionScoreState = Pick<
  Question,
  | "metadata"
  | "status"
  | "answerType"
  | "questionAudioMediaId"
  | "feedbackAudioMediaId"
>;

// Le e grava na mesma transacao: dois incrementos ao mesmo tempo nao se perdem.
export async function updateQuestionMetadata(
  id: string,
  change: (
    current: QuestionScoreState,
  ) => { metadata: Prisma.InputJsonObject; score?: number } | null,
): Promise<void> {
  await runSerializable(async (tx) => {
    const question = await tx.question.findFirst({
      where: { id, deletedAt: null },
      select: {
        metadata: true,
        status: true,
        answerType: true,
        questionAudioMediaId: true,
        feedbackAudioMediaId: true,
      },
    });
    const data = question && change(question);
    if (!data) return;
    await tx.question.update({ where: { id }, data });
  });
}

export async function updateQuestion(
  id: string,
  data: {
    status?: Exclude<QuestionStatus, "pending">;
    answer?: string;
    answeredAt?: Date;
    reviewedAt?: Date;
    attemptCount?: number;
    revisionCount?: number;
    wrongCount?: number;
    answerType?: AnswerType | null;
    questionType?: QuestionType;
    questionOptions?: string[];
    easeFactor?: number;
    interval?: number;
    nextRevisionAt?: Date;
    provider?: AiProvider;
    model?: string;
    evalTip?: string | null;
    evalTipClass?: EvalTipClass | null;
    feedbackText?: string | null;
    feedbackTranslation?: string | null;
    questionAudioMediaId?: string | null;
    feedbackAudioMediaId?: string | null;
    answerAudioMediaId?: string | null;
    metadata?: Record<string, unknown>;
    score?: number;
    regenerate?: boolean;
  },
): Promise<void> {
  await prisma.question.update({
    where: { id },
    data: {
      ...data,
      metadata:
        data.metadata !== undefined
          ? (data.metadata as Prisma.InputJsonObject)
          : undefined,
    },
  });
}

const CLEARED_RATING = {
  ratedAt: null,
  rating: null,
  ratingKind: null,
  ratingNote: null,
};

function rewriteQuestionContent(
  tx: Prisma.TransactionClient,
  id: string,
  activityId: string,
  content: RegeneratedQuestionContent,
): Promise<Question> {
  return tx.question.update({
    where: { id },
    data: {
      status: "pending",
      activityId,
      question: content.question,
      answerKeys: content.answerKeys,
      questionFormat: content.questionFormat,
      questionOptions: content.questionOptions ?? [],
      questionImageMediaId: content.questionImageMediaId ?? null,
      questionImageDescription: content.questionImageDescription ?? null,
      questionAudioMediaId: content.questionAudioMediaId ?? null,
      metadata: content.metadata as Prisma.InputJsonObject,
      answer: null,
      answerType: null,
      answeredAt: null,
      provider: null,
      model: null,
      evalTip: null,
      evalTipClass: null,
      feedbackText: null,
      feedbackTranslation: null,
      feedbackAudioMediaId: null,
      answerAudioMediaId: null,
      ...CLEARED_RATING,
      regenerate: false,
    },
  });
}

// O snapshot so nasce no reenvio. Mensagem que ja tem snapshot e de tentativa
// anterior: voto dado antes desta marca nao tem mensagem para ligar.
async function linkRatingSnapshot(
  tx: Prisma.TransactionClient,
  params: {
    questionId: string;
    userId: string;
    rating: boolean;
    snapshotId: string;
  },
): Promise<void> {
  const { questionId, userId, rating, snapshotId } = params;
  const message = await tx.message.findFirst({
    where: {
      userId,
      questionId,
      metadata: { path: ["questionRating", "rating"], equals: rating },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, userId: true, metadata: true },
  });
  const mark = readQuestionRating(message?.metadata);
  if (!message || !mark || mark.snapshotId) return;
  await writeMessageRating(tx, message, { ...mark, snapshotId });
}

// Com connection_limit=1 a transacao segura a unica conexao: dentro do callback
// tudo usa tx, porque o prisma global ficaria esperando essa conexao ate o timeout.
// Por isso o conteudo novo chega pronto: a geracao leva segundos e fica fora.
export async function reopenQuestion(params: {
  id: string;
  userId: string;
  activityId: string;
  newContent?: RegeneratedQuestionContent;
}): Promise<Question> {
  const { id, userId, activityId, newContent } = params;
  return prisma.$transaction(async (tx) => {
    const current = await tx.question.findFirst({ where: { id, userId } });
    if (current?.answeredAt) {
      const snapshot = await tx.questionSnapshot.create({
        data: {
          questionId: id,
          userId,
          activityId: current.activityId,
          answeredAt: current.answeredAt,
          questionFormat: current.questionFormat,
          status: current.status,
          rating: current.rating,
          snapshotData: JSON.parse(
            JSON.stringify(current),
          ) as Prisma.InputJsonObject,
        },
      });
      if (current.rating !== null) {
        await linkRatingSnapshot(tx, {
          questionId: id,
          userId,
          rating: current.rating,
          snapshotId: snapshot.id,
        });
      }
    }
    if (newContent) {
      return rewriteQuestionContent(tx, id, activityId, newContent);
    }
    return tx.question.update({
      where: { id },
      data: {
        status: "pending",
        activityId,
        answeredAt: null,
        ...CLEARED_RATING,
      },
    });
  });
}

// Recua so a data de elegibilidade das respondidas; intervalo, fator de
// facilidade, contadores e status ficam para o SM-2 recalcular na resposta.
export async function shiftAnsweredQuestionsRevision(
  activityId: string,
  statuses: QuestionStatus[],
  days: number,
): Promise<number> {
  const rows = await prisma.question.findMany({
    where: {
      activityId,
      deletedAt: null,
      answeredAt: { not: null },
      status: { in: statuses },
    },
    select: { id: true, nextRevisionAt: true },
  });
  const now = Date.now();
  await prisma.$transaction(
    rows.map((row) =>
      prisma.question.update({
        where: { id: row.id },
        data: {
          nextRevisionAt: new Date(
            (row.nextRevisionAt?.getTime() ?? now) - days * 24 * 60 * 60 * 1000,
          ),
        },
      }),
    ),
  );
  return rows.length;
}
