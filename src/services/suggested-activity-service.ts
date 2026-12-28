import type { ActivitySuggestion } from "../core/activity-suggestion";
import type { ResolvedActivityRequest } from "../core/activity-request";
import { parseContentData, type ReseedSource } from "../core/content-data";
import { formatActivityCreating } from "../core/formatters";
import type { User } from "../lib/prisma";
import { findActivityById, markActivitySuggestionUsed } from "../repo/activities.repo";
import { findDocById } from "../repo/docs.repo";
import { clearUserActivityCreating, markUserActivityCreating } from "../repo/users.repo";
import type { ContentItem } from "../types/content-item";
import type { MessageChannel } from "../types/message-channel";
import { resolveSuggestionForUse } from "./activity-suggestion-service";
import { sendAndSaveMessage } from "./message-sender-service";
import {
  checkCanCreateActivity,
  generateAndCreateActivity,
  sendActivityCreationFailed,
  type ActivityCreationBlock,
} from "./new-activity-service";

export type SuggestedActivityOutcome =
  | ActivityCreationBlock
  | { status: "unavailable" }
  | { status: "created"; suggestion: ActivitySuggestion };

type CreationUser = Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">;

function toActivityRequest(suggestion: ActivitySuggestion): ResolvedActivityRequest {
  const { domainKey, topic, level, focusKeys } = suggestion;
  return { domainKey, topic, level, focusKeys };
}

// Mesmas travas da criacao normal (plano, cap, outra em andamento). Sem sugestao
// util, unavailable: quem chama cai no fluxo de escolha, sem erro.
export async function prepareSuggestedActivity(
  user: CreationUser,
  sourceActivityId: string,
): Promise<SuggestedActivityOutcome> {
  const block = await checkCanCreateActivity(user);
  if (block) return block;
  await markUserActivityCreating(user.id);
  try {
    const suggestion = await resolveSuggestionForUse(sourceActivityId, user.id);
    if (!suggestion) {
      await clearUserActivityCreating(user.id);
      return { status: "unavailable" };
    }
    await markUserActivityCreating(user.id, toActivityRequest(suggestion));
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

export async function createSuggestedActivity(params: {
  userId: string;
  sourceActivityId: string;
  suggestion: ActivitySuggestion;
  channel: MessageChannel;
  today: Date;
}): Promise<void> {
  const { userId, sourceActivityId, suggestion, channel, today } = params;
  try {
    await sendAndSaveMessage({ channel, userId, message: formatActivityCreating() });
    const { subtopics, errorPattern } = suggestion;
    const created = await generateAndCreateActivity(
      userId,
      toActivityRequest(suggestion),
      channel,
      today,
      {
        subtopics,
        reseed: await loadReseedSources(userId, suggestion),
        errorPattern,
        sourceActivityId,
      },
    );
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
