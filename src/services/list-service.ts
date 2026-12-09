import { ulid } from "ulid";
import { canPractice } from "../core/access";
import {
  appendContentData,
  buildContentData,
  countActiveContentItems,
  parseContentData,
} from "../core/content-data";
import { toComparable } from "../core/eval-tip";
import { formatListCreationFailed } from "../core/formatters";
import {
  buildListTitle,
  checkListCount,
  parseListLines,
  resolveListLimits,
} from "../core/list-input";
import { LIST_MAX_ITEMS, LIST_MIN_ITEMS } from "../lib/constants";
import { Level, User } from "../lib/prisma";
import { generateListValidation } from "../vendors/llm.vendor";
import { findDocById, createDoc, updateDoc } from "../repo/docs.repo";
import {
  findActivityById,
  findCurrentActivityByUser,
  updateActivity,
} from "../repo/activities.repo";
import {
  clearUserActivityCreating,
  markUserActivityCreating,
  updateUserLevel,
} from "../repo/users.repo";
import { MessageChannel } from "../types/message-channel";
import type { ContentItem } from "../types/content-item";
import type { DiscardedListLine, ListItemInput } from "../types/list-terms";
import {
  ActivityCreationBlock,
  checkCanCreateActivity,
  startActivityForDoc,
} from "./new-activity-service";
import { sendAndSaveMessage } from "./message-sender-service";

export type ListValidationOutcome =
  | { status: "plan_expired" }
  | { status: "too_few" | "too_many" | "full"; max: number }
  | { status: "failed" }
  | {
      status: "ok";
      items: ListItemInput[];
      discarded: DiscardedListLine[];
      canCreate: boolean;
    };

export type ListActivityOutcome =
  | ActivityCreationBlock
  | { status: "insufficient_content" }
  | { status: "created"; contentData: ContentItem[] };

export type AddListTermsOutcome =
  | { status: "not_found" }
  | { status: "not_list" }
  | { status: "full" }
  | { status: "too_many"; max: number }
  | { status: "empty" }
  | { status: "added"; added: number; total: number };

type ListUser = Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">;

const DUPLICATE_REASON = "Já está na lista.";
const UNPROCESSED_REASON = "Não foi possível validar esta linha. Tente de novo.";

