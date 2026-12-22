import { startOfUserDay } from "../lib/datetime-utils";
import { Activity } from "../lib/prisma";
import {
  ActivitySummaryData,
  findActivityById,
  findActivityForSummary,
  findArchivedActivityBefore,
  findCurrentActivityByUser,
  findLatestArchivedActivity,
  findOpenActivitiesByUser,
  updateActivity,
  updateActivityScore,
} from "../repo/activities.repo";
import {
  findQuestionScoresByActivity,
  updateQuestionMetadata,
} from "../repo/questions.repo";
import {
  countActivityAudios,
  findLastMessageByIntent,
  findUserMessageDatesByActivity,
} from "../repo/messages.repo";
import { publishResumeSummary } from "../lib/qstash";
import { findUserById } from "../repo/users.repo";
import {
  computeElapsedDays,
  countActiveDays,
  toPentagonSeries,
} from "../core/activity-chart-stats";
import { PentagonSeries } from "../core/pentagon-chart";
import { buildGaugeChartImage, buildPentagonChartImage } from "./chart-service";
import {
  formatActivitySuggestion,
  type ActivitySuggestionCard,
  formatPreviousActivitySummary,
  formatResumeInvitation,
  formatResumeSuccess,
  formatRoundCompletedFallback,
  formatRoundCompletedSummary,
} from "../core/formatters";
import { findMediaByParent, getMediaById } from "../repo/media.repo";
import { Media } from "../lib/prisma";
import {
  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC,
  DEFAULT_MESSAGE_INTERVAL_SEC,
  MEDIA_PARENT_TYPE,
} from "../lib/constants";
import {
  ACTIVITY_ELIGIBLE_SCORE,
  computeActivityScore,
  computeQuestionScore,
  ScoreMetadata,
} from "../lib/activity-score";
import { MessageChannel } from "../types/message-channel";
import { sendAndSaveMessage, waitBeforeSend } from "./message-sender-service";
import { tryCloseActivityAggregates } from "./activity-summary-service";
import { resolveFeedbackOffer } from "./activity-suggestion-service";

export async function archiveOrCancelActivity(
  activity: Activity,
  userId: string,
): Promise<void> {
  if (activity.status !== "active" && activity.status !== "paused") return;
  const status = activity.interactionCount > 0 ? "archived" : "cancelled";
  await updateActivity(activity.id, userId, {
    status,
    statusUpdatedAt: new Date(),
    intensiveUntil: null,
  });
  // Regrava o agregado do fim da rodada com as revisoes feitas depois.
  if (status === "archived") {
    await tryCloseActivityAggregates(activity.id, userId);
  }
}

// Arquiva todas as abertas, nao so a mais recente: duas criacoes ao mesmo tempo
// nao deixam uma atividade ativa orfa.
export async function archiveOpenActivities(
  userId: string,
  exceptActivityId?: string,
): Promise<void> {
  const open = await findOpenActivitiesByUser(userId);
  for (const activity of open) {
    if (activity.id === exceptActivityId) continue;
    await archiveOrCancelActivity(activity, userId);
  }
}

export async function findClosingSummaryMedia(
  activity: Pick<Activity, "id" | "chartCompletedMediaId">,
): Promise<Media | null> {
  if (activity.chartCompletedMediaId) {
    const media = await getMediaById(activity.chartCompletedMediaId);
    return media && !media.deletedAt ? media : null;
  }

  // legado: chart gravado antes de chartCompletedMediaId existir (sem backfill)
  const media = await findMediaByParent(
    MEDIA_PARENT_TYPE.ACTIVITY,
    activity.id,
  );
  return (
    media
      .filter((m) => m.mediaPath.startsWith("charts/activity-completed/"))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
  );
}

export async function resumeActivityFromWeb(
  userId: string,
  target: Activity,
  channel: MessageChannel,
  today: Date,
): Promise<void> {
  const leaving = await findCurrentActivityByUser(userId);
  await switchToActivity(userId, target);
  await sendAndSaveMessage({
    channel,
    userId,
    activityId: target.id,
    message: formatResumeSuccess(target.title),
    today,
  });

  try {
    await publishResumeSummary({
      userId,
      leavingActivityId:
        leaving && leaving.id !== target.id ? leaving.id : null,
      targetActivityId: target.id,
    });
  } catch (err) {
    // Enqueue e best-effort: o status ja trocou e a confirmacao ja foi
    // enviada; o client ja redirecionou. Falha aqui so perde o resumo/convite,
    // nao quebra a retomada.
    console.error("[resumeActivityFromWeb] falha ao enfileirar resumo:", err);
  }
}

