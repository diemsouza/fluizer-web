import { PROGRESS_HALF_MIN_TOTAL } from "../lib/constants";

export const PROGRESS_IMAGE_WIDTH = 1280;
export const PROGRESS_IMAGE_HEIGHT = 640;

export const PROGRESS_IMAGE_MILESTONES = [
  "first_round_half",
  "review_half",
] as const;

export type ProgressImageMilestone = (typeof PROGRESS_IMAGE_MILESTONES)[number];
export type ProgressRound = "first_round" | "review";

export function resolveHalfMilestone(params: {
  round: ProgressRound;
  answered: number;
  total: number;
}): ProgressImageMilestone | null {
  const { round, answered, total } = params;
  if (total <= PROGRESS_HALF_MIN_TOTAL) return null;
  // O contador sobe de 1 em 1 so na ocorrencia base: a igualdade acontece uma
  // vez por rodada, sem flag de envio.
  if (answered !== Math.ceil(total / 2)) return null;
  return round === "first_round" ? "first_round_half" : "review_half";
}

export function isProgressImageMilestone(
  value: unknown,
): value is ProgressImageMilestone {
  return (
    typeof value === "string" &&
    (PROGRESS_IMAGE_MILESTONES as readonly string[]).includes(value)
  );
}

export function progressImageUrl(milestone: ProgressImageMilestone): string {
  return `/images/progress/${milestone}.webp`;
}

export function readProgressMilestone(
  metadata: unknown,
): ProgressImageMilestone | null {
  if (!metadata || typeof metadata !== "object") return null;
  const { progressMilestone } = metadata as Record<string, unknown>;
  return isProgressImageMilestone(progressMilestone) ? progressMilestone : null;
}

export function resolveProgressRound(params: {
  isRoundCompleted: boolean;
  attemptCount: number;
  reviewedAt: Date | null;
}): ProgressRound | null {
  const { isRoundCompleted, attemptCount, reviewedAt } = params;
  if (!isRoundCompleted) return attemptCount === 0 ? "first_round" : null;
  return reviewedAt === null ? "review" : null;
}