function keepFirstByTerm<T extends { term: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = toComparable(item.term);
    if (key === "" || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// existingTerms: termos ja cadastrados na atividade, quando e adicao.
export async function validateList(
  user: ListUser,
  text: string,
  existing: ContentItem[] | null,
): Promise<ListValidationOutcome> {
  if (!canPractice(user)) return { status: "plan_expired" };
  const lines = parseListLines(text);
  const limits = resolveListLimits(existing?.length);
  const count = checkListCount(lines.length, limits);
  if (count === "full" || count === "too_many") {
    return { status: count, max: limits.max };
  }

  const result = await generateListValidation({
    lines: lines.map((line) => line.raw),
    userId: user.id,
  });
  if (!result) return { status: "failed" };

  const existingTerms = new Set(
    (existing ?? []).map((item) => toComparable(item.term)),
  );
  const discarded: DiscardedListLine[] = [...result.discarded];
  const items: ListItemInput[] = [];
  for (const item of keepFirstByTerm(result.items)) {
    if (existingTerms.has(toComparable(item.term))) {
      discarded.push({ raw: item.raw, reason: DUPLICATE_REASON });
      continue;
    }
    items.push(item);
  }
  const answered = new Set(
    [...result.items, ...result.discarded].map((entry) => entry.raw),
  );
  for (const line of lines) {
    if (!answered.has(line.raw)) {
      discarded.push({ raw: line.raw, reason: UNPROCESSED_REASON });
    }
  }
  const accepted = items.slice(0, limits.max);
  return {
    status: "ok",
    items: accepted,
    discarded,
    canCreate: accepted.length >= limits.min,
  };
}

export async function prepareListActivity(
  user: ListUser,
  level: Level,
  items: ListItemInput[],
): Promise<ListActivityOutcome> {
  const block = await checkCanCreateActivity(user);
  if (block) return block;

  const contentData = buildContentData(
    keepFirstByTerm(items).slice(0, LIST_MAX_ITEMS),
    ulid,
  );
  if (contentData.length < LIST_MIN_ITEMS) {
    return { status: "insufficient_content" };
  }

  await updateUserLevel(user.id, level);
  await markUserActivityCreating(user.id);
  return { status: "created", contentData };
}

export async function createListActivity(
  userId: string,
  level: Level,
  contentData: ContentItem[],
  channel: MessageChannel,
  today: Date,
): Promise<void> {
  try {
    const title = buildListTitle(contentData.map((item) => item.term));
    const doc = await createDoc({
      userId,
      docType: "text",
      title,
      contentData,
      level,
      status: "active",
      source: "list",
    });
    await startActivityForDoc({
      userId,
      doc,
      level,
      title,
      questionLimit: countActiveContentItems(contentData),
      channel,
      today,
      listItemCount: countActiveContentItems(contentData),
    });
  } catch (err) {
    console.error(`[createListActivity] user ${userId}`, err);
    const activity = await findCurrentActivityByUser(userId);
    await sendAndSaveMessage({
      channel,
      userId,
      activityId: activity?.id,
      message: formatListCreationFailed(),
      intent: "system_error",
    });
  } finally {
    await clearUserActivityCreating(userId);
    await channel.notifyTypingStop(userId);
  }
}

export type ListTermsState = {
  items: { id: string; term: string; meaning: string }[];
  total: number;
};

async function findListActivityDoc(
  userId: string,
  activityId: string,
): Promise<
  | { status: "not_found" | "not_list" }
  | {
      status: "ok";
      docId: string;
      existing: ContentItem[];
      questionLimit: number;
      roundCompleted: boolean;
    }
> {
  const activity = await findActivityById(activityId, userId);
  if (!activity || !["active", "paused"].includes(activity.status)) {
    return { status: "not_found" };
  }
  const doc = await findDocById(activity.docId, userId);
  if (!doc) return { status: "not_found" };
  if (doc.source !== "list") return { status: "not_list" };
  return {
    status: "ok",
    docId: doc.id,
    existing: parseContentData(doc.contentData) ?? [],
    questionLimit: activity.questionLimit,
    roundCompleted: activity.roundCompleted,
  };
}

export async function findListTerms(
  userId: string,
  activityId: string,
): Promise<ListTermsState | { status: "not_found" | "not_list" }> {
  const found = await findListActivityDoc(userId, activityId);
  if (found.status !== "ok") return found;
  return {
    items: found.existing.map(({ id, term, meaning }) => ({
      id,
      term,
      meaning,
    })),
    total: found.existing.length,
  };
}

export async function validateListTerms(
  user: ListUser,
  activityId: string,
  text: string,
): Promise<ListValidationOutcome | { status: "not_found" | "not_list" }> {
  const found = await findListActivityDoc(user.id, activityId);
  if (found.status !== "ok") return found;
  return validateList(user, text, found.existing);
}

export async function addListTerms(
  user: ListUser,
  activityId: string,
  items: ListItemInput[],
): Promise<AddListTermsOutcome> {
  const found = await findListActivityDoc(user.id, activityId);
  if (found.status !== "ok") return found;
  const { existing } = found;

  const limits = resolveListLimits(existing.length);
  if (limits.max === 0) return { status: "full" };

  const known = new Set(existing.map((item) => toComparable(item.term)));
  const fresh = keepFirstByTerm(items).filter(
    (item) => !known.has(toComparable(item.term)),
  );
  if (fresh.length === 0) return { status: "empty" };
  if (fresh.length > limits.max) return { status: "too_many", max: limits.max };

  const merged = appendContentData(existing, fresh, ulid);
  const added = merged.length - existing.length;
  if (added === 0) return { status: "empty" };

  await updateDoc(found.docId, user.id, { contentData: merged });
  // Sem subir o limite a atividade terminaria antes de usar os itens novos; com
  // a rodada ja encerrada, reabre para eles serem perguntados.
  await updateActivity(activityId, user.id, {
    ...(found.questionLimit > 0
      ? { questionLimit: found.questionLimit + added }
      : {}),
    ...(found.roundCompleted ? { roundCompleted: false } : {}),
  });
  return { status: "added", added, total: merged.length };
}