export async function switchToActivity(
  userId: string,
  target: Activity,
): Promise<void> {
  await archiveOpenActivities(userId, target.id);
  await updateActivity(target.id, userId, {
    status: "active",
    statusUpdatedAt: new Date(),
    pausedAt: null,
    intensiveUntil: null,
    waitingUser: false,
  });
}

type SendResumeSummaryParams = {
  userId: string;
  leavingActivityId: string | null;
  targetActivityId: string;
  channel: MessageChannel;
};

export async function sendResumeSummary(
  params: SendResumeSummaryParams,
): Promise<void> {
  const { userId, leavingActivityId, targetActivityId, channel } = params;

  const [target, user] = await Promise.all([
    findActivityById(targetActivityId, userId),
    findUserById(userId),
  ]);
  if (!target || !user) return;
  // Marco desta retomada: switchToActivity acabou de setar statusUpdatedAt. So
  // conta como "ja enviado" mensagem criada a partir daqui, assim uma retomada
  // futura da mesma atividade nao e bloqueada por um convite antigo.
  const resumedAt = target.statusUpdatedAt;

  const invite = await findLastMessageByIntent(
    targetActivityId,
    "resume_invitation",
  );
  if (invite && invite.createdAt >= resumedAt) return;

  const today = startOfUserDay(new Date(), user.timezone);

  const priorSummary = await findLastMessageByIntent(
    targetActivityId,
    "previous_activity_summary",
  );
  const summaryAlreadySent =
    priorSummary != null && priorSummary.createdAt >= resumedAt;

  let summarySent = false;
  if (
    leavingActivityId &&
    leavingActivityId !== targetActivityId &&
    !summaryAlreadySent
  ) {
    const leaving = await findActivityById(leavingActivityId, userId);
    if (leaving && leaving.interactionCount > 0) {
      await channel.notifyTyping(userId);
      const summary = await buildPreviousActivitySummary(userId, {
        activityId: leavingActivityId,
        forceRegenerate: true,
      });
      if (summary) {
        await sendAndSaveMessage({
          channel,
          userId,
          message: summary,
          intent: "previous_activity_summary",
          activityId: targetActivityId,
          today,
        });
        summarySent = true;
      }
    }
  }

  if (summarySent) {
    await waitBeforeSend(channel, userId, DEFAULT_MESSAGE_INTERVAL_SEC * 1000);
  }

  await sendAndSaveMessage({
    channel,
    userId,
    message: formatResumeInvitation(),
    intent: "resume_invitation",
    activityId: targetActivityId,
    today,
  });
}

export type SummaryMessage = { text: string; imageMediaId?: string };

// Mesmo número da linha de leitura da Seção 1 ("menos de 5 respondidas"): com
// menos que isso o chart não tem valor de leitura, manda só texto.
const MIN_CHART_VOLUME = 5;

async function resolveActivityScore(
  activityId: string,
  persist: boolean,
): Promise<number> {
  const scores = await findQuestionScoresByActivity(activityId);
  const score = computeActivityScore(scores.map((q) => q.score));
  if (persist) await updateActivityScore(activityId, score);
  return score;
}

function buildActivityPentagonSeries(
  data: ActivitySummaryData,
  score: number,
  audios: { sent: number; played: number },
  dates: Date[],
): PentagonSeries {
  const right = data.questions.filter((q) => q.status === "right").length;
  const responses = data.questions.length;
  const reviews = data.questions.filter((q) => q.attemptCount > 1).length;

  return toPentagonSeries({
    responses,
    right,
    reviews,
    audiosSent: audios.sent,
    audiosPlayed: audios.played,
    activeDays: countActiveDays(dates, data.user.timezone),
    elapsedDays: computeElapsedDays({
      createdAt: data.createdAt,
      lastInteractionAt: data.lastInteractionAt,
      messageDates: dates,
      timeZone: data.user.timezone,
    }),
    questionLimit: data.questionLimit,
    score,
  });
}

