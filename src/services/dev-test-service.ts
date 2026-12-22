import { createHash } from "node:crypto";
import { getFakePhoneConfig } from "../lib/fake-phone-config";
import { TRIAL_DAYS } from "../lib/constants";
import { startOfUserDay } from "../lib/datetime-utils";
import { computeActivityScore } from "../lib/activity-score";
import { DevPrefixMissingError } from "../lib/custom-errors";
import {
  findOrCreateUser,
  findUserById,
  updateUserPlan,
} from "../repo/users.repo";
import { resetDailyUsageCounters } from "../repo/daily-usage.repo";
import {
  findActivityOwnerId,
  findActivitySummaryState,
  findLastActiveActivityByUser,
  findLastActivityDump,
} from "../repo/activities.repo";
import { shiftAnsweredQuestionsRevision } from "../repo/questions.repo";
import { findActivityMessageRows } from "../repo/messages.repo";
import type { ActivityAggregates } from "../core/activity-aggregates";
import {
  buildActivityAggregates,
  closeActivitySummary,
  previewActivitySummary,
  type ActivitySummaryPreview,
} from "./activity-summary-service";
import {
  previewActivitySuggestion,
  requestActivitySuggestion,
  type ActivitySuggestionRun,
} from "./activity-suggestion-service";

const ROUND_PHONE_SUFFIX_LENGTH = 8;
const DEFAULT_RIGHT_DAYS = 1;
const DEFAULT_WRONG_DAYS = 2;

// Mesma rodada, mesmo numero; rodadas diferentes, contas diferentes.
function buildRoundPhone(prefix: string, roundId: string): string {
  const hash = createHash("sha256").update(roundId).digest();
  const suffix = (hash.readUInt32BE(0) % 10 ** ROUND_PHONE_SUFFIX_LENGTH)
    .toString()
    .padStart(ROUND_PHONE_SUFFIX_LENGTH, "0");
  return `${prefix}${suffix}`;
}

export async function ensureTestAccount(
  roundId: string,
): Promise<{ userId: string; phone: string; isNew: boolean }> {
  const { prefix } = getFakePhoneConfig();
  if (!prefix) throw new DevPrefixMissingError();
  const phone = buildRoundPhone(prefix, roundId);
  const { user, isNew } = await findOrCreateUser({
    identity: { phone },
    planExpiresAt: new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000),
    source: null,
    sourceData: null,
    name: `Agent Test ${roundId}`,
  });
  return { userId: user.id, phone, isNew };
}

export async function makeTestAccountPro(userId: string): Promise<void> {
  await updateUserPlan(userId, {
    planCode: "pro",
    planStatus: "active",
    planExpiresAt: null,
  });
}

export async function resetTestAccountDailyUsage(userId: string): Promise<void> {
  const user = await findUserById(userId);
  if (!user) return;
  await resetDailyUsageCounters(userId, startOfUserDay(new Date(), user.timezone));
}

export async function releaseTestAccountReview(
  userId: string,
  options: { rightDays?: number; wrongDays?: number },
): Promise<{ activityId: string | null; shiftedRight: number; shiftedWrong: number }> {
  const activity = await findLastActiveActivityByUser(userId);
  if (!activity) return { activityId: null, shiftedRight: 0, shiftedWrong: 0 };
  const shiftedRight = await shiftAnsweredQuestionsRevision(
    activity.id,
    ["right"],
    options.rightDays ?? DEFAULT_RIGHT_DAYS,
  );
  const shiftedWrong = await shiftAnsweredQuestionsRevision(
    activity.id,
    ["wrong", "partial"],
    options.wrongDays ?? DEFAULT_WRONG_DAYS,
  );
  return { activityId: activity.id, shiftedRight, shiftedWrong };
}

export async function getTestAccountActivityDump(userId: string): Promise<unknown> {
  const activity = await findLastActivityDump(userId);
  if (!activity) return null;
  const { doc, questions, ...activityFields } = activity;
  const messages = await findActivityMessageRows(activity.id, userId);
  return {
    activity: activityFields,
    scoreBreakdown: {
      activityScore: activity.score,
      recomputedScore: computeActivityScore(questions.map((q) => q.score)),
      questionScores: questions.map((q) => ({ id: q.id, score: q.score })),
    },
    doc: { id: doc.id, source: doc.source, level: doc.level },
    contentItems: doc.contentData,
    questions,
    messages,
  };
}

export type DevActivitySummary = {
  activityId: string;
  storedScore: number | null;
  recomputedScore: number | null;
  aggregates: ActivityAggregates | null;
  storedLearningData: unknown;
};

export async function findDevActivityOwner(
  activityId: string,
): Promise<string | null> {
  return findActivityOwnerId(activityId);
}

async function toDevActivitySummary(
  activityId: string,
  userId: string,
  aggregates: ActivityAggregates | null,
): Promise<DevActivitySummary> {
  const stored = await findActivitySummaryState(activityId, userId);
  return {
    activityId,
    storedScore: stored?.score ?? null,
    recomputedScore: aggregates?.score ?? null,
    aggregates,
    storedLearningData: stored?.learningData ?? null,
  };
}

export async function previewDevActivitySummary(
  activityId: string,
  userId: string,
): Promise<DevActivitySummary> {
  const aggregates = await buildActivityAggregates(activityId, userId);
  return toDevActivitySummary(activityId, userId, aggregates);
}

export type DevActivitySummaryRun = DevActivitySummary & {
  run: Omit<ActivitySummaryPreview, "aggregates"> | null;
};

async function toDevActivitySummaryRun(
  activityId: string,
  userId: string,
  preview: ActivitySummaryPreview | null,
): Promise<DevActivitySummaryRun> {
  if (!preview) {
    return { ...(await toDevActivitySummary(activityId, userId, null)), run: null };
  }
  const { aggregates, ...run } = preview;
  return { ...(await toDevActivitySummary(activityId, userId, aggregates)), run };
}

export async function dryRunDevActivitySummary(
  activityId: string,
  userId: string,
): Promise<DevActivitySummaryRun> {
  const preview = await previewActivitySummary(activityId, userId);
  return toDevActivitySummaryRun(activityId, userId, preview);
}

export async function closeDevActivitySummary(
  activityId: string,
  userId: string,
): Promise<DevActivitySummaryRun> {
  const closed = await closeActivitySummary(activityId, userId);
  return toDevActivitySummaryRun(activityId, userId, closed);
}

// dryRun gera sem gravar e ignora a gravada; sem dryRun segue a regra do produto.
export async function runDevActivitySuggestion(
  activityId: string,
  userId: string,
  isDryRun: boolean,
): Promise<ActivitySuggestionRun | null> {
  if (isDryRun) return previewActivitySuggestion(activityId, userId);
  return requestActivitySuggestion(activityId, userId);
}
