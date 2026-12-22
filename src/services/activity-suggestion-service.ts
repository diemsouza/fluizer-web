import { MIN_VALID_QUESTIONS_FOR_GUIDED_PATH } from "../core/activity-aggregates";
import {
  ACTIVITY_SUGGESTION_VERSION,
  buildReinforceSuggestion,
  buildReseedCandidates,
  buildSourceSuggestion,
  buildTopicSuggestionContext,
  buildTopicSuggestionInput,
  completeTopicSuggestion,
  hasSuggestionEvidence,
  isReinforceAllowed,
  isSuggestionCurrent,
  readLearningData,
  resolveReseedCap,
  resolveTopicSuggestion,
  revalidateTopicSuggestion,
  SUGGESTION_PREVIOUS_SUMMARIES,
  toSuggestionEvidence,
  toUnreviewedItems,
  type ActivitySuggestion,
  type StoredLearningData,
  type SuggestionEvidence,
  type SuggestionHistoryEntry,
  type SuggestionPurpose,
  type SuggestionRejection,
  type TopicSuggestionContext,
  type TopicSuggestionInput,
  type UnreviewedItem,
} from "../core/activity-suggestion";
import { countActiveContentItems, parseContentData } from "../core/content-data";
import {
  resolveGenericReason,
  resolveSuggestionReason,
  type SuggestionReasonKey,
} from "../core/suggestion-reason";
import { ACTIVITY_ELIGIBLE_SCORE } from "../lib/activity-score";
import { getDomainLabel, MAX_ACTIVITY_QUESTIONS } from "../lib/constants";
import type { Level } from "../lib/prisma";
import {
  findActivitySuggestionContext,
  findActivityTopicHistory,
  findLatestActivityId,
  findLatestUnusedSuggestionActivityId,
  findPreviousActivityLearningData,
  markActivitySuggestionUsed,
  saveActivitySuggestion,
} from "../repo/activities.repo";
import { findUnreviewedAnsweredQuestions } from "../repo/questions.repo";
import { findUserById } from "../repo/users.repo";
import { closeActivitySummary } from "./activity-summary-service";
import type { GeneratedDocMetadata } from "../types/domain";
import {
  generateActivitySuggestion,
  generateTopicValidation,
} from "../vendors/llm.vendor";

// Para o dry run da rota de dev: com o que entrou e saiu do modelo.
export type ActivitySuggestionRun = {
  suggestion: ActivitySuggestion | null;
  rejection: SuggestionRejection | null;
  isStored: boolean;
  input: TopicSuggestionInput | null;
  rawOutput: string | null;
  error: string | null;
};

type SuggestionContext = NonNullable<
  Awaited<ReturnType<typeof findActivitySuggestionContext>>
>;

const EMPTY_RUN: ActivitySuggestionRun = {
  suggestion: null,
  rejection: null,
  isStored: false,
  input: null,
  rawOutput: null,
  error: null,
};

// Quem pula atividade sem resumo nao some da janela: busca alem das 2.
const PREVIOUS_SUMMARY_LOOKUP = 10;

function rejected(
  rejection: SuggestionRejection,
  extra: Partial<ActivitySuggestionRun> = {},
): ActivitySuggestionRun {
  return { ...EMPTY_RUN, ...extra, rejection };
}

async function resolveLevel(userId: string, fallback: Level): Promise<Level> {
  const user = await findUserById(userId);
  return user?.level ?? fallback;
}

async function loadUnreviewed(
  ctx: SuggestionContext,
  userId: string,
): Promise<UnreviewedItem[]> {
  const questions = await findUnreviewedAnsweredQuestions(ctx.id, userId);
  return toUnreviewedItems(questions, parseContentData(ctx.doc.contentData) ?? []);
}