async function buildActivitySwapChartImage(
  userId: string,
  current: ActivitySummaryData,
  currentScore: number,
): Promise<string | null> {
  // Nunca propaga: falha na coleta de dados ou na geração degrada pra texto
  // puro, igual ao áudio de feedback (Seção 6.1).
  try {
    // Dado insuficiente: com poucas respostas o gráfico não tem leitura.
    if (current.questions.length < MIN_CHART_VOLUME) return null;

    const [audios, dates] = await Promise.all([
      countActivityAudios(current.id),
      findUserMessageDatesByActivity(current.id),
    ]);
    // Sem áudio no ciclo, a métrica de escuta não existe pro usuário: só texto.
    if (audios.sent === 0) return null;

    const series = buildActivityPentagonSeries(
      current,
      currentScore,
      audios,
      dates,
    );

    const previous = await findArchivedActivityBefore(
      userId,
      current.statusUpdatedAt,
      current.id,
    );
    let previousSeries: PentagonSeries | undefined;
    if (previous && previous.questions.length > 0) {
      const [prevAudios, prevDates, prevScore] = await Promise.all([
        countActivityAudios(previous.id),
        findUserMessageDatesByActivity(previous.id),
        resolveActivityScore(previous.id, false),
      ]);
      previousSeries = buildActivityPentagonSeries(
        previous,
        prevScore,
        prevAudios,
        prevDates,
      );
    }

    return await buildPentagonChartImage(
      current.id,
      userId,
      series,
      previousSeries,
    );
  } catch (err) {
    console.error("[activity-service] pentagon chart failed:", err);
    return null;
  }
}

async function buildRoundCompletedChartImage(
  activityId: string,
  userId: string,
  score: number,
): Promise<string | null> {
  try {
    return await buildGaugeChartImage(activityId, userId, score);
  } catch (err) {
    console.error("[activity-service] gauge chart failed:", err);
    return null;
  }
}

export async function buildPreviousActivitySummary(
  userId: string,
  opts: {
    activityId?: string;
    ignoreSummaryGuard?: boolean;
    forceRegenerate?: boolean;
  } = {},
): Promise<SummaryMessage | null> {
  try {
    const data = opts.activityId
      ? await findActivityForSummary(opts.activityId, userId)
      : await findLatestArchivedActivity(userId);
    if (!data) return null;
    // Guarda once-only na própria linha carregada, robusta ao fluxo de
    // `retomar` (que arquiva sem gravar summary). `forceRegenerate` a ignora
    // quando a atividade volta pro histórico depois de nova interação.
    if (
      !opts.ignoreSummaryGuard &&
      !opts.forceRegenerate &&
      data.summary?.trim()
    ) {
      return null;
    }
    if (data.questions.length === 0) return null;

    const right = data.questions.filter((q) => q.status === "right").length;
    const partial = data.questions.filter((q) => q.status === "partial").length;
    const wrong = data.questions.filter((q) => q.status === "wrong").length;
    const responses = right + partial + wrong;
    const reviews = data.questions.filter((q) => q.attemptCount > 1).length;
    if (responses === 0) return null;

    const ref = data.lastInteractionAt ?? data.createdAt;
    const diffHours = Math.floor(
      (ref.getTime() - data.createdAt.getTime()) / (1000 * 60 * 60),
    );
    const days = Math.floor(diffHours / 24);
    const period =
      diffHours >= 24
        ? `${days} dia${days > 1 ? "s" : ""}`
        : diffHours >= 1
          ? `${diffHours} hora${diffHours > 1 ? "s" : ""}`
          : `alguns minutos`;

    const score = await resolveActivityScore(data.id, !opts.ignoreSummaryGuard);

    const text = formatPreviousActivitySummary({
      activityTitle: data.title,
      questionCount: data.questionLimit,
      right,
      partial,
      wrong,
      responses,
      reviews,
      period,
      score,
    }).text;

    if (!opts.ignoreSummaryGuard) {
      await updateActivity(data.id, userId, { summary: text });
    }

    const imageMediaId = await buildActivitySwapChartImage(userId, data, score);
    return imageMediaId ? { text, imageMediaId } : { text };
  } catch (err) {
    console.error("[activity-service] previous activity summary failed:", err);
    return null;
  }
}

export async function buildRoundCompletedSummary(
  activityId: string,
  userId: string,
): Promise<SummaryMessage> {
  try {
    const data = await findActivityForSummary(activityId);
    if (!data) return { text: formatRoundCompletedFallback().text };
    if (data.questions.length === 0) {
      return { text: formatRoundCompletedFallback().text };
    }

    const right = data.questions.filter((q) => q.status === "right").length;
    const responses = data.questions.length;
    if (responses === 0) return { text: formatRoundCompletedFallback().text };

    const score = await resolveActivityScore(activityId, true);

    const text = formatRoundCompletedSummary({
      questionCount: data.questionLimit,
      right,
      responses,
      score,
    }).text;

    const imageMediaId =
      data.questionCount >= MIN_CHART_VOLUME
        ? await buildRoundCompletedChartImage(activityId, userId, score)
        : null;
    return imageMediaId ? { text, imageMediaId } : { text };
  } catch {
    return { text: formatRoundCompletedFallback().text };
  }
}

