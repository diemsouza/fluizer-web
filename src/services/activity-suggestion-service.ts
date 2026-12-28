import { after } from "next/server";
import { MIN_VALID_QUESTIONS_FOR_GUIDED_PATH } from "../core/activity-aggregates";
import {
  ACTIVITY_SUGGESTION_VERSION,
  buildSuggestionContext,
  buildSuggestionInput,
  completeSuggestion,
  hasSuggestionErrors,
  hasSuggestionEvidence,
  isSuggestionCurrent,
  readLearningData,
  resolveSuggestionDraft,
  revalidateSuggestion,
  SUGGESTION_PREVIOUS_SUMMARIES,
  toSuggestionEvidence,
  type ActivitySuggestion,
  type StoredLearningData,
  type SuggestionContext,
  type SuggestionEvidence,
  type SuggestionHistoryEntry,
  type SuggestionInput,
  type SuggestionRejection,
  type SuggestionSource,
} from "../core/activity-suggestion";
import { isContentItemActive, parseContentData } from "../core/content-data";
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
import { findUserById } from "../repo/users.repo";
import type { GeneratedDocMetadata } from "../types/domain";
import {
  generateActivitySuggestion,
  generateTopicValidation,
} from "../vendors/llm.vendor";
import {
  buildActivityAggregates,
  closeActivityAggregates,
  closeActivitySummary,
} from "./activity-summary-service";

// Para o dry run da rota de dev: com o que entrou e saiu do modelo.
export type ActivitySuggestionRun = {
  suggestion: ActivitySuggestion | null;
  rejection: SuggestionRejection | null;
  isStored: boolean;
  input: SuggestionInput | null;
  rawOutput: string | null;
  error: string | null;
};

type ActivityContext = NonNullable<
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

// O card e o Continuar esperam a geracao: passou disso, sai sem titulo.
const CARD_SUGGESTION_TIMEOUT_MS = 15_000;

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

function readSource({ doc }: ActivityContext): SuggestionSource {
  const items = parseContentData(doc.contentData) ?? [];
  return {
    metadata:
      doc.source === "generated" ? (doc.metadata as GeneratedDocMetadata | null) : null,
    title: doc.title,
    terms: items.filter(isContentItemActive).map(({ term }) => term),
  };
}

async function moderateTopic(
  draft: { domainKey: string; topic: string },
  level: Level,
  userId: string,
): Promise<string[] | null> {
  const validated = await generateTopicValidation({
    level,
    domain: getDomainLabel(draft.domainKey),
    topic: draft.topic,
    userId,
  });
  return validated.status === "valid" ? validated.subtopics : null;
}

