import {
  buildSourceSuggestion,
  buildTopicSuggestionContext,
  buildTopicSuggestionInput,
  completeTopicSuggestion,
  hasSuggestionEvidence,
  isSuggestionCurrent,
  readSummaryData,
  resolveTopicSuggestion,
  SUGGESTION_PREVIOUS_SUMMARIES,
  toSuggestionEvidence,
  type ActivitySuggestion,
  type SuggestionEvidence,
  type SuggestionHistoryEntry,
  type SuggestionRejection,
  type TopicSuggestionContext,
  type TopicSuggestionInput,
} from "../core/activity-suggestion";
import { countActiveContentItems, parseContentData } from "../core/content-data";
import { getDomainLabel, MAX_ACTIVITY_QUESTIONS } from "../lib/constants";
import type { Level } from "../lib/prisma";
import {
  findActivitySuggestionContext,
  findActivityTopicHistory,
  findPreviousActivitySummaryData,
  saveActivitySuggestion,
} from "../repo/activities.repo";
import { findUserById } from "../repo/users.repo";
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

function buildSourceRun(
  ctx: SuggestionContext,
  evidence: SuggestionEvidence,
  level: Level,
): ActivitySuggestionRun {
  const items = parseContentData(ctx.doc.contentData) ?? [];
  const result = buildSourceSuggestion({
    evidence,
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
  const rows = await findPreviousActivitySummaryData(
    userId,
    before,
    PREVIOUS_SUMMARY_LOOKUP,
  );
  return rows
    .map(({ id, summaryData }) => toSuggestionEvidence(id, readSummaryData(summaryData)))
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
  const evidence = toSuggestionEvidence(ctx.id, readSummaryData(ctx.summaryData));
  if (!evidence || !hasSuggestionEvidence(evidence)) {
    return rejected("below_evidence_floor");
  }
  const level = await resolveLevel(userId, ctx.userLevel);
  if (ctx.doc.source !== "generated") return buildSourceRun(ctx, evidence, level);
  return buildTopicRun(ctx, evidence, level, userId);
}

// Gravada e atual: devolve sem chamar nada. Sem sugestao nada e gravado, e o
// proximo pedido tenta de novo.
export async function requestActivitySuggestion(
  activityId: string,
  userId: string,
): Promise<ActivitySuggestionRun | null> {
  const ctx = await findActivitySuggestionContext(activityId, userId);
  if (!ctx) return null;
  const data = readSummaryData(ctx.summaryData);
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
