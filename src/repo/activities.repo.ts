import {
  Activity,
  ActivityStatus,
  DocSource,
  Level,
  Prisma,
  QuestionFormat,
} from "../lib/prisma";
import { prisma } from "../lib/prisma";
import { runSerializable } from "./serializable";
import type { ActivityAggregates } from "../core/activity-aggregates";
import type { ActivitySummary } from "../core/activity-summary";
import type { ActivitySuggestion } from "../core/activity-suggestion";

type CreateActivityData = {
  userId: string;
  docId: string;
  date: Date;
  userLevel: Level;
  title: string;
  topicIndex?: number;
  nextMessageAt?: Date;
  intervalMinutes?: number;
  status?: ActivityStatus;
  roundCompleted?: boolean;
  questionCount?: number;
  questionLimit?: number;
  sourceActivityId?: string | null;
};

type UpdateActivityData = {
  chartCompletedMediaId?: string;
  chartRoundMediaId?: string;
  topicIndex?: number;
  nextMessageAt?: Date | null;
  intervalMinutes?: number;
  executionCount?: number;
  waitingUser?: boolean;
  interactionCount?: number;
  lastInteractionAt?: Date | null;
  status?: ActivityStatus;
  statusUpdatedAt?: Date;
  pausedAt?: Date | null;
  completedAt?: Date | null;
  intensiveUntil?: Date | null;
  questionCount?: number;
  questionLimit?: number;
  roundCompleted?: boolean;
  activitySuggestedAt?: Date;
  suggestionUsedAt?: Date;
  lastQuestionId?: string | null;
  summary?: string | null;
};

export async function createActivity(
  data: CreateActivityData,
): Promise<Activity> {
  return prisma.activity.create({ data });
}

export async function findActivityById(
  id: string,
  userId: string,
): Promise<Activity | null> {
  return prisma.activity.findFirst({
    where: { id, userId, deletedAt: null },
  });
}

export async function findActivityByDocAndDate(
  userId: string,
  docId: string,
  date: Date,
): Promise<Activity | null> {
  return prisma.activity.findFirst({
    where: { userId, docId, date, deletedAt: null },
  });
}

export async function countAllActivitiesByUser(
  userId: string,
): Promise<number> {
  return await prisma.activity.count({
    where: { userId, deletedAt: null },
  });
}

export async function findLastActiveActivityByUser(
  userId: string,
): Promise<Activity | null> {
  const result = await prisma.activity.findFirst({
    where: { userId, status: "active", deletedAt: null },
    orderBy: { createdAt: "desc" },
  });
  return result;
}

