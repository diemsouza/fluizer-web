import { startOfUserDay } from "../lib/datetime-utils";
import { Activity, Doc, DocType, Level, User } from "../lib/prisma";
import {
  ActivityRequestControls,
  ResolvedActivityRequest,
  isUnchangedSuggestion,
  resolveActivityRequest,
} from "../core/activity-request";
import { canPractice } from "../core/access";
import { canStartActivity } from "../core/limits";
import { findFocusLabel } from "../core/focus";
import { pickSubtopic } from "../core/subtopic-picker";
import { calculatePoolSize } from "../core/pool-size";
import {
  buildContentData,
  mixErrorItems,
  type ReseedSource,
} from "../core/content-data";
import {
  SUGGESTION_PATTERN_ITEMS,
  type SuggestionErrorPattern,
} from "../core/activity-suggestion";
import type { ContentItem } from "../types/content-item";
import { ulid } from "ulid";
import { validateContent } from "../core/validate-content";
import {
  formatActivityCreationFailed,
  formatDocProcessed,
  formatActivityCreating,
  formatDocReceiving,
} from "../core/formatters";
import {
  DEFAULT_MESSAGE_INTERVAL_SEC,
  FIRST_MESSAGE_INTERVAL_MIN,
  MAX_ACTIVITIES_PER_DAY,
  MAX_ACTIVITY_QUESTIONS,
  NEXT_MESSAGE_INTERVAL_MIN,
  getDomainLabel,
} from "../lib/constants";
import { FocusContentResult } from "../lib/llm-schemas";
import {
  generateActivityRequest,
  generateFocusContent,
  generateTopicValidation,
} from "../vendors/llm.vendor";
import { createDoc } from "../repo/docs.repo";
import { isActivityBeingCreated } from "./practice-pill-service";
import { createDocItem } from "../repo/doc-items.repo";
import { saveMessage } from "../repo/messages.repo";
import { findUserMediaTranscription } from "../repo/media.repo";
import {
  createActivity,
  findCurrentActivityByUser,
  findRecentGeneratedDocMetadataByUser,
} from "../repo/activities.repo";
import {
  clearUserActivityCreating,
  findUserActivityCreation,
  markUserActivityCreating,
  updateUserLevel,
} from "../repo/users.repo";
import {
  getTodayActivityCount,
  incrementDailyActivityCount,
  incrementDailyDocCount,
  incrementUserMessageCount,
} from "../repo/daily-usage.repo";
import {
  archiveOpenActivities,
  buildPreviousActivitySummary,
} from "./activity-service";
import { sendAndSaveMessage, waitBeforeSend } from "./message-sender-service";
import { sendFirstQuestionNow } from "./activity-cron.service";
import { mergeDoc } from "./merge-doc-service";
import { MaterialMediaType } from "./material-extract-service";
import { MessageChannel } from "../types/message-channel";
import { GeneratedDocMetadata } from "../types/domain";

export type ActivityCreationBlock =
  | { status: "plan_expired" }
  | { status: "daily_limit" }
  | { status: "already_creating" };

export type TextActivityRequestOutcome =
  | ActivityCreationBlock
  | { status: "blocked" }
  | { status: "needs_more"; hint: string | null; examples: string[] }
  | { status: "created"; request: ResolvedActivityRequest };

export type MaterialItemInput = {
  messageId: string;
  mediaType: MaterialMediaType;
  fileName: string;
  sizeBytes: number;
  text?: string;
  mediaId?: string;
};

export type MaterialActivityOutcome =
  | ActivityCreationBlock
  | { status: "insufficient_content" }
  | { status: "invalid_item" }
  | { status: "created"; docId: string; latestDocItemId: string };

type ResolvedMaterialItem = MaterialItemInput & { text: string };

export async function checkCanCreateActivity(
  user: Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">,
): Promise<ActivityCreationBlock | null> {
  if (!canPractice(user)) return { status: "plan_expired" };
  const activityCount = await getTodayActivityCount(
    user.id,
    startOfUserDay(new Date(), user.timezone),
  );
  if (!canStartActivity(activityCount)) return { status: "daily_limit" };
  if (await isActivityBeingCreated(user.id, new Date())) {
    return { status: "already_creating" };
  }
  return null;
}

