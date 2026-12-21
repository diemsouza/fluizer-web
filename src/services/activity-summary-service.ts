import { after } from "next/server";
import {
  aggregateActivity,
  MIN_VALID_QUESTIONS_FOR_MILESTONE,
  type ActivityAggregates,
} from "../core/activity-aggregates";
import {
  buildActivitySummaryInput,
  resolveActivitySummary,
  type ActivityEvidence,
  type ActivitySummary,
  type ActivitySummaryInput,
  type StrengthDivergence,
} from "../core/activity-summary";
import { DOUBT_USER_INTENT } from "../core/doubt";
import { computeActivityScore } from "../lib/activity-score";
import {
  findActivityAggregateContext,
  saveActivityAggregates,
  saveActivitySummary,
  updateActivityScore,
} from "../repo/activities.repo";
import { findUserMessagesByActivityIntent } from "../repo/messages.repo";
import {
  findQuestionScoresByActivity,
  findQuestionsForAggregates,
} from "../repo/questions.repo";
import { generateActivitySummary } from "../vendors/llm.vendor";

type LoadedEvidence = ActivityEvidence & { docId: string };

export type ActivitySummaryRun = {
  input: ActivitySummaryInput;
  rawOutput: string | null;
  error: string | null;
  summary: ActivitySummary | null;
  divergences: StrengthDivergence[];
};

async function recomputeScore(activityId: string): Promise<number> {
  const scores = await findQuestionScoresByActivity(activityId);
  return computeActivityScore(scores.map((q) => q.score));
}

async function loadEvidence(
  activityId: string,
  userId: string,
  score: number,
): Promise<LoadedEvidence | null> {
  const activity = await findActivityAggregateContext(activityId, userId);
  if (!activity) return null;
  const [questions, doubts] = await Promise.all([
    findQuestionsForAggregates(activityId, userId),
    findUserMessagesByActivityIntent(activityId, userId, DOUBT_USER_INTENT),
  ]);
  const aggregates = aggregateActivity({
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
  return { aggregates, questions, docId: activity.docId };
}

// So leitura: a nota recalculada entra no agregado sem ser gravada.
async function previewEvidence(
  activityId: string,
  userId: string,
): Promise<LoadedEvidence | null> {
  return loadEvidence(activityId, userId, await recomputeScore(activityId));
}

export async function buildActivityAggregates(
  activityId: string,
  userId: string,
): Promise<ActivityAggregates | null> {
  const evidence = await previewEvidence(activityId, userId);
  return evidence?.aggregates ?? null;
}

// A nota consolidada so e gravada em pontos especificos, entao sai recalculada
// e gravada antes de agregar.
async function persistScoreAndLoadEvidence(
  activityId: string,
  userId: string,
): Promise<LoadedEvidence | null> {
  const score = await recomputeScore(activityId);
  await updateActivityScore(activityId, score);
  return loadEvidence(activityId, userId, score);
}

async function closeEvidence(
  activityId: string,
  userId: string,
): Promise<LoadedEvidence | null> {
  const evidence = await persistScoreAndLoadEvidence(activityId, userId);
  if (!evidence) return null;
  await saveActivityAggregates(activityId, userId, evidence.aggregates);
  return evidence;
}

export async function closeActivityAggregates(
  activityId: string,
  userId: string,
): Promise<ActivityAggregates | null> {
  const evidence = await closeEvidence(activityId, userId);
  return evidence?.aggregates ?? null;
}

// Sem pergunta valida nao ha o que ler: nem chama o modelo.
async function runActivitySummary(
  evidence: LoadedEvidence,
  userId: string,
): Promise<ActivitySummaryRun> {
  const input = buildActivitySummaryInput(evidence);
  if (input.questions.length === 0) {
    return { input, rawOutput: null, error: null, summary: null, divergences: [] };
  }
  const { result, rawOutput, model, error } = await generateActivitySummary({
    input: JSON.stringify(input),
    userId,
    docId: evidence.docId,
  });
  if (!result) {
    return { input, rawOutput, error, summary: null, divergences: [] };
  }
  const { summary, divergences } = resolveActivitySummary({
    result,
    evidence,
    model,
    generatedAt: new Date(),
  });
  if (divergences.length > 0) {
    console.warn("[activity-summary] strength removed", {
      docId: evidence.docId,
      divergences,
    });
  }
  return { input, rawOutput, error, summary, divergences };
}

export type ActivitySummaryPreview = ActivitySummaryRun & {
  aggregates: ActivityAggregates;
};

// Para calibrar o prompt: roda sobre atividade que ja existe e nao grava nela.
export async function previewActivitySummary(
  activityId: string,
  userId: string,
): Promise<ActivitySummaryPreview | null> {
  const evidence = await previewEvidence(activityId, userId);
  if (!evidence) return null;
  const run = await runActivitySummary(evidence, userId);
  return { ...run, aggregates: evidence.aggregates };
}

export async function closeActivitySummary(
  activityId: string,
  userId: string,
): Promise<ActivitySummaryPreview | null> {
  const evidence = await closeEvidence(activityId, userId);
  if (!evidence) return null;
  const run = await runActivitySummary(evidence, userId);
  if (run.summary) await saveActivitySummary(activityId, userId, run.summary);
  return { ...run, aggregates: evidence.aggregates };
}

async function trySaveSummary(
  activityId: string,
  userId: string,
  evidence: LoadedEvidence,
): Promise<void> {
  try {
    const { summary } = await runActivitySummary(evidence, userId);
    if (summary) await saveActivitySummary(activityId, userId, summary);
  } catch (err) {
    console.error("[trySaveSummary] failed", { activityId, err });
  }
}

// Fecha o agregado na hora e deixa o resumo para after(): a pessoa nao espera o
// modelo. Para o fluxo do usuario: a agregacao e interna e uma falha nela nao pode
// travar o fim da rodada nem a troca de atividade.
export async function tryCloseActivityAggregates(
  activityId: string,
  userId: string,
): Promise<void> {
  try {
    const evidence = await closeEvidence(activityId, userId);
    if (evidence) after(() => trySaveSummary(activityId, userId, evidence));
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
    const evidence = await persistScoreAndLoadEvidence(activityId, userId);
    if (!evidence) return;
    const { aggregates } = evidence;
    const { validQuestions } = aggregates.coverage;
    if (validQuestions < MIN_VALID_QUESTIONS_FOR_MILESTONE) return;
    await saveActivityAggregates(activityId, userId, aggregates);
  } catch (err) {
    console.error("[trySaveMilestoneAggregates] failed", { activityId, err });
  }
}
