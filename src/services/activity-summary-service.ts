import {
  aggregateActivity,
  MIN_VALID_ANSWERS_FOR_MILESTONE,
  type ActivityAggregates,
} from "../core/activity-aggregates";
import { DOUBT_USER_INTENT } from "../core/doubt";
import { computeActivityScore } from "../lib/activity-score";
import {
  findActivityAggregateContext,
  saveActivityAggregates,
  updateActivityScore,
} from "../repo/activities.repo";
import { findUserMessagesByActivityIntent } from "../repo/messages.repo";
import {
  findQuestionScoresByActivity,
  findQuestionsForAggregates,
} from "../repo/questions.repo";

async function recomputeScore(activityId: string): Promise<number> {
  const scores = await findQuestionScoresByActivity(activityId);
  return computeActivityScore(scores.map((q) => q.score));
}

async function loadAggregates(
  activityId: string,
  userId: string,
  score: number,
): Promise<ActivityAggregates | null> {
  const activity = await findActivityAggregateContext(activityId, userId);
  if (!activity) return null;
  const [questions, doubts] = await Promise.all([
    findQuestionsForAggregates(activityId, userId),
    findUserMessagesByActivityIntent(activityId, userId, DOUBT_USER_INTENT),
  ]);
  return aggregateActivity({
    generatedAt: new Date(),
    score,
    level: activity.userLevel,
    // Lista que ganha termos reabre a rodada, mas completedAt fica: segue completo.
    isPartial: !activity.completedAt && !activity.roundCompleted,
    questionsDelivered: activity.questionCount,
    docMetadata: activity.doc.metadata,
    questions,
    doubts,
  });
}

// So leitura: a nota recalculada entra no agregado sem ser gravada.
export async function buildActivityAggregates(
  activityId: string,
  userId: string,
): Promise<ActivityAggregates | null> {
  return loadAggregates(activityId, userId, await recomputeScore(activityId));
}

// A nota consolidada so e gravada em pontos especificos, entao sai recalculada
// e gravada antes de agregar.
async function persistScoreAndLoadAggregates(
  activityId: string,
  userId: string,
): Promise<ActivityAggregates | null> {
  const score = await recomputeScore(activityId);
  await updateActivityScore(activityId, score);
  return loadAggregates(activityId, userId, score);
}

export async function closeActivityAggregates(
  activityId: string,
  userId: string,
): Promise<ActivityAggregates | null> {
  const aggregates = await persistScoreAndLoadAggregates(activityId, userId);
  if (aggregates) await saveActivityAggregates(activityId, userId, aggregates);
  return aggregates;
}

// Para o fluxo do usuario: a agregacao e interna e uma falha nela nao pode
// travar o fim da rodada nem a troca de atividade.
export async function tryCloseActivityAggregates(
  activityId: string,
  userId: string,
): Promise<void> {
  try {
    await closeActivityAggregates(activityId, userId);
  } catch (err) {
    console.error("[tryCloseActivityAggregates] failed", { activityId, err });
  }
}

// Metade da rodada: deixa evidencia de quem abandona antes do fechamento. So o
// aggregates, nunca IA aqui.
export async function trySaveMilestoneAggregates(
  activityId: string,
  userId: string,
): Promise<void> {
  try {
    const aggregates = await persistScoreAndLoadAggregates(activityId, userId);
    if (!aggregates) return;
    const { validAnswers } = aggregates.coverage;
    if (validAnswers < MIN_VALID_ANSWERS_FOR_MILESTONE) return;
    await saveActivityAggregates(activityId, userId, aggregates);
  } catch (err) {
    console.error("[trySaveMilestoneAggregates] failed", { activityId, err });
  }
}