export async function prepareTextActivity(
  user: Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">,
  controls: ActivityRequestControls,
): Promise<TextActivityRequestOutcome> {
  const block = await checkCanCreateActivity(user);
  if (block) return block;

  // Marca antes da LLM: um segundo pedido durante a extracao ja cai em
  // already_creating, em vez de criar outra atividade junto.
  await markUserActivityCreating(user.id);
  let outcome: TextActivityRequestOutcome;
  try {
    outcome = await resolveTextActivityRequest(user.id, controls);
  } catch (err) {
    await clearUserActivityCreating(user.id);
    throw err;
  }
  if (outcome.status !== "created") await clearUserActivityCreating(user.id);
  return outcome;
}

async function resolveTextActivityRequest(
  userId: string,
  controls: ActivityRequestControls,
): Promise<TextActivityRequestOutcome> {
  // Sugestao pronta e nao editada ja carrega objetivo e assunto.
  const extraction = isUnchangedSuggestion(controls.text, controls.domainKey)
    ? null
    : await generateActivityRequest({
        text: controls.text.trim(),
        level: controls.level,
        domainHint: getDomainLabel(controls.domainKey),
        userId,
      });

  if (extraction && !extraction.isAllowed) return { status: "blocked" };
  if (extraction && !extraction.isSufficient) {
    return {
      status: "needs_more",
      hint: extraction.missingHint,
      examples: extraction.examples.slice(0, 3),
    };
  }

  const request = resolveActivityRequest(controls, extraction);
  await updateUserLevel(userId, controls.level);
  await markUserActivityCreating(userId, request);
  return { status: "created", request };
}

export async function prepareActivityRetry(
  user: Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">,
): Promise<
  ActivityCreationBlock | { status: "created"; request: ResolvedActivityRequest } | null
> {
  const block = await checkCanCreateActivity(user);
  if (block) return block;
  const { lastActivityRequest } = await findUserActivityCreation(user.id);
  if (!lastActivityRequest) return null;
  await markUserActivityCreating(user.id, lastActivityRequest);
  return { status: "created", request: lastActivityRequest };
}

export async function createTextActivity(
  userId: string,
  request: ResolvedActivityRequest,
  channel: MessageChannel,
  today: Date,
): Promise<void> {
  try {
    await sendAndSaveMessage({
      channel,
      userId,
      message: formatActivityCreating(),
    });
    const created = await generateAndCreateActivity(
      userId,
      request,
      channel,
      today,
    );
    if (!created) await sendActivityCreationFailed(userId, channel);
  } catch (err) {
    console.error(`[createTextActivity] user ${userId}`, err);
    await sendActivityCreationFailed(userId, channel);
  } finally {
    await clearUserActivityCreating(userId);
    await channel.notifyTypingStop(userId);
  }
}

// Atividade vinda de sugestao: assunto ja moderado, os erros que voltam e a
// atividade de origem. O assunto e tambem o recorte e o titulo: a pessoa cria
// exatamente o que leu no card.
export type SuggestedCreation = {
  subtopics: string[];
  reseed: ReseedSource[];
  errorPattern: SuggestionErrorPattern | null;
  sourceActivityId: string;
};

async function resolveTopicSubtopics(
  userId: string,
  request: ResolvedActivityRequest,
  channel: MessageChannel,
): Promise<{ subtopics: string[]; subtopic: string } | null> {
  const { domainKey, topic, level } = request;
  await channel.notifyTyping(userId);
  const validated = await generateTopicValidation({
    level,
    domain: getDomainLabel(domainKey),
    topic,
    userId,
  });
  if (validated.status === "error" || validated.subtopics.length === 0) {
    return null;
  }
  const subtopics = validated.subtopics;
  const subtopic = await resolveSubtopic(userId, domainKey, topic, subtopics);
  return { subtopics, subtopic };
}