function buildSourceRun(
  ctx: SuggestionContext,
  evidence: SuggestionEvidence,
  unreviewed: UnreviewedItem[],
  level: Level,
): ActivitySuggestionRun {
  const items = parseContentData(ctx.doc.contentData) ?? [];
  const result = buildSourceSuggestion({
    evidence,
    unreviewed,
    docId: ctx.docId,
    activeItemCount: countActiveContentItems(items),
    level,
    generatedAt: new Date(),
  });
  if (typeof result === "string") return rejected(result);
  return { ...EMPTY_RUN, suggestion: result };
}

async function loadPreviousEvidence(
  userId: string,
  before: Date,
): Promise<SuggestionEvidence[]> {
  const rows = await findPreviousActivityLearningData(
    userId,
    before,
    PREVIOUS_SUMMARY_LOOKUP,
  );
  return rows
    .map(({ id, learningData }) => toSuggestionEvidence(id, readLearningData(learningData)))
    .filter((evidence): evidence is SuggestionEvidence => evidence !== null)
    .slice(0, SUGGESTION_PREVIOUS_SUMMARIES);
}

async function loadHistory(
  userId: string,
  until: Date,
): Promise<SuggestionHistoryEntry[]> {
  const rows = await findActivityTopicHistory(userId, until);
  return rows.map(({ id, doc }) => ({
    activityId: id,
    metadata:
      doc.source === "generated" ? (doc.metadata as GeneratedDocMetadata | null) : null,
  }));
}

// Moderacao so do assunto novo: o atual ja passou por ela na criacao.
async function moderateTopic(
  topic: string,
  context: TopicSuggestionContext,
  level: Level,
  userId: string,
): Promise<string[] | null> {
  const validated = await generateTopicValidation({
    level,
    domain: getDomainLabel(context.domainKey),
    topic,
    userId,
  });
  return validated.status === "valid" ? validated.subtopics : null;
}

async function buildTopicRun(
  ctx: SuggestionContext,
  evidence: SuggestionEvidence,
  unreviewed: UnreviewedItem[],
  level: Level,
  userId: string,
): Promise<ActivitySuggestionRun> {
  const [previous, history] = await Promise.all([
    loadPreviousEvidence(userId, ctx.createdAt),
    loadHistory(userId, ctx.createdAt),
  ]);
  const newestFirst = [evidence, ...previous];
  const context = buildTopicSuggestionContext({
    current: ctx.doc.metadata as GeneratedDocMetadata,
    history,
    newestFirst,
    unreviewed,
    nextItemCount: MAX_ACTIVITY_QUESTIONS,
  });
  if (typeof context === "string") return rejected(context);
  const input = buildTopicSuggestionInput(context, newestFirst);
  return generateTopicRun({ input, context, evidence, level, userId, docId: ctx.docId });
}

async function generateTopicRun(params: {
  input: TopicSuggestionInput;
  context: TopicSuggestionContext;
  evidence: SuggestionEvidence;
  level: Level;
  userId: string;
  docId: string;
}): Promise<ActivitySuggestionRun> {
  const { input, context, evidence, level, userId, docId } = params;
  const { result, rawOutput, model, error } = await generateActivitySuggestion({
    input: JSON.stringify(input),
    userId,
    docId,
  });
  const trace = { input, rawOutput, error };
  if (!result) return rejected("generation_failed", trace);
  const draft = resolveTopicSuggestion(result, context);
  if (typeof draft === "string") return rejected(draft, trace);
  const moderatedSubtopics =
    draft.topicMode === "new_topic"
      ? await moderateTopic(draft.topic, context, level, userId)
      : null;
  const suggestion = completeTopicSuggestion({
    draft,
    context,
    moderatedSubtopics,
    evidence,
    level,
    model,
    generatedAt: new Date(),
  });
  if (typeof suggestion === "string") return rejected(suggestion, trace);
  return { ...EMPTY_RUN, ...trace, suggestion };
}

