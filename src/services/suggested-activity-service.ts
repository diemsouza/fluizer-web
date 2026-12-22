import { ulid } from "ulid";
import type {
  ActivitySuggestion,
  SourceSuggestion,
  SuggestionPurpose,
  TopicSuggestion,
} from "../core/activity-suggestion";
import type { ResolvedActivityRequest } from "../core/activity-request";
import {
  copyItemsWithReseedFirst,
  countActiveContentItems,
  parseContentData,
  type ReseedSource,
} from "../core/content-data";
import { calculatePoolSize } from "../core/pool-size";
import { formatActivityCreating } from "../core/formatters";
import type { User } from "../lib/prisma";
import { findActivityById, markActivitySuggestionUsed } from "../repo/activities.repo";
import { createDoc, findDocById } from "../repo/docs.repo";
import { clearUserActivityCreating, markUserActivityCreating } from "../repo/users.repo";
import type { ContentItem } from "../types/content-item";
import type { MessageChannel } from "../types/message-channel";
import { resolveSuggestionForUse } from "./activity-suggestion-service";
import { sendAndSaveMessage } from "./message-sender-service";
import {
  checkCanCreateActivity,
  generateAndCreateActivity,
  sendActivityCreationFailed,
  startActivityForDoc,
  type ActivityCreationBlock,
} from "./new-activity-service";

export type SuggestedActivityOutcome =
  | ActivityCreationBlock
  | { status: "unavailable" }
  | { status: "created"; suggestion: ActivitySuggestion };

type CreationUser = Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">;

function toTopicRequest(suggestion: TopicSuggestion): ResolvedActivityRequest {
  const { domainKey, topic, level, focusKeys } = suggestion;
  return { domainKey, topic, level, focusKeys };
}

// Mesmas travas da criacao normal (plano, cap, outra em andamento). Sem sugestao
// util, unavailable: quem chama cai no fluxo de escolha, sem erro.
export async function prepareSuggestedActivity(
  user: CreationUser,
  params: { sourceActivityId: string; purpose: SuggestionPurpose },
): Promise<SuggestedActivityOutcome> {
  const block = await checkCanCreateActivity(user);
  if (block) return block;
  await markUserActivityCreating(user.id);
  try {
    const suggestion = await resolveSuggestionForUse(
      params.sourceActivityId,
      user.id,
      params.purpose,
    );
    if (!suggestion) {
      await clearUserActivityCreating(user.id);
      return { status: "unavailable" };
    }
    if (suggestion.kind === "topic") {
      await markUserActivityCreating(user.id, toTopicRequest(suggestion));
    }
    return { status: "created", suggestion };
  } catch (err) {
    await clearUserActivityCreating(user.id);
    throw err;
  }
}

async function loadReseedSources(
  userId: string,
  suggestion: ActivitySuggestion,
): Promise<ReseedSource[]> {
  const byActivity = new Map<string, ContentItem[]>();
  const sources: ReseedSource[] = [];
  for (const term of suggestion.reseedTerms) {
    const items =
      byActivity.get(term.activityId) ?? (await loadActivityItems(userId, term.activityId));
    byActivity.set(term.activityId, items);
    const item = items.find(({ id }) => id === term.contentItemId);
    if (item) sources.push({ ...term, item });
  }
  return sources;
}

async function loadActivityItems(userId: string, activityId: string): Promise<ContentItem[]> {
  const activity = await findActivityById(activityId, userId);
  if (!activity) return [];
  const doc = await findDocById(activity.docId, userId);
  return parseContentData(doc?.contentData) ?? [];
}

async function createTopicActivity(params: {
  userId: string;
  sourceActivityId: string;
  suggestion: TopicSuggestion;
  channel: MessageChannel;
  today: Date;
}): Promise<boolean> {
  const { userId, sourceActivityId, suggestion, channel, today } = params;
  return generateAndCreateActivity(userId, toTopicRequest(suggestion), channel, today, {
    subtopics: suggestion.subtopics,
    subtopic: suggestion.subtopic,
    reseed: await loadReseedSources(userId, suggestion),
    sourceActivityId,
    purpose: suggestion.purpose,
  });
}

// Lista ou material: Doc novo, copia dos itens ativos com os re-semeados
// primeiro (o mesmo Doc nao pode ter duas atividades no mesmo dia).
async function createSourceActivity(params: {
  userId: string;
  sourceActivityId: string;
  suggestion: SourceSuggestion;
  channel: MessageChannel;
  today: Date;
}): Promise<boolean> {
  const { userId, sourceActivityId, suggestion, channel, today } = params;
  const source = await findDocById(suggestion.docId, userId);
  const items = parseContentData(source?.contentData) ?? [];
  if (!source || countActiveContentItems(items) === 0) return false;
  const reseed = await loadReseedSources(userId, suggestion);
  const contentData = copyItemsWithReseedFirst(items, reseed, ulid);
  const isList = source.source === "list";
  const doc = await createDoc({
    userId,
    docType: source.docType,
    title: source.title ?? undefined,
    contentData,
    level: suggestion.level,
    status: "active",
    source: source.source,
  });
  await startActivityForDoc({
    userId,
    doc,
    level: suggestion.level,
    title: source.title ?? "",
    questionLimit: isList ? contentData.length : calculatePoolSize(contentData.length),
    channel,
    today,
    listItemCount: isList ? contentData.length : undefined,
    sourceActivityId,
  });
  return true;
}

export async function createSuggestedActivity(params: {
  userId: string;
  sourceActivityId: string;
  suggestion: ActivitySuggestion;
  channel: MessageChannel;
  today: Date;
}): Promise<void> {
  const { userId, sourceActivityId, suggestion, channel } = params;
  try {
    await sendAndSaveMessage({ channel, userId, message: formatActivityCreating() });
    const created =
      suggestion.kind === "topic"
        ? await createTopicActivity({ ...params, suggestion })
        : await createSourceActivity({ ...params, suggestion });
    if (!created) {
      await sendActivityCreationFailed(userId, channel);
      return;
    }
    await markActivitySuggestionUsed(sourceActivityId, userId);
  } catch (err) {
    console.error(`[createSuggestedActivity] user ${userId}`, err);
    await sendActivityCreationFailed(userId, channel);
  } finally {
    await clearUserActivityCreating(userId);
    await channel.notifyTypingStop(userId);
  }
}
