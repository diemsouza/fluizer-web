import { PROGRESS_HALF_MIN_TOTAL } from "../lib/constants";
import type { Activity } from "../lib/prisma";
import {
  resolveHalfMilestone,
  type ProgressRound,
} from "../core/activity-progress";
import { formatProgressMilestone } from "../core/formatters";
import {
  countAnsweredQuestions,
  countReviewedQuestions,
} from "../repo/questions.repo";
import type { FormattedMessage } from "../types/out-message";

// Chamado depois de gravar a resposta: o contador ja inclui ela.
export async function resolveAnswerMilestone(params: {
  activity: Pick<Activity, "id" | "userId" | "questionLimit">;
  round: ProgressRound | null;
}): Promise<FormattedMessage | null> {
  const { activity, round } = params;
  const total = activity.questionLimit;
  if (!round || total <= PROGRESS_HALF_MIN_TOTAL) return null;
  const answered =
    round === "first_round"
      ? await countAnsweredQuestions(activity.id, activity.userId)
      : await countReviewedQuestions(activity.id, activity.userId);
  const milestone = resolveHalfMilestone({ round, answered, total });
  if (!milestone) return null;
  return formatProgressMilestone({ milestone, answered, total });
}