async function runSuggestion(
  ctx: SuggestionContext,
  userId: string,
): Promise<ActivitySuggestionRun> {
  const evidence = toSuggestionEvidence(ctx.id, readLearningData(ctx.learningData));
  if (!evidence || !hasSuggestionEvidence(evidence)) {
    return rejected("below_evidence_floor");
  }
  const [level, unreviewed] = await Promise.all([
    resolveLevel(userId, ctx.userLevel),
    loadUnreviewed(ctx, userId),
  ]);
  if (ctx.doc.source !== "generated") {
    return buildSourceRun(ctx, evidence, unreviewed, level);
  }
  return buildTopicRun(ctx, evidence, unreviewed, level, userId);
}

// Base parcial (agregado da metade da rodada, sem diagnostico): roda a chamada 1
// sob demanda, sem nada agendado. Abaixo do piso nem chama.
async function ensureDiagnosis(
  ctx: SuggestionContext,
  userId: string,
): Promise<SuggestionContext | null> {
  const { aggregates, diagnosis } = readLearningData(ctx.learningData);
  if (!aggregates || diagnosis) return ctx;
  if (aggregates.coverage.validQuestions < MIN_VALID_QUESTIONS_FOR_GUIDED_PATH) {
    return ctx;
  }
  await closeActivitySummary(ctx.id, userId);
  return findActivitySuggestionContext(ctx.id, userId);
}

// Gravada e atual: devolve sem chamar nada. Sem sugestao nada e gravado, e o
// proximo pedido tenta de novo.
export async function requestActivitySuggestion(
  activityId: string,
  userId: string,
): Promise<ActivitySuggestionRun | null> {
  const loaded = await findActivitySuggestionContext(activityId, userId);
  const ctx = loaded && (await ensureDiagnosis(loaded, userId));
  if (!ctx) return null;
  const data = readLearningData(ctx.learningData);
  if (isSuggestionCurrent(data) && data.suggestion) {
    return { ...EMPTY_RUN, suggestion: data.suggestion, isStored: true };
  }
  const run = await runSuggestion(ctx, userId);
  if (run.suggestion) {
    await saveActivitySuggestion(activityId, userId, run.suggestion);
  }
  if (run.rejection) {
    console.warn("[activity-suggestion] empty", { activityId, rejection: run.rejection });
  }
  return run;
}

// Para calibrar: gera sempre, ignora a gravada e nao grava.
export async function previewActivitySuggestion(
  activityId: string,
  userId: string,
): Promise<ActivitySuggestionRun | null> {
  const ctx = await findActivitySuggestionContext(activityId, userId);
  if (!ctx) return null;
  return runSuggestion(ctx, userId);
}

// Ponto de entrada do produto: falha, demora ou reprovacao viram campo vazio,
// nunca erro para o usuario.
export async function getActivitySuggestion(
  activityId: string,
  userId: string,
): Promise<ActivitySuggestion | null> {
  try {
    const run = await requestActivitySuggestion(activityId, userId);
    return run?.suggestion ?? null;
  } catch (err) {
    console.error("[getActivitySuggestion] failed", { activityId, err });
    return null;
  }
}

async function buildRevalidationContext(
  ctx: SuggestionContext,
  userId: string,
): Promise<TopicSuggestionContext | SuggestionRejection> {
  return buildTopicSuggestionContext({
    current: ctx.doc.metadata as GeneratedDocMetadata,
    history: await loadHistory(userId, new Date()),
    newestFirst: [],
    unreviewed: [],
    nextItemCount: MAX_ACTIVITY_QUESTIONS,
  });
}

// Reprovada no uso: marca como usada e some, sem erro para a pessoa.
async function revalidateStored(
  ctx: SuggestionContext,
  suggestion: ActivitySuggestion,
  userId: string,
): Promise<boolean> {
  if (suggestion.kind === "source") return true;
  const context = await buildRevalidationContext(ctx, userId);
  const rejection =
    typeof context === "string"
      ? context
      : revalidateTopicSuggestion(suggestion, context);
  if (!rejection) return true;
  console.warn("[activity-suggestion] stale", { activityId: ctx.id, rejection });
  await markActivitySuggestionUsed(ctx.id, userId);
  return false;
}