async function generateRun(params: {
  input: SuggestionInput;
  context: SuggestionContext;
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
  const draft = resolveSuggestionDraft(result, context);
  if (typeof draft === "string") return rejected(draft, trace);
  const suggestion = completeSuggestion({
    draft,
    subtopics: await moderateTopic(draft, level, userId),
    evidence,
    level,
    model,
    generatedAt: new Date(),
  });
  if (typeof suggestion === "string") return rejected(suggestion, trace);
  return { ...EMPTY_RUN, ...trace, suggestion };
}

async function runSuggestion(
  ctx: ActivityContext,
  userId: string,
): Promise<ActivitySuggestionRun> {
  const evidence = toSuggestionEvidence(ctx.id, readLearningData(ctx.learningData));
  if (!evidence || !hasSuggestionEvidence(evidence)) {
    return rejected("below_evidence_floor");
  }
  const [level, previous, history] = await Promise.all([
    resolveLevel(userId, ctx.userLevel),
    loadPreviousEvidence(userId, ctx.createdAt),
    loadHistory(userId, ctx.createdAt),
  ]);
  const newestFirst = [evidence, ...previous];
  const context = buildSuggestionContext({
    source: readSource(ctx),
    history,
    newestFirst,
    nextItemCount: MAX_ACTIVITY_QUESTIONS,
  });
  const input = buildSuggestionInput(context, newestFirst);
  return generateRun({ input, context, evidence, level, userId, docId: ctx.docId });
}

function logRejection(activityId: string, { rejection }: ActivitySuggestionRun): void {
  if (rejection) console.warn("[activity-suggestion] empty", { activityId, rejection });
}

// Base parcial (agregado da metade da rodada, sem diagnostico): roda a chamada 1
// sob demanda, sem nada agendado. Abaixo do piso nem chama.
async function ensureDiagnosis(
  ctx: ActivityContext,
  userId: string,
): Promise<ActivityContext | null> {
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
  const isCardSent = ctx.activitySuggestedAt !== null;
  if (data.suggestion && isSuggestionCurrent(data, isCardSent)) {
    return { ...EMPTY_RUN, suggestion: data.suggestion, isStored: true };
  }
  const run = await runSuggestion(ctx, userId);
  if (run.suggestion) {
    await saveActivitySuggestion(activityId, userId, run.suggestion);
  }
  logRejection(activityId, run);
  return run;
}

// Para calibrar: gera sempre, ignora a gravada e nao grava. Refaz o agregado
// antes, como o card.
export async function previewActivitySuggestion(
  activityId: string,
  userId: string,
): Promise<ActivitySuggestionRun | null> {
  const ctx = await findActivitySuggestionContext(activityId, userId);
  if (!ctx) return null;
  const aggregates = await buildActivityAggregates(activityId, userId);
  const learningData = {
    ...readLearningData(ctx.learningData),
    ...(aggregates ? { aggregates } : {}),
  };
  return runSuggestion({ ...ctx, learningData }, userId);
}

// Reprovada no uso: marca como usada e some, sem erro para a pessoa.
async function revalidateStored(
  activityId: string,
  suggestion: ActivitySuggestion,
  userId: string,
): Promise<boolean> {
  const history = await loadHistory(userId, new Date());
  const rejection = revalidateSuggestion(suggestion, history);
  if (!rejection) return true;
  console.warn("[activity-suggestion] stale", { activityId, rejection });
  await markActivitySuggestionUsed(activityId, userId);
  return false;
}

function readUsableSuggestion(data: StoredLearningData): ActivitySuggestion | null {
  const { suggestion } = data;
  return suggestion?.version === ACTIVITY_SUGGESTION_VERSION ? suggestion : null;
}

// O que card e modal mostram, sempre da mesma sugestao gravada.
export type SuggestionPreview = { title: string | null; hasErrors: boolean };

function toPreview(suggestion: ActivitySuggestion | null): SuggestionPreview {
  return {
    title: suggestion?.topic ?? null,
    hasErrors: !!suggestion && hasSuggestionErrors(suggestion),
  };
}

export type ActivityRecommendation = SuggestionPreview & { activityId: string };

async function tryRequestSuggestion(activityId: string, userId: string): Promise<void> {
  try {
    await requestActivitySuggestion(activityId, userId);
  } catch (err) {
    console.error("[tryRequestSuggestion] failed", { activityId, err });
  }
}

async function findRecommendation(userId: string): Promise<ActivityRecommendation | null> {
  const latestId = await findLatestActivityId(userId);
  if (latestId) await tryRequestSuggestion(latestId, userId);
  const activityId = await findLatestUnusedSuggestionActivityId(userId);
  if (!activityId) return null;
  const ctx = await findActivitySuggestionContext(activityId, userId);
  if (!ctx) return null;
  const suggestion = readUsableSuggestion(readLearningData(ctx.learningData));
  if (!suggestion || !(await revalidateStored(activityId, suggestion, userId))) return null;
  return { activityId, ...toPreview(suggestion) };
}

// Opcao "Feito pra voce" da modal: gera para a atividade mais recente e devolve a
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

// No toque (card ou modal): usa a gravada, que e a do titulo mostrado, e so gera
// se ela faltar. null cai no fluxo normal.
export async function resolveSuggestionForUse(
  activityId: string,
  userId: string,
): Promise<ActivitySuggestion | null> {
  const ctx = await findActivitySuggestionContext(activityId, userId);
  if (!ctx) return null;
  const stored = readUsableSuggestion(readLearningData(ctx.learningData));
  const suggestion =
    stored ?? (await requestActivitySuggestion(activityId, userId))?.suggestion ?? null;
  if (!suggestion) return null;
  return (await revalidateStored(activityId, suggestion, userId)) ? suggestion : null;
}

async function waitForCard<T>(promise: Promise<T>): Promise<T | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), CARD_SUGGESTION_TIMEOUT_MS);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Demorou para o card: grava depois, para o botao e a modal. Se alguem ja gerou
// outra nesse meio tempo, fica a que a pessoa pode ter visto.
async function saveLateSuggestion(
  activityId: string,
  userId: string,
  pending: Promise<ActivitySuggestionRun>,
): Promise<void> {
  try {
    const run = await pending;
    logRejection(activityId, run);
    const ctx = await findActivitySuggestionContext(activityId, userId);
    if (!run.suggestion || !ctx) return;
    if (readUsableSuggestion(readLearningData(ctx.learningData))) return;
    await saveActivitySuggestion(activityId, userId, run.suggestion);
  } catch (err) {
    console.error("[saveLateSuggestion] failed", { activityId, err });
  }
}

async function generateForCard(
  ctx: ActivityContext,
  userId: string,
): Promise<ActivitySuggestion | null> {
  const stored = readUsableSuggestion(readLearningData(ctx.learningData));
  const pending = runSuggestion(ctx, userId).catch((err: unknown) => {
    console.error("[generateForCard] failed", { activityId: ctx.id, err });
    return rejected("generation_failed");
  });
  const run = await waitForCard(pending);
  if (run === "timeout") {
    if (!stored) after(() => saveLateSuggestion(ctx.id, userId, pending));
    return stored;
  }
  logRejection(ctx.id, run);
  if (!run.suggestion) return stored;
  await saveActivitySuggestion(ctx.id, userId, run.suggestion);
  return run.suggestion;
}

// Card do feedback na segunda rodada completa. Refaz o agregado antes, para a
// sugestao ler os erros da revisao, e gera a definitiva. null: sem base para
// sugerir. title null: a geracao falhou ou demorou.
export async function resolveCardSuggestion(
  activityId: string,
  userId: string,
): Promise<SuggestionPreview | null> {
  try {
    await closeActivityAggregates(activityId, userId);
    const ctx = await findActivitySuggestionContext(activityId, userId);
    if (!ctx) return null;
    const evidence = toSuggestionEvidence(ctx.id, readLearningData(ctx.learningData));
    if (!hasSuggestionEvidence(evidence)) return null;
    return toPreview(await generateForCard(ctx, userId));
  } catch (err) {
    console.error("[resolveCardSuggestion] failed", { activityId, err });
    return null;
  }
}