export async function findRecentGeneratedDocMetadataByUser(
  userId: string,
  limit = 30,
): Promise<Prisma.JsonValue[]> {
  const activities = await prisma.activity.findMany({
    where: { userId, deletedAt: null, doc: { source: "generated" } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { doc: { select: { metadata: true } } },
  });
  return activities.map((a) => a.doc.metadata);
}

export async function findListActivityIdsByUser(
  userId: string,
): Promise<string[]> {
  const activities = await prisma.activity.findMany({
    where: {
      userId,
      deletedAt: null,
      status: { in: ["active", "paused"] },
      doc: { source: "list" },
    },
    select: { id: true },
  });
  return activities.map((activity) => activity.id);
}

export async function findEligibleActivities(limit = 100): Promise<Activity[]> {
  return prisma.activity.findMany({
    where: {
      status: "active",
      deletedAt: null,
      nextMessageAt: { lte: new Date() },
    },
    orderBy: { nextMessageAt: "asc" },
    take: limit,
  });
}


export async function findCurrentActivityByUser(
  userId: string,
): Promise<Activity | null> {
  return prisma.activity.findFirst({
    where: { userId, status: { in: ["active", "paused"] }, deletedAt: null },
    orderBy: { createdAt: "desc" },
  });
}

export async function findOpenActivitiesByUser(
  userId: string,
): Promise<Activity[]> {
  return prisma.activity.findMany({
    where: { userId, status: { in: ["active", "paused"] }, deletedAt: null },
  });
}

export async function incrementActivityQuestionCount(
  id: string,
  userId: string,
): Promise<void> {
  await prisma.activity.updateMany({
    where: { id, userId, deletedAt: null },
    data: { questionCount: { increment: 1 } },
  });
}

export async function updateActivity(
  id: string,
  userId: string,
  data: UpdateActivityData,
): Promise<void> {
  await prisma.activity.updateMany({
    where: { id, userId, deletedAt: null },
    data,
  });
}

async function findActivityMetadata(
  id: string,
  userId: string,
): Promise<Prisma.JsonObject> {
  const activity = await prisma.activity.findFirst({
    where: { id, userId, deletedAt: null },
    select: { metadata: true },
  });
  const metadata = activity?.metadata;
  return metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? metadata
    : {};
}

export async function incrementActivityFormatFallback(
  id: string,
  userId: string,
  format: QuestionFormat,
): Promise<void> {
  const metadata = await findActivityMetadata(id, userId);
  const current = metadata.formatFallbacks;
  const fallbacks =
    current && typeof current === "object" && !Array.isArray(current)
      ? (current as Prisma.JsonObject)
      : {};
  const value = fallbacks[format];
  const count = typeof value === "number" ? value : 0;
  await prisma.activity.updateMany({
    where: { id, userId, deletedAt: null },
    data: {
      metadata: {
        ...metadata,
        formatFallbacks: { ...fallbacks, [format]: count + 1 },
      },
    },
  });
}

export async function updateActivityScore(
  id: string,
  score: number,
): Promise<void> {
  await prisma.activity.updateMany({
    where: { id, deletedAt: null },
    data: { score },
  });
}

const AGGREGATE_CONTEXT_SELECT = {
  docId: true,
  userLevel: true,
  questionCount: true,
  roundCompleted: true,
  completedAt: true,
  doc: { select: { metadata: true } },
} satisfies Prisma.ActivitySelect;

export async function findActivityAggregateContext(
  id: string,
  userId: string,
): Promise<Prisma.ActivityGetPayload<{
  select: typeof AGGREGATE_CONTEXT_SELECT;
}> | null> {
  return prisma.activity.findFirst({
    where: { id, userId, deletedAt: null },
    select: AGGREGATE_CONTEXT_SELECT,
  });
}

// Troca so a chave recebida: aggregates, diagnosis e suggestion sao escritas em
// momentos diferentes e uma nunca apaga a outra.
async function mergeLearningData(
  id: string,
  userId: string,
  patch:
    | { aggregates: ActivityAggregates }
    | { diagnosis: ActivitySummary }
    | { suggestion: ActivitySuggestion },
  extra: Prisma.ActivityUpdateManyMutationInput = {},
): Promise<void> {
  await runSerializable(async (tx) => {
    const activity = await tx.activity.findFirst({
      where: { id, userId, deletedAt: null },
      select: { learningData: true },
    });
    if (!activity) return;
    const current = (activity.learningData as Prisma.JsonObject | null) ?? {};
    await tx.activity.updateMany({
      where: { id, userId, deletedAt: null },
      data: { ...extra, learningData: { ...current, ...patch } },
    });
  });
}

export async function saveActivityAggregates(
  id: string,
  userId: string,
  aggregates: ActivityAggregates,
): Promise<void> {
  await mergeLearningData(id, userId, { aggregates });
}

export async function saveActivitySummary(
  id: string,
  userId: string,
  summary: ActivitySummary,
): Promise<void> {
  await mergeLearningData(id, userId, { diagnosis: summary });
}

export async function saveActivitySuggestion(
  id: string,
  userId: string,
  suggestion: ActivitySuggestion,
): Promise<void> {
  await mergeLearningData(id, userId, { suggestion }, { suggestionReadyAt: new Date() });
}

const SUGGESTION_CONTEXT_SELECT = {
  id: true,
  docId: true,
  createdAt: true,
  userLevel: true,
  activitySuggestedAt: true,
  learningData: true,
  doc: { select: { source: true, title: true, metadata: true, contentData: true } },
} satisfies Prisma.ActivitySelect;

export async function findActivitySuggestionContext(
  id: string,
  userId: string,
): Promise<Prisma.ActivityGetPayload<{
  select: typeof SUGGESTION_CONTEXT_SELECT;
}> | null> {
  return prisma.activity.findFirst({
    where: { id, userId, deletedAt: null },
    select: SUGGESTION_CONTEXT_SELECT,
  });
}

export async function findLatestActivityId(userId: string): Promise<string | null> {
  const activity = await prisma.activity.findFirst({
    where: { userId, deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return activity?.id ?? null;
}

// A mais recente com sugestao gravada e ainda nao usada: quem criou uma atividade
// antes de a nova ter sugestao propria segue vendo a da anterior.
export async function findLatestUnusedSuggestionActivityId(
  userId: string,
): Promise<string | null> {
  const activity = await prisma.activity.findFirst({
    where: {
      userId,
      deletedAt: null,
      suggestionReadyAt: { not: null },
      suggestionUsedAt: null,
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return activity?.id ?? null;
}

export async function markActivitySuggestionUsed(
  id: string,
  userId: string,
): Promise<void> {
  await prisma.activity.updateMany({
    where: { id, userId, deletedAt: null, suggestionUsedAt: null },
    data: { suggestionUsedAt: new Date() },
  });
}

// Sem limite: a lista do que ja foi praticado nao tem janela.
export async function findActivityTopicHistory(
  userId: string,
  until: Date,
): Promise<{ id: string; doc: { source: DocSource; metadata: Prisma.JsonValue } }[]> {
  return prisma.activity.findMany({
    where: { userId, deletedAt: null, createdAt: { lte: until } },
    orderBy: { createdAt: "desc" },
    select: { id: true, doc: { select: { source: true, metadata: true } } },
  });
}

export async function findPreviousActivityLearningData(
  userId: string,
  before: Date,
  take: number,
): Promise<{ id: string; learningData: Prisma.JsonValue }[]> {
  return prisma.activity.findMany({
    where: {
      userId,
      deletedAt: null,
      createdAt: { lt: before },
      learningData: { not: Prisma.DbNull },
    },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, learningData: true },
  });
}

// So para as rotas de dev, que recebem a atividade sem saber a conta.
export async function findActivityOwnerId(id: string): Promise<string | null> {
  const activity = await prisma.activity.findFirst({
    where: { id, deletedAt: null },
    select: { userId: true },
  });
  return activity?.userId ?? null;
}

export async function findActivitySummaryState(
  id: string,
  userId: string,
): Promise<{ score: number; learningData: Prisma.JsonValue } | null> {
  return prisma.activity.findFirst({
    where: { id, userId, deletedAt: null },
    select: { score: true, learningData: true },
  });
}

export async function softDeleteActivity(
  id: string,
  userId: string,
): Promise<void> {
  await prisma.activity.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
}

export async function softDeleteActivitiesByDoc(
  docId: string,
  userId: string,
): Promise<void> {
  await prisma.activity.updateMany({
    where: { docId, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
}

export async function findActivitiesForList(
  userId: string,
): Promise<Activity[]> {
  return prisma.activity.findMany({
    where: {
      userId,
      status: { in: ["active", "paused", "archived"] },
      deletedAt: null,
    },
    orderBy: { createdAt: "desc" },
  });
}

const SUMMARY_SELECT = {
  id: true,
  title: true,
  summary: true,
  questionLimit: true,
  questionCount: true,
  score: true,
  statusUpdatedAt: true,
  createdAt: true,
  lastInteractionAt: true,
  user: { select: { timezone: true } },
  questions: {
    where: {
      deletedAt: null,
      status: { in: ["right", "partial", "wrong"] },
    },
    select: { status: true, attemptCount: true },
  },
} satisfies Prisma.ActivitySelect;

export type ActivitySummaryData = Prisma.ActivityGetPayload<{
  select: typeof SUMMARY_SELECT;
}>;

export async function findLatestArchivedActivity(
  userId: string,
): Promise<ActivitySummaryData | null> {
  return prisma.activity.findFirst({
    where: { userId, status: "archived", deletedAt: null },
    orderBy: { statusUpdatedAt: "desc" },
    select: SUMMARY_SELECT,
  });
}

export async function findArchivedActivityBefore(
  userId: string,
  statusUpdatedAt: Date,
  excludeId: string,
): Promise<ActivitySummaryData | null> {
  return prisma.activity.findFirst({
    where: {
      userId,
      status: "archived",
      deletedAt: null,
      id: { not: excludeId },
      statusUpdatedAt: { lt: statusUpdatedAt },
    },
    orderBy: { statusUpdatedAt: "desc" },
    select: SUMMARY_SELECT,
  });
}

export async function findActivityForSummary(
  activityId: string,
  userId?: string,
): Promise<ActivitySummaryData | null> {
  return prisma.activity.findFirst({
    where: userId
      ? { id: activityId, userId, deletedAt: null }
      : { id: activityId },
    select: SUMMARY_SELECT,
  });
}

const ACTIVITY_DUMP_INCLUDE = {
    doc: { select: { id: true, source: true, level: true, contentData: true } },
    questions: {
      where: { deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        contentItemId: true,
        questionFormat: true,
        question: true,
        answerKeys: true,
        answer: true,
        status: true,
        evalTipClass: true,
        metadata: true,
        regenerate: true,
        rating: true,
        ratingKind: true,
        score: true,
        attemptCount: true,
        revisionCount: true,
        wrongCount: true,
        easeFactor: true,
        interval: true,
        nextRevisionAt: true,
        answeredAt: true,
        reviewedAt: true,
      },
    },
} satisfies Prisma.ActivityInclude;

export type ActivityDump = Prisma.ActivityGetPayload<{
  include: typeof ACTIVITY_DUMP_INCLUDE;
  omit: { learningData: true };
}>;

export async function findLastActivityDump(
  userId: string,
): Promise<ActivityDump | null> {
  return prisma.activity.findFirst({
    where: { userId, deletedAt: null },
    orderBy: { createdAt: "desc" },
    include: ACTIVITY_DUMP_INCLUDE,
  });
}