function readUsableSuggestion(data: StoredLearningData): ActivitySuggestion | null {
  const { suggestion } = data;
  if (!suggestion || suggestion.version !== ACTIVITY_SUGGESTION_VERSION) return null;
  return suggestion;
}

export type ActivityRecommendation = {
  activityId: string;
  title: string;
  reasonKey: SuggestionReasonKey | null;
};

function toRecommendation(
  ctx: SuggestionContext,
  suggestion: ActivitySuggestion,
  data: StoredLearningData,
): ActivityRecommendation {
  const title = suggestion.kind === "topic" ? suggestion.subtopic : (ctx.doc.title ?? "");
  return {
    activityId: ctx.id,
    title,
    reasonKey: resolveSuggestionReason(suggestion, data.diagnosis ?? null),
  };
}

async function findRecommendation(userId: string): Promise<ActivityRecommendation | null> {
  const latestId = await findLatestActivityId(userId);
  if (latestId) await getActivitySuggestion(latestId, userId);
  const activityId = await findLatestUnusedSuggestionActivityId(userId);
  if (!activityId) return null;
  const ctx = await findActivitySuggestionContext(activityId, userId);
  if (!ctx) return null;
  const data = readLearningData(ctx.learningData);
  const suggestion = readUsableSuggestion(data);
  if (!suggestion || !(await revalidateStored(ctx, suggestion, userId))) return null;
  return toRecommendation(ctx, suggestion, data);
}

// Opcao "Recomendado" da modal: gera para a atividade mais recente e devolve a
// mais recente nao usada. Qualquer falha vira null, nunca erro.
export async function getActivityRecommendation(
  userId: string,
): Promise<ActivityRecommendation | null> {
  try {
    return await findRecommendation(userId);
  } catch (err) {
    console.error("[getActivityRecommendation] failed", { userId, err });
    return null;
  }
}

async function buildReinforce(
  ctx: SuggestionContext,
  evidence: SuggestionEvidence,
  userId: string,
): Promise<ActivitySuggestion | null> {
  const [level, unreviewed, history] = await Promise.all([
    resolveLevel(userId, ctx.userLevel),
    loadUnreviewed(ctx, userId),
    loadHistory(userId, ctx.createdAt),
  ]);
  if (ctx.doc.source !== "generated") {
    return buildSourceRun(ctx, evidence, unreviewed, level).suggestion;
  }
  const current = ctx.doc.metadata as GeneratedDocMetadata;
  if (!isReinforceAllowed(history, current)) return null;
  const context = buildTopicSuggestionContext({
    current,
    history,
    newestFirst: [evidence],
    unreviewed,
    nextItemCount: MAX_ACTIVITY_QUESTIONS,
  });
  if (typeof context === "string") return null;
  const result = buildReinforceSuggestion({ context, evidence, level, generatedAt: new Date() });
  return typeof result === "string" ? null : result;
}

async function buildAdvance(
  ctx: SuggestionContext,
  userId: string,
): Promise<ActivitySuggestion | null> {
  const run = await requestActivitySuggestion(ctx.id, userId);
  const suggestion = run?.suggestion ?? null;
  if (!suggestion) return null;
  return (await revalidateStored(ctx, suggestion, userId)) ? suggestion : null;
}

// No toque (card ou modal): o modelo so roda aqui. null cai no fluxo normal.
export async function resolveSuggestionForUse(
  activityId: string,
  userId: string,
  purpose: SuggestionPurpose,
): Promise<ActivitySuggestion | null> {
  const ctx = await findActivitySuggestionContext(activityId, userId);
  if (!ctx) return null;
  if (purpose === "advance") return buildAdvance(ctx, userId);
  const evidence = toSuggestionEvidence(ctx.id, readLearningData(ctx.learningData));
  if (!evidence) return null;
  return buildReinforce(ctx, evidence, userId);
}

