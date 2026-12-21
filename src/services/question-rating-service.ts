import { QuestionRatingKind } from "../lib/prisma";
import { QuestionRatingConflictError } from "../lib/custom-errors";
import { shouldRegenerateQuestion } from "../core/question-rating";
import { findLastActiveActivityByUser } from "../repo/activities.repo";
import {
  findUserQuestionById,
  saveQuestionRating,
} from "../repo/questions.repo";
import { findPracticeActions } from "./practice-pill-service";
import { tryCloseActivityAggregates } from "./activity-summary-service";

// Status, score, contadores e SM-2 ficam de fora: a avaliacao e sobre a
// pergunta, nao sobre a tentativa.
export async function rateQuestion(params: {
  userId: string;
  questionId: string;
  rating: boolean;
  ratingKind: QuestionRatingKind | null;
  ratingNote: string | null;
  today: Date;
}): Promise<void> {
  const { userId, questionId, rating, ratingKind, ratingNote, today } = params;
  const activity = await findLastActiveActivityByUser(userId);
  const actions = activity
    ? await findPracticeActions(activity, userId, today)
    : null;
  if (actions?.questionId !== questionId || actions.rating !== null) {
    throw new QuestionRatingConflictError();
  }
  const hasProblem = shouldRegenerateQuestion(rating, ratingKind);
  const isSaved = await saveQuestionRating({
    id: questionId,
    userId,
    messageId: actions.messageId,
    rating,
    ratingKind,
    ratingNote,
    hasProblem,
  });
  if (!isSaved) throw new QuestionRatingConflictError();
  if (hasProblem && activity?.completedAt) {
    await recloseIfRoundClosingQuestion(activity.id, activity.completedAt, {
      questionId,
      userId,
    });
  }
}

// A rodada fecha junto com o feedback da ultima pergunta, antes da avaliacao
// dela: avaliacao negativa dessa resposta tira a tentativa das validas, entao o
// agregado e o resumo sao refeitos. Na revisao, answeredAt passa de completedAt.
async function recloseIfRoundClosingQuestion(
  activityId: string,
  completedAt: Date,
  target: { questionId: string; userId: string },
): Promise<void> {
  const { questionId, userId } = target;
  const question = await findUserQuestionById(questionId, userId);
  if (!question?.answeredAt || question.answeredAt > completedAt) return;
  await tryCloseActivityAggregates(activityId, userId);
}