export async function generateAndCreateActivity(
  userId: string,
  request: ResolvedActivityRequest,
  channel: MessageChannel,
  today: Date,
  suggested?: SuggestedCreation,
): Promise<boolean> {
  const { domainKey, topic, level, focusKeys } = request;
  const domain = getDomainLabel(domainKey);

  const resolved = suggested
    ? { subtopics: suggested.subtopics, subtopic: topic }
    : await resolveTopicSubtopics(userId, request, channel);
  if (!resolved) return false;
  const { subtopics, subtopic } = resolved;

  await channel.notifyTyping(userId);
  const generated = await generateFocusContent({
    level,
    domain,
    topic,
    subtopic,
    focusKeys,
    userId,
    errorPattern: suggested?.errorPattern,
  });
  if (generated.status === "error") return false;
  const data = suggested ? { ...generated.data, title: topic } : generated.data;
  const generatedItems = buildContentData(data.items, ulid);
  if (generatedItems.length === 0) return false;
  const contentData = suggested
    ? mixErrorItems({
        items: generatedItems,
        reseed: suggested.reseed,
        patternItems: suggested.errorPattern
          ? buildContentData(data.patternItems, ulid).slice(0, SUGGESTION_PATTERN_ITEMS)
          : [],
        maxItems: MAX_ACTIVITY_QUESTIONS,
        createId: ulid,
      })
    : generatedItems;

  const doc = await createGeneratedDoc({
    userId,
    request,
    subtopics,
    subtopic,
    data,
    contentData,
  });
  await startActivityForDoc({
    userId,
    doc,
    level,
    title: data.title ?? "",
    questionLimit: calculatePoolSize(contentData.length),
    channel,
    today,
    sourceActivityId: suggested?.sourceActivityId,
  });
  return true;
}

export async function startActivityForDoc(params: {
  userId: string;
  doc: Doc;
  level: Level;
  title: string;
  questionLimit: number;
  channel: MessageChannel;
  today: Date;
  listItemCount?: number;
  sourceActivityId?: string;
}): Promise<void> {
  const {
    userId,
    doc,
    level,
    title,
    questionLimit,
    channel,
    today,
    listItemCount,
    sourceActivityId,
  } = params;
  const currentActivity = await findCurrentActivityByUser(userId);
  await archiveOpenActivities(userId);
  const activity = await createActivityForDoc({
    userId,
    docId: doc.id,
    level,
    title,
    questionLimit,
    date: today,
    sourceActivityId,
  });
  await sendActivityCreatedConfirmation({
    userId,
    activity,
    level,
    channel,
    metadata: doc.metadata as GeneratedDocMetadata | null,
    previousActivityId: currentActivity?.id ?? null,
    listItemCount,
  });
  await sendFirstQuestionNow(activity, activity.date, channel);
}

export async function sendActivityCreationFailed(
  userId: string,
  channel: MessageChannel,
): Promise<void> {
  const activity = await findCurrentActivityByUser(userId);
  await sendAndSaveMessage({
    channel,
    userId,
    activityId: activity?.id,
    message: formatActivityCreationFailed(),
    intent: "system_error",
  });
}

async function resolveSubtopic(
  userId: string,
  domainKey: string,
  topic: string,
  subtopics: string[],
): Promise<string> {
  const recentMetadata = await findRecentGeneratedDocMetadataByUser(userId);
  const lastMatch = recentMetadata.find((metadata) => {
    const m = metadata as GeneratedDocMetadata | null;
    return m?.domainKey === domainKey && m?.topic === topic;
  }) as GeneratedDocMetadata | undefined;

  return pickSubtopic(subtopics, lastMatch?.subtopic ?? null);
}

async function createGeneratedDoc(params: {
  userId: string;
  request: ResolvedActivityRequest;
  subtopics: string[];
  subtopic: string;
  data: FocusContentResult;
  contentData: ContentItem[];
}): Promise<Doc> {
  const { userId, request, subtopics, subtopic, data, contentData } = params;
  const metadata: GeneratedDocMetadata = {
    domainKey: request.domainKey,
    domain: getDomainLabel(request.domainKey),
    topic: request.topic,
    subtopics,
    subtopic,
    focusKeys: request.focusKeys,
    focus: request.focusKeys.map((key) => findFocusLabel(key) ?? key),
  };
  return createDoc({
    userId,
    docType: "text",
    title: data.title,
    contentData,
    level: data.level,
    status: "active",
    source: "generated",
    metadata,
  });
}

async function createActivityForDoc(params: {
  userId: string;
  docId: string;
  level: Level;
  title: string;
  questionLimit: number;
  date: Date;
  sourceActivityId?: string;
}): Promise<Activity> {
  const { userId, docId, level, title, questionLimit, date, sourceActivityId } = params;
  const nextMessageAt = new Date(
    Date.now() + FIRST_MESSAGE_INTERVAL_MIN * 60 * 1000,
  );

  return createActivity({
    userId,
    docId,
    date,
    nextMessageAt,
    intervalMinutes: NEXT_MESSAGE_INTERVAL_MIN,
    status: "active",
    userLevel: level,
    title,
    questionLimit,
    sourceActivityId: sourceActivityId ?? null,
  });
}