type SuggestionGate = { isReviewComplete: boolean; mean: number };

// Segunda rodada completa: toda pergunta existente revista (nao questionLimit:
// material curto pode esgotar antes do limite).
async function readSuggestionGate(activityId: string): Promise<SuggestionGate | null> {
  const questions = await findQuestionScoresByActivity(activityId);
  if (questions.length === 0) {
    console.log(
      `[isActivitySuggestionEligible] activityId=${activityId} questions=0 eligible=false reason=no_questions`,
    );
    return null;
  }
  const mean = computeActivityScore(questions.map((q) => q.score));
  const reviewed = questions.filter((q) => q.reviewedAt !== null).length;
  const isReviewComplete = reviewed === questions.length;
  await updateActivityScore(activityId, mean);
  console.log(
    `[isActivitySuggestionEligible] activityId=${activityId} ` +
      `questions=${questions.length} reviewed=${reviewed} mean_score=${mean.toFixed(2)}/${ACTIVITY_ELIGIBLE_SCORE} ` +
      `review_complete=${isReviewComplete}`,
  );
  return { isReviewComplete, mean };
}

export async function isActivitySuggestionEligible(
  activityId: string,
): Promise<boolean> {
  const gate = await readSuggestionGate(activityId);
  return !!gate && gate.isReviewComplete && gate.mean >= ACTIVITY_ELIGIBLE_SCORE;
}

// A partir do corte o card avanca; abaixo dele reforca, e sem base para
// reforcar nao sai card. O 7 decide se o produto sugere avancar.
async function resolveSuggestionCard(
  activityId: string,
  userId: string,
  mean: number,
): Promise<ActivitySuggestionCard | null> {
  const offer = await resolveFeedbackOffer(activityId, userId, mean);
  const isMastered = mean >= ACTIVITY_ELIGIBLE_SCORE;
  if (!offer) return isMastered ? { variant: "plain" } : null;
  if (offer.purpose === "reinforce") return { variant: "reinforce", activityId };
  return { variant: "advance", activityId, isMastered, reasonKey: offer.reasonKey };
}

// O ponto de escuta e do audio atual da pergunta: o dela ou, sem ele, o do
// feedback. Audio de versao antiga nao pontua. Com a pergunta reaberta so o
// contador muda, e a nota sai na proxima resposta.
export async function recordQuestionAudioPlayed(
  questionId: string,
  mediaId: string,
): Promise<void> {
  await updateQuestionMetadata(questionId, (question) => {
    const audioMediaId =
      question.questionAudioMediaId ?? question.feedbackAudioMediaId;
    if (audioMediaId !== mediaId) return null;
    const current = (question.metadata as ScoreMetadata | null) ?? {};
    const metadata: ScoreMetadata = {
      ...current,
      audioPlayedCount: (current.audioPlayedCount ?? 0) + 1,
    };
    if (!question.status || question.status === "pending") return { metadata };
    return {
      metadata,
      score: computeQuestionScore({
        status: question.status,
        answerType: question.answerType,
        metadata,
        hasAudio: true,
      }),
    };
  });
}

type MaybeSendActivitySuggestionParams = {
  activity: Activity;
  userId: string;
  isLastAnswerCorrect: boolean;
  isIntensiveMode: boolean;
  channel: MessageChannel;
  today: Date;
  replyToMessageId?: string;
};

export async function maybeSendActivitySuggestion(
  params: MaybeSendActivitySuggestionParams,
): Promise<void> {
  const {
    activity,
    userId,
    isLastAnswerCorrect,
    isIntensiveMode,
    channel,
    today,
    replyToMessageId,
  } = params;
  if (!isLastAnswerCorrect) return;
  if (!activity.roundCompleted) return;
  if (activity.activitySuggestedAt !== null) return;

  const gate = await readSuggestionGate(activity.id);
  if (!gate?.isReviewComplete) return;
  const card = await resolveSuggestionCard(activity.id, userId, gate.mean);
  if (!card) return;

  await waitBeforeSend(
    channel,
    userId,
    AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
    { replyToMessageId },
  );
  const message = formatActivitySuggestion({ isIntensiveMode, card });
  await sendAndSaveMessage({
    channel,
    userId,
    activityId: activity.id,
    message,
    intent: "activity_suggestion",
    today,
  });

  await updateActivity(activity.id, userId, {
    activitySuggestedAt: new Date(),
  });
}
