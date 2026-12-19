import { after } from "next/server";
import { PROGRESS_HALF_MIN_TOTAL } from "../lib/constants";
import type { Activity } from "../lib/prisma";
import {
  resolveHalfMilestone,
  type ProgressImageMilestone,
  type ProgressRound,
} from "../core/activity-progress";
import { formatProgressMilestone } from "../core/formatters";
import {
  countAnsweredQuestions,
  countReviewedQuestions,
} from "../repo/questions.repo";
import { trySaveMilestoneAggregates } from "./activity-summary-service";
import {
  sendAndSaveMessage,
  type SendAndSaveMessageParams,
} from "./message-sender-service";

export type AnswerMilestone = {
  milestone: ProgressImageMilestone;
  answered: number;
  total: number;
};

// Chamado depois de gravar a resposta: o contador ja inclui ela.
export async function resolveAnswerMilestone(params: {
  activity: Pick<Activity, "id" | "userId" | "questionLimit">;
  round: ProgressRound | null;
}): Promise<AnswerMilestone | null> {
  const { activity, round } = params;
  const total = activity.questionLimit;
  if (!round || total <= PROGRESS_HALF_MIN_TOTAL) return null;
  const answered =
    round === "first_round"
      ? await countAnsweredQuestions(activity.id, activity.userId)
      : await countReviewedQuestions(activity.id, activity.userId);
  const milestone = resolveHalfMilestone({ round, answered, total });
  if (!milestone) return null;
  return { milestone, answered, total };
}

// after() em vez de promise solta: a Vercel pode encerrar a funcao no fim do
// turno e cortar a gravacao.
function scheduleMilestoneAggregates(activityId: string, userId: string): void {
  try {
    after(() => trySaveMilestoneAggregates(activityId, userId));
  } catch (err) {
    console.error("[scheduleMilestoneAggregates] failed", { activityId, err });
  }
}

// A mensagem e a gravacao sao independentes: tirar uma nao tira a outra.
export async function handleAnswerMilestone(
  reached: AnswerMilestone,
  params: Omit<SendAndSaveMessageParams, "message" | "intent"> & {
    activityId: string;
  },
): Promise<void> {
  await sendAndSaveMessage({
    ...params,
    message: formatProgressMilestone(reached),
    intent: "progress_milestone",
  });
  scheduleMilestoneAggregates(params.activityId, params.userId);
}
