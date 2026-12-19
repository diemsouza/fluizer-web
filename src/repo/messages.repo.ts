import {
  ExternalMessageStatus,
  Message,
  MessageRole,
  Prisma,
} from "../lib/prisma";
import { prisma } from "../lib/prisma";
import { STUDY_MESSAGE_INTENTS } from "../core/study-message";
import type { FormattedMessage } from "../types/out-message";

type SaveMessageData = {
  id?: string;
  userId: string;
  role: MessageRole;
  content: string;
  intent?: string;
  externalId?: string;
  mediaType?: string;
  mediaId?: string;
  metadata?: Prisma.InputJsonObject;
  templateName?: string | null;
  interactive?: FormattedMessage["interactive"];
  activityId?: string;
  questionId?: string;
  parentId?: string;
  receivedAt?: Date;
};

export async function findMessagesByActivity(
  activityId: string,
  userId: string,
  sinceDate: Date,
): Promise<Message[]> {
  return prisma.message.findMany({
    where: {
      userId,
      createdAt: { gte: sinceDate },
      OR: [{ activityId }, { activityId: null }],
    },
    orderBy: { createdAt: "asc" },
  });
}

export type MessageWithMedia = Message & {
  media: { contentType: string; metadata: Prisma.JsonValue } | null;
};

export async function findMessagesPage(
  userId: string,
  before: string | undefined,
  limit: number,
): Promise<MessageWithMedia[]> {
  return prisma.message.findMany({
    where: { userId },
    include: { media: { select: { contentType: true, metadata: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
  });
}

export async function saveMessage(data: SaveMessageData): Promise<Message> {
  return prisma.message.create({
    data: {
      id: data.id,
      userId: data.userId,
      role: data.role,
      content: data.content,
      intent: data.intent,
      externalId: data.externalId,
      mediaType: data.mediaType,
      mediaId: data.mediaId,
      metadata: data.metadata,
      templateName: data.templateName,
      interactive:
        data.interactive !== undefined
          ? (data.interactive as Prisma.InputJsonObject)
          : undefined,
      activityId: data.activityId,
      questionId: data.questionId,
      parentId: data.parentId,
      createdAt: data.receivedAt,
    },
  });
}

export async function findLastAssistantMessage(
  userId: string,
): Promise<Message | null> {
  return prisma.message.findFirst({
    where: { userId, role: "assistant" },
    orderBy: { createdAt: "desc" },
  });
}

export async function findLastActivityMessage(
  activityId: string,
): Promise<Message | null> {
  return prisma.message.findFirst({
    where: { activityId },
    orderBy: { createdAt: "desc" },
  });
}

export async function findLastMessageByIntent(
  activityId: string,
  intent: string,
): Promise<Message | null> {
  return prisma.message.findFirst({
    where: { activityId, intent },
    orderBy: { createdAt: "desc" },
  });
}

export async function findLastStudyMessage(
  userId: string,
  activityId: string,
): Promise<Pick<Message, "id" | "intent" | "questionId"> | null> {
  return prisma.message.findFirst({
    where: {
      userId,
      activityId,
      role: "assistant",
      intent: { in: STUDY_MESSAGE_INTENTS },
      questionId: { not: null },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, intent: true, questionId: true },
  });
}

export async function countThreadMessagesByIntent(
  userId: string,
  parentId: string,
  intent: string,
): Promise<number> {
  return prisma.message.count({ where: { userId, parentId, intent } });
}

export async function hasThreadMessages(
  userId: string,
  parentId: string,
): Promise<boolean> {
  const message = await prisma.message.findFirst({
    where: { userId, parentId },
    select: { id: true },
  });
  return message !== null;
}

export async function findThreadMessages(
  userId: string,
  parentId: string,
): Promise<Pick<Message, "role" | "content" | "intent">[]> {
  return prisma.message.findMany({
    where: { userId, parentId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { role: true, content: true, intent: true },
  });
}

export async function findUserMessagesByActivityIntent(
  activityId: string,
  userId: string,
  intent: string,
): Promise<Pick<Message, "questionId" | "content" | "createdAt">[]> {
  return prisma.message.findMany({
    where: { activityId, userId, role: "user", intent },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { questionId: true, content: true, createdAt: true },
  });
}

export async function findLastUserMessageByActivity(
  activityId: string,
): Promise<Message | null> {
  return prisma.message.findFirst({
    where: { activityId, role: "user" },
    orderBy: { createdAt: "desc" },
  });
}

export async function findMessageByExternalId(
  externalId: string,
  userId?: string,
): Promise<Message | null> {
  return prisma.message.findFirst({
    where: { externalId, ...(userId ? { userId } : {}) },
  });
}

export async function countActivityAudios(
  activityId: string,
): Promise<{ sent: number; played: number }> {
  const base = {
    activityId,
    role: "assistant" as MessageRole,
    mediaType: "audio",
    intent: "practice_feedback",
  };
  const [sent, played] = await Promise.all([
    prisma.message.count({ where: base }),
    prisma.message.count({ where: { ...base, playedAt: { not: null } } }),
  ]);
  return { sent, played };
}

export async function findUserMessageDatesByActivity(
  activityId: string,
): Promise<Date[]> {
  const rows = await prisma.message.findMany({
    where: { activityId, role: "user" },
    select: { createdAt: true },
  });
  return rows.map((r) => r.createdAt);
}

export async function markMessagePlayedIfUnset(
  id: string,
  playedAt: Date,
): Promise<boolean> {
  const result = await prisma.message.updateMany({
    where: { id, playedAt: null },
    data: { playedAt },
  });
  return result.count > 0;
}

export async function updateMessageExternalStatus(
  id: string,
  status: ExternalMessageStatus,
  statusAt: Date,
): Promise<void> {
  await prisma.message.update({
    where: { id },
    data: { externalStatus: status, externalStatusAt: statusAt },
  });
}

export async function findOptionListMessagesByQuestion(
  userId: string,
  questionId: string,
): Promise<Pick<Message, "id" | "interactive">[]> {
  return prisma.message.findMany({
    where: {
      userId,
      questionId,
      role: "assistant",
      OR: [
        { interactive: { path: ["isOptionList"], equals: true } },
        { interactive: { path: ["isWordOrder"], equals: true } },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, interactive: true },
    take: 5,
  });
}

export async function updateMessageInteractive(
  id: string,
  userId: string,
  interactive: NonNullable<FormattedMessage["interactive"]>,
): Promise<void> {
  await prisma.message.updateMany({
    where: { id, userId },
    data: { interactive: interactive as Prisma.InputJsonObject },
  });
}

export type ActivityMessageRow = Pick<
  Message,
  "id" | "role" | "intent" | "content" | "questionId" | "parentId" | "createdAt"
>;

export async function findActivityMessageRows(
  activityId: string,
  userId: string,
): Promise<ActivityMessageRow[]> {
  return prisma.message.findMany({
    where: { activityId, userId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      role: true,
      intent: true,
      content: true,
      questionId: true,
      parentId: true,
      createdAt: true,
    },
  });
}