async function sendActivityCreatedConfirmation(params: {
  userId: string;
  activity: Activity;
  level: Level;
  channel: MessageChannel;
  metadata: GeneratedDocMetadata | null;
  previousActivityId: string | null;
  listItemCount?: number;
}): Promise<void> {
  const {
    userId,
    activity,
    level,
    channel,
    metadata,
    previousActivityId,
    listItemCount,
  } = params;
  const activityCount = await incrementDailyActivityCount(userId, activity.date);
  await incrementDailyDocCount(userId, activity.date);

  const msg = formatDocProcessed(
    false,
    MAX_ACTIVITIES_PER_DAY - activityCount,
    level,
    metadata,
    listItemCount,
  );
  const summary = previousActivityId
    ? await buildPreviousActivitySummary(userId, {
        activityId: previousActivityId,
        forceRegenerate: true,
      })
    : null;
  await sendAndSaveMessage({ channel, userId, activityId: activity.id, message: msg });
  if (summary) {
    await waitBeforeSend(channel, userId, DEFAULT_MESSAGE_INTERVAL_SEC * 1000);
    await sendAndSaveMessage({
      channel,
      userId,
      activityId: activity.id,
      message: summary,
    });
  }
}

export async function prepareMaterialActivity(
  user: Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">,
  level: Level,
  items: MaterialItemInput[],
): Promise<MaterialActivityOutcome> {
  const block = await checkCanCreateActivity(user);
  if (block) return block;

  const resolved = await resolveMaterialItems(user.id, items);
  if (!resolved) return { status: "invalid_item" };
  const joined = resolved.map((item) => item.text).join("\n\n");
  if (!validateContent(joined).isValid) {
    return { status: "insufficient_content" };
  }

  await updateUserLevel(user.id, level);
  const { docId, latestDocItemId } = await createPendingMaterialDoc(
    user.id,
    resolved,
    startOfUserDay(new Date(), user.timezone),
  );
  return { status: "created", docId, latestDocItemId };
}

export async function startMaterialActivity(
  userId: string,
  docId: string,
  latestDocItemId: string,
  channel: MessageChannel,
): Promise<void> {
  const activity = await findCurrentActivityByUser(userId);
  await sendAndSaveMessage({
    channel,
    userId,
    activityId: activity?.id,
    message: formatDocReceiving(),
  });
  try {
    await mergeDoc(docId, userId, latestDocItemId, channel);
  } finally {
    await channel.notifyTypingStop(userId);
  }
}

// Imagem: o texto vem da transcricao gravada na extracao, nunca do cliente.
async function resolveMaterialItems(
  userId: string,
  items: MaterialItemInput[],
): Promise<ResolvedMaterialItem[] | null> {
  const resolved: ResolvedMaterialItem[] = [];
  for (const item of items) {
    if (item.mediaType !== "image") {
      if (!item.text?.trim()) return null;
      resolved.push({ ...item, text: item.text, mediaId: undefined });
      continue;
    }
    const media = item.mediaId
      ? await findUserMediaTranscription(item.mediaId, userId)
      : null;
    if (!media?.mediaTranscription || media.parentId !== item.messageId) {
      return null;
    }
    resolved.push({ ...item, text: media.mediaTranscription });
  }
  return resolved;
}

async function createPendingMaterialDoc(
  userId: string,
  items: ResolvedMaterialItem[],
  today: Date,
): Promise<{ docId: string; latestDocItemId: string }> {
  const types = Array.from(new Set(items.map((item) => item.mediaType)));
  const docType: DocType = types.length === 1 ? types[0] : "mixed";
  const doc = await createDoc({ userId, docType, status: "pending" });
  const activity = await findCurrentActivityByUser(userId);

  let latestDocItemId = "";
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    await saveMessage({
      id: item.messageId,
      userId,
      activityId: activity?.id,
      role: "user",
      content: item.text,
      intent: "free_text",
      mediaType: item.mediaType,
      metadata: { file_name: item.fileName, size_bytes: item.sizeBytes },
      receivedAt: new Date(),
    });
    await incrementUserMessageCount(userId, today);
    const docItem = await createDocItem({
      docId: doc.id,
      userId,
      messageId: item.messageId,
      docType: item.mediaType,
      rawContent: item.text,
      order: index + 1,
    });
    latestDocItemId = docItem.id;
  }
  return { docId: doc.id, latestDocItemId };
}