export type FeedbackOffer = {
  purpose: SuggestionPurpose;
  reasonKey: SuggestionReasonKey | null;
};

type OfferState = {
  ctx: SuggestionContext;
  data: StoredLearningData;
  evidence: SuggestionEvidence;
  unreviewed: UnreviewedItem[];
  history: SuggestionHistoryEntry[];
};

function readGenericReason(state: OfferState): {
  reasonKey: SuggestionReasonKey | null;
  hasCandidates: boolean;
} {
  const { ctx, evidence, unreviewed, history } = state;
  if (ctx.doc.source !== "generated") {
    const items = parseContentData(ctx.doc.contentData) ?? [];
    const cap = resolveReseedCap(countActiveContentItems(items));
    const hasCandidates = cap > 0 && buildReseedCandidates([evidence], unreviewed).length > 0;
    return { hasCandidates, reasonKey: resolveGenericReason({ kind: "source", hasCandidates, mustChangeTopic: false }) };
  }
  const context = buildTopicSuggestionContext({
    current: ctx.doc.metadata as GeneratedDocMetadata,
    history,
    newestFirst: [evidence],
    unreviewed,
    nextItemCount: MAX_ACTIVITY_QUESTIONS,
  });
  if (typeof context === "string") return { reasonKey: null, hasCandidates: false };
  const hasCandidates = context.reseedCap > 0 && context.candidates.length > 0;
  const mustChangeTopic = context.isTopicChangeRequired;
  return { hasCandidates, reasonKey: resolveGenericReason({ kind: "topic", hasCandidates, mustChangeTopic }) };
}

function resolveAdvanceReason(state: OfferState): SuggestionReasonKey | null {
  const stored = isSuggestionCurrent(state.data) ? readUsableSuggestion(state.data) : null;
  if (stored) return resolveSuggestionReason(stored, state.data.diagnosis ?? null);
  return readGenericReason(state).reasonKey;
}

function isReinforceOffered(state: OfferState): boolean {
  if (!readGenericReason(state).hasCandidates) return false;
  if (state.ctx.doc.source !== "generated") return true;
  return isReinforceAllowed(state.history, state.ctx.doc.metadata as GeneratedDocMetadata);
}

async function loadOfferState(activityId: string, userId: string): Promise<OfferState | null> {
  const ctx = await findActivitySuggestionContext(activityId, userId);
  if (!ctx) return null;
  const data = readLearningData(ctx.learningData);
  const evidence = toSuggestionEvidence(ctx.id, data);
  if (!evidence || !hasSuggestionEvidence(evidence)) return null;
  const [unreviewed, history] = await Promise.all([
    loadUnreviewed(ctx, userId),
    loadHistory(userId, ctx.createdAt),
  ]);
  return { ctx, data, evidence, unreviewed, history };
}

// Card do feedback na segunda rodada completa, sem modelo: abaixo do corte
// reforca, a partir dele (ou com o teto de reforco atingido) avanca. null: sem
// base para sugerir, fica o card de sempre.
export async function resolveFeedbackOffer(
  activityId: string,
  userId: string,
  mean: number,
): Promise<FeedbackOffer | null> {
  try {
    const state = await loadOfferState(activityId, userId);
    if (!state) return null;
    if (mean < ACTIVITY_ELIGIBLE_SCORE && isReinforceOffered(state)) {
      return { purpose: "reinforce", reasonKey: "reinforce_same_topic" };
    }
    return { purpose: "advance", reasonKey: resolveAdvanceReason(state) };
  } catch (err) {
    console.error("[resolveFeedbackOffer] failed", { activityId, err });
    return null;
  }
}
