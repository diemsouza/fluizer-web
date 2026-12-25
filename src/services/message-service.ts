import {
  Activity,
  EvalTipClass,
  Message,
  Prisma,
  Question,
  QuestionFormat,
  User,
} from "../lib/prisma";
import {
  buildAnsweredInteractive,
  parseMessage,
  resolveSelectedButtonId,
} from "../core/parser";
import { canPractice } from "../core/access";
import {
  canPracticeToday,
} from "../core/limits";
import {
  formatCommandList,
  formatUnknownCommand,
  formatActivitiesList,
  selectArchivedActivities,
  formatPauseSuccess,
  formatActivityIsPaused,
  formatNoPausableDocs,
  formatResumeSuccess,
  formatNoPausedDocs,
  formatPlanExpired,
  formatNoActivity,
  formatIntensiveModeActivated,
  formatFeedback,
  formatEvalTip,
  formatAnswerLanguageMismatch,
  formatIntensiveModeStopped,
  formatGuideAfterFirstFeedback,
  formatCanceled,
  formatInvalidResumeIndex,
  formatNoActiveActivity,
  formatNoPendingAction,
  formatFeedbackFailed,
  formatAudioQuestionNeedsText,
  formatWordOrderNeedsText,
  formatVoiceNoteInaudible,
  formatPracticeWaiting,
  formatAwaitingContinue,
  formatDailyPracticeLimitReached,
  formatReviewUpToDate,
  formatOnboardingMsg1,
  formatOnboardingMsg2,
  formatOnboardingMsg3,
  formatCreateActivityPrompt,
  formatActivityCreationInProgress,
  formatDailyActivityLimitReached,
  formatFeedbackToSpeech,
  formatGenericError,
} from "../core/formatters";
import {
  saveMessage,
  findMessageByExternalId,
  findOptionListMessagesByQuestion,
  updateMessageInteractive,
} from "../repo/messages.repo";
import {
  claimUserOnboarding,
  updateUserPlanStatus,
  findUserById,
  updateUserPendingIntent,
  claimUserTurn,
  updateUserLastResponse,
} from "../repo/users.repo";
import { resolveBlockedPaymentLink } from "./stripe-checkout-service";
import {
  findDocById,
  findPendingDocByUser,
  updateDoc,
} from "../repo/docs.repo";
import {
  findLastActiveActivityByUser,
  findCurrentActivityByUser,
  findActivitiesForList,
  updateActivity,
  countAllActivitiesByUser,
} from "../repo/activities.repo";
import {
  maybeSendActivitySuggestion,
  switchToActivity,
} from "./activity-service";
import { resolveFeedbackAudioMediaId } from "./feedback-audio-service";
import { linkAnswerAudio } from "./answer-audio-service";
import { isUnusableTranscription } from "../core/voice-note";
import {
  getTodayUsage,
  incrementUserMessageCount,
  incrementDailyPracticeCount,
} from "../repo/daily-usage.repo";
import {
  publishResumeSummary,
} from "../lib/qstash";
import { generateAnswerEvaluation } from "../vendors/llm.vendor";
import { getFeedbackExamples } from "../core/format-loader";
import {
  hasAlternativeKeyInTip,
  isAnswerInKeys,
  isEvalTipClassAllowed,
} from "../core/eval-tip";
import {
  canBlockAnswerLanguage,
  clearLanguageBlockCount,
  getExpectedAnswerLanguage,
  incrementLanguageBlockCount,
  isUnknownAnswerText,
  shouldBlockAnswerLanguage,
  type AnswerLanguage,
} from "../core/answer-language";
import { calcSm2 } from "../core/sm2";
import {
  buildAnsweredWordOrder,
  evaluateWordOrder,
  resolveWordOrderIds,
} from "../core/word-order";
import { evaluateAudioChoice } from "../core/audio-choice";
import {
  applyImageMismatch,
  applyQuestionMismatch,
  updateScoreMetadata,
  computeQuestionScore,
} from "../lib/activity-score";
import { loadQuestionImageForEval } from "./question-image-service";
import {
  findNextUnansweredQuestion,
  findNextGeneralQuestion,
  findPendingQuestion,
  updateQuestion,
  findSm2EligibleQuestion,
  countSm2EligibleQuestionsByUser,
} from "../repo/questions.repo";
import {
  formatIntensivePendingQuestion,
  formatQuestion,
  formatNumberedOptions,
  formatActivityStart,
} from "../core/formatters";
import {
  AUTO_QUESTION_ENABLED,
  CONTINUE_PRACTICE_BUTTON_ID,
  OPEN_DOUBT_BUTTON_ID,
  INTENSIVE_UNTIL_MIN,
  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC,
  PRACTICE_TURN_MAX_SEC,
  ONBOARDING_MESSAGE_INTERVAL_SEC,
  DEFAULT_MESSAGE_INTERVAL_SEC,
  EVAL_TIP_ALTERNATIVE_FORMATS,
  AUDIO_QUESTION_FORMATS,
  WORD_ORDER_FORMATS,
  RETRY_NEW_ACTIVITY_BUTTON_ID,
} from "../lib/constants";
import {
  createTextActivity,
  prepareActivityRetry,
} from "./new-activity-service";
import {
  createSuggestedActivity,
  prepareSuggestedActivity,
} from "./suggested-activity-service";
import { parseSuggestionButtonId } from "../core/suggestion-button";
import { sanitizeText } from "../lib/utils";
import { DOUBT_USER_INTENT } from "../core/doubt";
import { answerDoubt, openDoubtThread } from "./doubt-service";
import {
  sendAndSaveMessage,
  sendCommand,
  trackChannelSends,
  waitBeforeSend,
} from "./message-sender-service";
import {
  IncomingMessage,
  MessageIntent,
} from "../types/domain";
import {
  completeRoundZero,
  generateQuestionIfPoolNotFull,
  isRoundPoolExhausted,
  reopenForSending,
} from "./activity-cron.service";
import { findPracticeActions } from "./practice-pill-service";
import {
  handleAnswerMilestone,
  resolveAnswerMilestone,
} from "./activity-progress-service";
import { resolveProgressRound } from "../core/activity-progress";
import {
  handleAdminCommand,
  handleAdminPendingSendMessage,
} from "./admin-service";
import { resolveCommand } from "../lib/commands";
import { markWaitlistActive } from "../repo/waitlist.repo";
import { startOfUserDay } from "../lib/datetime-utils";
import { MessageChannel } from "../types/message-channel";
import { FormattedMessage } from "../types/out-message";

// Comandos reais que, quando a activity está com waitingUser, NÃO são coagidos
// para "free_text" (resposta de prática) e seguem para o switch como o comando
// que são. Não tem relação com estado pendente (pendingIntent): esse é sempre
// resolvido primeiro, seja qual for o intent.
const PRACTICE_ANSWER_PASSTHROUGH_INTENTS: MessageIntent[] = [
  "list_commands",
  "list_activities",
  "support",
  "pause_activity",
  "resume_activity",
  "unknown_command",
  "cancel",
  "practice_now",
  "pause_practice",
  "set_level",
  "new_activity",
];

export async function handleIncomingMessage(
  input: IncomingMessage,
  rawChannel: MessageChannel,
): Promise<void> {
  const { channel, hasSent } = trackChannelSends(rawChannel);
  const rawText = (input.text ?? "").trim();
  const user = await findUserById(input.userId);
  if (!user) {
    throw new Error(`[handleIncomingMessage] user ${input.userId} not found`);
  }
  const activeActivity = await findLastActiveActivityByUser(user.id);

  const text = input.text ?? "";
  const today = startOfUserDay(new Date(), user.timezone);
  const messageId = input.externalId ?? "";

  const hasClaimedTurn = await claimUserTurn(
    user.id,
    messageId,
    new Date(Date.now() - PRACTICE_TURN_MAX_SEC * 1000),
  );

  if (!hasClaimedTurn) {
    // Sem notifyTypingStop aqui: o turno que segura a trava ainda esta rodando
    // e manda o fim dele, que ja faz o cliente reconsultar o Continuar.
    if (
      input.buttonId === CONTINUE_PRACTICE_BUTTON_ID ||
      input.buttonId === OPEN_DOUBT_BUTTON_ID
    ) {
      return;
    }
    await saveMessage({
      id: input.messageId,
      userId: user.id,
      activityId: activeActivity?.id,
      role: "user",
      content: rawText,
      intent: "ignored",
      externalId: input.externalId,
      mediaType: input.mediaType,
      mediaId: input.mediaId,
      metadata: { reason: "duplicate_within_window" },
      receivedAt: input.receivedAt,
    });
    return;
  }

  try {
    // Audio sem fala ou com transcricao inutilizavel nao chega a avaliacao: a
    // pergunta continua pendente e nenhuma chamada de LLM e gasta.
    if (
      input.isVoiceNote &&
      canPractice(user) &&
      isUnusableTranscription(rawText)
    ) {
      await saveUserMsg({
        userId: user.id,
        content: rawText,
        intent: "free_text",
        input,
        today,
        activityId: activeActivity?.id,
      });
      await sendAndSaveMessage({
        channel,
        userId: user.id,
        activityId: activeActivity?.id,
        message: formatVoiceNoteInaudible(),
        intent: "voice_note_inaudible",
        today,
      });
      return;
    }

    const [firstWord] = rawText.split(/\s+/);
    if (resolveCommand(firstWord) === "admin") {
      if (user.phone !== process.env.WA_SUPPORT) return;
      const reply = await handleAdminCommand(rawText, user.id, channel);
      await sendAndSaveMessage({
        channel,
        userId: user.id,
        activityId: activeActivity?.id,
        message: { text: reply },
        today,
      });
      return;
    }

    if (
      user.pendingIntent === "waiting_admin_send_message" &&
      user.phone === process.env.WA_SUPPORT
    ) {
      const reply = await handleAdminPendingSendMessage(user, channel, rawText);
      await sendAndSaveMessage({
        channel,
        userId: user.id,
        activityId: activeActivity?.id,
        message: { text: reply },
        today,
      });
      return;
    }

    // ─── Verificação de acesso ────────────────────────────────────────────────
    const isIntensiveMode = Boolean(
      activeActivity?.intensiveUntil &&
      activeActivity.intensiveUntil > new Date(),
    );

    if (
      user.planStatus === "active" &&
      user.planExpiresAt &&
      user.planExpiresAt < new Date()
    ) {
      // O cron diario (processPlanExpiration) vira o status em lote; aqui cobre
      // quem manda mensagem antes da proxima execucao.
      await updateUserPlanStatus(user.id, "expired");
      user.planStatus = "expired";
    }

    const parsed = parseMessage(text, { isIntensiveMode });
    const pendingIntent = user.pendingIntent as MessageIntent | undefined;

    // ─── Verificação de plano expirado ───────────────────────────────────────

    if (!canPractice(user)) {
      if (
        parsed.intent === "list_commands" ||
        parsed.intent === "unknown_command"
      ) {
        await saveUserMsg({
          userId: user.id,
          activityId: activeActivity?.id,
          content: text,
          intent: "list_commands",
          input,
          today,
        });
        const cmdReply =
          parsed.intent === "unknown_command"
            ? formatUnknownCommand(firstWord, user.level ?? null)
            : formatCommandList(user.level ?? null);
        await sendAndSaveMessage({
          channel,
          userId: user.id,
          activityId: activeActivity?.id,
          message: cmdReply,
          today,
        });
        return;
      }

      if (parsed.intent === "list_activities") {
        await saveUserMsg({
          userId: user.id,
          activityId: activeActivity?.id,
          content: text,
          intent: "list_activities",
          input,
          today,
        });
        const activities = await findActivitiesForList(user.id);
        const activitiesReply = formatActivitiesList(activities);
        await sendAndSaveMessage({
          channel,
          userId: user.id,
          activityId: activeActivity?.id,
          message: activitiesReply,
          today,
        });
        return;
      }

      if (parsed.intent === "support") {
        await saveUserMsg({
          userId: user.id,
          activityId: activeActivity?.id,
          content: text,
          intent: "support",
          input,
          today,
        });
        await sendOpenCommand(user.id, "open_support", input.externalId);
        return;
      }

      if (parsed.intent === "cancel" || parsed.intent === "cancel_no") {
        await saveUserMsg({
          userId: user.id,
          activityId: activeActivity?.id,
          content: text,
          intent: "cancel",
          input,
          today,
        });
        const cancelReply = formatCanceled();
        await sendAndSaveMessage({
          channel,
          userId: user.id,
          activityId: activeActivity?.id,
          message: cancelReply,
          today,
        });
        return;
      }

      await saveUserMsg({
        userId: user.id,
        activityId: activeActivity?.id,
        content: text,
        intent: "free_text",
        input,
        today,
      });
      const paymentUrl = await resolveBlockedPaymentLink(user.id);
      const expiredReply = formatPlanExpired(user.planCode, paymentUrl);
      await sendAndSaveMessage({
        channel,
        userId: user.id,
        activityId: activeActivity?.id,
        message: expiredReply,
        today,
      });
      return;
    }

    // ─── Onboarding ──────────────────────────────────────────────────────────

    if (!user.onboardedAt) {
      await saveUserMsg({
        userId: user.id,
        activityId: activeActivity?.id,
        content: text,
        intent: "free_text",
        input,
        today,
      });
      await runOnboardingAndFirstActivityFlow(
        user,
        today,
        channel,
        activeActivity?.id,
      );
      return;
    }

    // ─── Estado pendente ──────────────────────────────────────────────────────

    // Nenhum fluxo do chat deixa estado pendente (suporte e nivel sao modais).
    // Valor que sobrou (ex: support/waiting_set_level de versao anterior ou
    // waiting_admin_send_message orfao apos rotacao de WA_SUPPORT) e limpo e a
    // mensagem segue pro fluxo normal.
    if (pendingIntent) {
      console.warn("[message-service] pendingIntent sem handler", {
        pendingIntent,
        userId: user.id,
      });
      await updateUserPendingIntent(user.id, null);
    }

    // ─── Fluxo normal ────────────────────────────────────────────────────────

    const suggestionButton = parseSuggestionButtonId(input.buttonId);
    if (suggestionButton) {
      await startSuggestedActivity({
        user,
        input,
        text,
        today,
        channel,
        activityId: activeActivity?.id,
        button: suggestionButton,
      });
      return;
    }

    if (input.buttonId === RETRY_NEW_ACTIVITY_BUTTON_ID) {
      await retryActivityCreation({
        user,
        input,
        text,
        today,
        channel,
        activityId: activeActivity?.id,
      });
      return;
    }

    if (input.buttonId === CONTINUE_PRACTICE_BUTTON_ID) {
      if (activeActivity) {
        await handleContinueButton({
          activity: activeActivity,
          userId: user.id,
          today,
          channel,
          replyToMessageId: messageId,
        });
      }
      return;
    }

    if (input.buttonId === OPEN_DOUBT_BUTTON_ID) {
      if (activeActivity) {
        await handleOpenDoubtButton({
          activity: activeActivity,
          userId: user.id,
          today,
          channel,
          replyToMessageId: messageId,
        });
      }
      return;
    }

    // waitingUser === true → ignora match de comando, trata como resposta de prática
    const effectiveIntent: MessageIntent =
      activeActivity?.waitingUser &&
      parsed.intent !== "free_text" &&
      !PRACTICE_ANSWER_PASSTHROUGH_INTENTS.includes(parsed.intent)
        ? "free_text"
        : parsed.intent;

    let messageIntent: MessageIntent = effectiveIntent;
    let reply: FormattedMessage = { text: "" };

    switch (effectiveIntent) {
      case "list_commands": {
        reply = formatCommandList(user.level ?? null);
        break;
      }

      case "unknown_command": {
        reply = formatUnknownCommand(firstWord, user.level ?? null);
        break;
      }

      case "list_activities": {
        const activities = await findActivitiesForList(user.id);
        reply = formatActivitiesList(activities);
        break;
      }

      // Sem balao de resposta: a mensagem de comando abre a modal na web.
      case "set_level": {
        await saveUserMsg({
          userId: user.id,
          activityId: activeActivity?.id,
          content: text,
          intent: "set_level",
          input,
          today,
        });
        await sendOpenCommand(user.id, "open_level", input.externalId);
        return;
      }
      case "new_activity": {
        await saveUserMsg({
          userId: user.id,
          activityId: activeActivity?.id,
          content: text,
          intent: "new_activity",
          input,
          today,
        });
        await sendOpenCommand(user.id, "open_create_activity", input.externalId);
        return;
      }

      case "support": {
        await saveUserMsg({
          userId: user.id,
          activityId: activeActivity?.id,
          content: text,
          intent: "support",
          input,
          today,
        });
        await sendOpenCommand(user.id, "open_support", input.externalId);
        return;
      }

      case "pause_activity": {
        const current = await findCurrentActivityByUser(user.id);
        if (!current || current.status !== "active") {
          reply = formatNoPausableDocs();
          messageIntent = "free_text";
          break;
        }
        await updateActivity(current.id, user.id, {
          status: "paused",
          statusUpdatedAt: new Date(),
          pausedAt: new Date(),
          intensiveUntil: null,
        });
        reply = formatPauseSuccess(current.title);
        messageIntent = "free_text";
        break;
      }

      case "resume_activity": {
        let target: Activity | null;

        if (parsed.docIndex !== undefined) {
          const activities = await findActivitiesForList(user.id);
          target =
            selectArchivedActivities(activities)[parsed.docIndex - 1] ?? null;
          if (!target) {
            reply = formatInvalidResumeIndex();
            messageIntent = "free_text";
            break;
          }
        } else {
          target = await findCurrentActivityByUser(user.id);
          if (!target || target.status !== "paused") {
            reply = formatNoPausedDocs();
            messageIntent = "free_text";
            break;
          }
        }

        const leaving = await findCurrentActivityByUser(user.id);
        await switchToActivity(user.id, target);
        await saveUserMsg({
          userId: user.id,
          content: text,
          intent: "resume_activity",
          input,
          today,
          activityId: target.id,
        });
        await sendAndSaveMessage({
          channel,
          userId: user.id,
          activityId: target.id,
          message: formatResumeSuccess(target.title),
          today,
        });
        try {
          await publishResumeSummary({
            userId: user.id,
            leavingActivityId:
              leaving && leaving.id !== target.id ? leaving.id : null,
            targetActivityId: target.id,
          });
        } catch (err) {
          console.error(
            "[message-service] falha ao enfileirar resumo de retomada:",
            err,
          );
        }
        return;
      }

      case "practice_now": {
        if (!activeActivity) {
          reply = await resolveNoActiveActivityReply(
            user.id,
            formatNoActiveActivity(),
          );
          messageIntent = "free_text";
          break;
        }
        const practiceNowUsage = await getTodayUsage(user.id, today);
        if (
          !canPracticeToday(
            practiceNowUsage?.practiceCount ?? 0,
            practiceNowUsage?.intensiveCount ?? 0,
            true,
          )
        ) {
          const limitMsg = formatDailyPracticeLimitReached();
          await saveUserMsg({
            userId: user.id,
            activityId: activeActivity.id,
            content: text,
            intent: "practice_now",
            input,
            today,
          });
          await sendAndSaveMessage({
            channel,
            userId: user.id,
            activityId: activeActivity.id,
            message: limitMsg,
            today,
          });
          return;
        }
        const intensiveUntil = new Date(
          Date.now() + INTENSIVE_UNTIL_MIN * 60 * 1000,
        );
        await updateActivity(activeActivity.id, user.id, { intensiveUntil });
        const alreadyPending = await findPendingQuestion(activeActivity.id);
        if (alreadyPending) {
          // Reexibir a pergunta sem alinhar o estado da activity deixava
          // waitingUser/lastQuestionId dessincronizados: a resposta seguinte
          // caia no fallback "Aguarde". Alinha
          // antes dos envios pra fechar tambem a janela de concorrencia.
          await updateActivity(activeActivity.id, user.id, {
            waitingUser: true,
            lastQuestionId: alreadyPending.id,
            nextMessageAt: new Date(
              Date.now() + activeActivity.intervalMinutes * 60 * 1000,
            ),
          });
          await saveUserMsg({
            userId: user.id,
            activityId: activeActivity.id,
            content: text,
            intent: "practice_now",
            input,
            today,
          });
          if (AUTO_QUESTION_ENABLED) {
            const pendingReply = formatIntensiveModeActivated({
              isIntensiveMode,
              hasPendingQuestion: true,
            });
            await sendAndSaveMessage({
              channel,
              userId: user.id,
              activityId: activeActivity.id,
              message: pendingReply,
              today,
            });
            await waitBeforeSend(
              channel,
              user.id,
              DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
              { replyToMessageId: messageId },
            );
          }
          const pendingQuestionMsg = formatQuestion(alreadyPending, {
            level: activeActivity.userLevel,
          });
          await sendAndSaveMessage({
            channel,
            userId: user.id,
            activityId: activeActivity.id,
            message: pendingQuestionMsg,
            intent: "practice_question",
            questionId: alreadyPending.id,
            today,
          });
          return;
        }

        const practiceActions = await findPracticeActions(
          activeActivity,
          user.id,
          today,
        );
        if (practiceActions?.canContinue) {
          await saveUserMsg({
            userId: user.id,
            activityId: activeActivity.id,
            content: text,
            intent: "practice_now",
            input,
            today,
          });
          await continuePractice({
            activity: activeActivity,
            userId: user.id,
            today,
            channel,
            replyToMessageId: messageId,
          });
          return;
        }

        await saveUserMsg({
          userId: user.id,
          activityId: activeActivity.id,
          content: text,
          intent: "practice_now",
          input,
          today,
        });
        if (AUTO_QUESTION_ENABLED) {
          const replyActivation = formatIntensiveModeActivated({
            isIntensiveMode,
          });
          await sendAndSaveMessage({
            channel,
            userId: user.id,
            activityId: activeActivity.id,
            message: replyActivation,
            today,
          });
          await waitBeforeSend(
            channel,
            user.id,
            DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
            { replyToMessageId: messageId },
          );
        }
        await handleIntensiveNextQuestion(
          activeActivity,
          user.id,
          today,
          channel,
          true,
          messageId,
        );
        return;
      }

      case "pause_practice": {
        if (!activeActivity) {
          reply = formatNoActiveActivity();
          messageIntent = "free_text";
          break;
        }

        await updateActivity(activeActivity.id, user.id, {
          intensiveUntil: null,
        });
        const pendingQuestion = await findPendingQuestion(activeActivity.id);
        reply = formatIntensiveModeStopped(!!pendingQuestion);
        messageIntent = "free_text";
        break;
      }

      case "confirm": {
        reply = formatNoPendingAction();
        messageIntent = "free_text";
        break;
      }

      case "cancel": {
        const pendingDoc = await findPendingDocByUser(user.id);
        if (pendingDoc) {
          await updateDoc(pendingDoc.id, user.id, { status: "canceled" });
          reply = formatCanceled();
        } else {
          reply = formatNoPendingAction();
        }
        messageIntent = "free_text";
        break;
      }

      case "free_text": {
        if (!activeActivity) {
          reply = await resolveNoActiveActivityReply(
            user.id,
            formatNoActivity(),
          );
          break;
        }

        if (
          activeActivity?.intensiveUntil &&
          activeActivity.intensiveUntil <= new Date()
        ) {
          await updateActivity(activeActivity.id, user.id, {
            intensiveUntil: null,
          });
          activeActivity.intensiveUntil = null;
        }

        // Avalia sempre que houver pergunta pendente de fato, mesmo se
        // waitingUser tiver dessincronizado do status da pergunta (straggler
        // de conclusao de rodada, duas perguntas pendentes, ou escrita parcial
        // entre updateQuestion e updateActivity). O bloco de sucesso abaixo
        // ja auto-cura waitingUser/lastInteractionAt.
        if (activeActivity) {
          const practiceDoc = await findDocById(activeActivity.docId, user.id);
          if (practiceDoc) {
            const pendingQuestion = await findPendingQuestion(
              activeActivity.id,
            );
            if (pendingQuestion) {
              const isAudioQuestion =
                !!pendingQuestion.questionFormat &&
                AUDIO_QUESTION_FORMATS.includes(pendingQuestion.questionFormat);
              const isWordOrderQuestion =
                !!pendingQuestion.questionFormat &&
                WORD_ORDER_FORMATS.includes(pendingQuestion.questionFormat);
              const isAudioChoiceQuestion =
                pendingQuestion.questionFormat === QuestionFormat.audio_choice;
              const textOnlyRefusal = pendingQuestion.questionFormat
                ? TEXT_ONLY_ANSWER_REFUSALS[pendingQuestion.questionFormat]
                : undefined;
              // Na transcricao a resposta e escrita: por voz seria so repetir o
              // audio. No montar a frase a transcricao refaz ordem e pontuacao
              // e daria erro falso. Nota de voz nao avalia e a pergunta
              // continua pendente.
              if (textOnlyRefusal && input.isVoiceNote) {
                await saveUserMsg({
                  userId: user.id,
                  content: text,
                  intent: "free_text",
                  input,
                  today,
                  activityId: activeActivity.id,
                });
                await sendAndSaveMessage({
                  channel,
                  userId: user.id,
                  activityId: activeActivity.id,
                  message: textOnlyRefusal.format(),
                  intent: textOnlyRefusal.intent,
                  questionId: pendingQuestion.id,
                  today,
                });
                return;
              }

              const expectedLanguage = getExpectedAnswerLanguage(
                pendingQuestion.questionFormat,
              );
              const canBlockLanguage =
                !!expectedLanguage &&
                canBlockAnswerLanguage(pendingQuestion.metadata);
              const languageBlockParams = {
                channel,
                userId: user.id,
                activityId: activeActivity.id,
                question: pendingQuestion,
                text,
                input,
                today,
              };
              const questionFormats = [
                pendingQuestion.questionFormat,
              ] as QuestionFormat[];

              const feedbackExamples = pendingQuestion.questionFormat
                ? getFeedbackExamples(questionFormats, activeActivity.userLevel)
                : "";

              const formattedQuestion = formatQuestion(
                {
                  question: pendingQuestion.question,
                  questionFormat: pendingQuestion.questionFormat,
                  questionOptions: pendingQuestion.questionOptions,
                  termHint: pendingQuestion.termHint,
                },
                { level: activeActivity.userLevel },
              );
              const questionForEvaluation = formattedQuestion.interactive
                ?.isOptionList
                ? formatNumberedOptions(
                    formattedQuestion.text,
                    pendingQuestion.questionOptions,
                  )
                : isAudioQuestion
                  ? `${formattedQuestion.text}\nFrase do áudio: ${pendingQuestion.question}`
                  : formattedQuestion.text;

              const evalImage =
                pendingQuestion.questionFormat ===
                QuestionFormat.image_transcription
                  ? await loadQuestionImageForEval(
                      pendingQuestion.questionImageMediaId,
                      user.id,
                    )
                  : undefined;

              await channel.notifyTyping(user.id, {
                replyToMessageId: messageId,
              });
              // Montar a frase e ouvir e escolher sao comparacao exata, sem
              // LLM: a ordem ou a opcao certa e a unica resposta aceita.
              const evaluation = isWordOrderQuestion
                ? evaluateWordOrder({
                    answer: text,
                    sentence: pendingQuestion.answerKeys[0] ?? "",
                    translation: pendingQuestion.question,
                    isUserUnknown: isUnknownAnswerText(text),
                  })
                : isAudioChoiceQuestion
                ? evaluateAudioChoice({
                    buttons: formattedQuestion.interactive?.buttons ?? [],
                    buttonId: input.buttonId,
                    answer: text,
                    correct: pendingQuestion.answerKeys[0] ?? "",
                    sentence: pendingQuestion.question,
                    isUserUnknown: isUnknownAnswerText(text),
                  })
                : await generateAnswerEvaluation({
                    question: questionForEvaluation,
                    answerKeys: pendingQuestion.answerKeys,
                    userAnswer: text,
                    feedbackExamples: feedbackExamples,
                    contentOrigin: practiceDoc.source,
                    questionFormat: pendingQuestion.questionFormat ?? "",
                    level: activeActivity.userLevel,
                    userId: user.id,
                    docId: practiceDoc.id,
                    questionFormats,
                    image: evalImage,
                    imageContext: pendingQuestion.questionImageDescription
                      ? {
                          description: pendingQuestion.questionImageDescription,
                          term: pendingQuestion.term,
                          meaning: pendingQuestion.meaning,
                        }
                      : undefined,
                  });
              // O LLM nem sempre marca user_unknown em "sei la" e variantes.
              const isUserUnknown =
                Boolean(evaluation?.user_unknown) || isUnknownAnswerText(text);
              // Idioma errado nao e erro de conteudo: descarta a avaliacao e
              // a pergunta segue pendente, sem SM-2 nem contadores. A voz
              // tambem e checada so aqui, para "nao sei" falado ser avaliado.
              if (
                expectedLanguage &&
                shouldBlockAnswerLanguage({
                  expected: expectedLanguage,
                  canBlock: canBlockLanguage,
                  isVoiceMismatch: Boolean(input.isVoiceLanguageMismatch),
                  answerLanguage: evaluation?.answer_language,
                  isUserUnknown,
                })
              ) {
                await blockAnswerLanguage({
                  ...languageBlockParams,
                  expected: expectedLanguage,
                  detected: evaluation?.answer_language,
                });
                return;
              }
              // Falha nossa nao vira erro do usuario: a pergunta segue pendente,
              // sem SM-2, score nem contadores, e as opcoes continuam livres.
              if (!evaluation) {
                await saveUserMsg({
                  userId: user.id,
                  content: text,
                  intent: "free_text",
                  input,
                  today,
                  activityId: activeActivity.id,
                });
                await sendAndSaveMessage({
                  channel,
                  userId: user.id,
                  activityId: activeActivity.id,
                  message: formatFeedbackFailed(),
                  intent: "evaluation_failed",
                  today,
                });
                return;
              }
              const evalStatus = evaluation.status;
              const feedback = formatFeedback(
                { ...evaluation, user_unknown: isUserUnknown },
                activeActivity.userLevel,
                {
                  format: pendingQuestion.questionFormat,
                  userAnswer: text,
                },
              );
              // Formatos de audio nao geram audio de feedback: seria a mesma frase.
              const feedbackAudioMediaId =
                !isAudioQuestion &&
                pendingQuestion.questionFormat !==
                  QuestionFormat.audio_word_order
                ? await resolveFeedbackAudioMediaId(
                    evaluation,
                    pendingQuestion,
                    activeActivity.userLevel,
                  )
                : null;
              const feedbackSpeechText = formatFeedbackToSpeech(evaluation);
              const canTipOnRight =
                evaluation.eval_tip_class === "alternative" &&
                !!pendingQuestion.questionFormat &&
                EVAL_TIP_ALTERNATIVE_FORMATS.includes(
                  pendingQuestion.questionFormat,
                ) &&
                hasAlternativeKeyInTip(
                  pendingQuestion.answerKeys,
                  text,
                  evaluation.eval_tip ?? "",
                );
              const silent =
                evaluation.eval_tip_class === "none" ||
                evaluation.eval_tip_class === "spelling" ||
                !isEvalTipClassAllowed(
                  pendingQuestion.questionFormat,
                  evaluation.eval_tip_class,
                ) ||
                (evalStatus === "right" && !canTipOnRight);
              const evalTip =
                !isUserUnknown && !silent
                  ? sanitizeText(evaluation.eval_tip ?? "")
                  : null;
              // silent já exclui "none" e "spelling"; cast seguro para o enum do banco
              const tipClass = evalTip
                ? (evaluation.eval_tip_class as EvalTipClass)
                : null;
              const tipMsg = evalTip ? formatEvalTip(evalTip) : null;
              let tipSent = false;
              const answerType = input.isVoiceNote ? "audio" : "text";
              if (input.isVoiceNote && input.mediaId) {
                await linkAnswerAudio(pendingQuestion.id, input.mediaId);
              }
              const isWrongOrPartial =
                evalStatus === "wrong" || evalStatus === "partial";
              const isAlternativeAnswer =
                evaluation.eval_tip_class === "alternative" &&
                !isAnswerInKeys(pendingQuestion.answerKeys, text);
              const sm2 = calcSm2(
                pendingQuestion.easeFactor,
                pendingQuestion.interval,
                pendingQuestion.nextRevisionAt,
                evalStatus,
                isAlternativeAnswer,
              );
              const isRealRevision =
                pendingQuestion.attemptCount > 0 && sm2 !== null;
              const eligibleBefore = await countSm2EligibleQuestionsByUser(
                user.id,
              );
              const progressRound = resolveProgressRound({
                isRoundCompleted: activeActivity.roundCompleted,
                attemptCount: pendingQuestion.attemptCount,
                reviewedAt: pendingQuestion.reviewedAt,
              });
              const isImageMismatch =
                !!evalImage && evaluation.image_mismatch === true;
              const isQuestionMismatch =
                !evalImage && evaluation.question_mismatch === true;
              const scoreMetadata = applyQuestionMismatch(
                applyImageMismatch(
                  updateScoreMetadata(
                    pendingQuestion,
                    evalStatus,
                    answerType,
                    isRealRevision,
                  ),
                  isImageMismatch,
                  evaluation.image_mismatch_reason,
                ),
                isQuestionMismatch,
                evaluation.question_mismatch_reason,
              );
              await updateQuestion(pendingQuestion.id, {
                answer: text,
                answeredAt: new Date(),
                ...(progressRound === "review"
                  ? { reviewedAt: new Date() }
                  : {}),
                status: evalStatus,
                attemptCount: pendingQuestion.attemptCount + 1,
                answerType,
                ...(isRealRevision
                  ? { revisionCount: pendingQuestion.revisionCount + 1 }
                  : {}),
                ...(isWrongOrPartial
                  ? { wrongCount: pendingQuestion.wrongCount + 1 }
                  : {}),
                ...(sm2 !== null
                  ? {
                      easeFactor: sm2.easeFactor,
                      interval: sm2.interval,
                      nextRevisionAt: sm2.nextRevisionAt,
                    }
                  : {}),
                // Sem LLM (montar a frase, ouvir e escolher) mantem o que a
                // geracao gravou.
                provider: evaluation.provider ?? undefined,
                model: evaluation.model ?? undefined,
                evalTip: evalTip || null,
                evalTipClass: tipClass ?? null,
                feedbackText: sanitizeText(evaluation.feedback_text),
                feedbackTranslation: sanitizeText(
                  evaluation.feedback_translation,
                ),
                metadata: clearLanguageBlockCount(scoreMetadata),
                score: computeQuestionScore({
                  status: evalStatus,
                  answerType,
                  metadata: scoreMetadata,
                  hasAudio: Boolean(
                    pendingQuestion.questionAudioMediaId ??
                      feedbackAudioMediaId ??
                      pendingQuestion.feedbackAudioMediaId,
                  ),
                }),
                // So problema real (imagem ou enunciado que nao leva ao termo).
                // A troca de formato no acerto vem do status, em needsNewContent.
                ...(isImageMismatch || isQuestionMismatch
                  ? { regenerate: true }
                  : {}),
              });
              const hasClearedReviewQueue =
                eligibleBefore > 0 &&
                (await countSm2EligibleQuestionsByUser(user.id)) === 0;
              const milestoneParams = {
                channel,
                userId: user.id,
                activityId: activeActivity.id,
                today,
              };
              const reviewUpToDateParams = {
                channel,
                userId: user.id,
                activityId: activeActivity.id,
                message: formatReviewUpToDate(),
                intent: "review_up_to_date",
                today,
              };
              const answerMilestone = await resolveAnswerMilestone({
                activity: activeActivity,
                round: progressRound,
              });
              // Precisa rodar antes do saveUserMsg: o cliente web reconcilia a
              // selecao otimista quando a mensagem do usuario chega.
              if (
                pendingQuestion.questionFormat === QuestionFormat.choice ||
                pendingQuestion.questionFormat ===
                  QuestionFormat.image_recognition ||
                isAudioChoiceQuestion ||
                isWordOrderQuestion
              ) {
                await markOptionListAnswered({
                  userId: user.id,
                  questionId: pendingQuestion.id,
                  buttonId: input.buttonId,
                  answerText: text,
                });
              }
              const updatedCounts = await incrementDailyPracticeCount(
                user.id,
                today,
                isIntensiveMode,
              );
              const canContinueIntensive = canPracticeToday(
                updatedCounts.practiceCount,
                updatedCounts.intensiveCount,
                isIntensiveMode,
              );
              const isPracticingSessionActive =
                canContinueIntensive &&
                activeActivity.intensiveUntil &&
                activeActivity.intensiveUntil > new Date();
              // Com o Continuar a proxima pergunta nao sai aqui: a resposta segue
              // para o final comum, com guia, dica e sugestao de troca.
              const hasAutoNextQuestion =
                AUTO_QUESTION_ENABLED && Boolean(isPracticingSessionActive);
              const interactionCount = activeActivity.interactionCount + 1;
              await updateActivity(activeActivity.id, user.id, {
                waitingUser: false,
                interactionCount,
                lastInteractionAt: new Date(),
                // Reagenda de cadência (§8) pausada: prática migrou para o web.
                // TODO: review
                // nextMessageAt: new Date(
                //   Date.now() + activeActivity.intervalMinutes * 60 * 1000,
                // ),
              });
              await saveUserMsg({
                userId: user.id,
                content: text,
                intent: "free_text",
                input,
                today,
                activityId: activeActivity.id,
              });
              await sendAndSaveMessage({
                channel,
                userId: user.id,
                activityId: activeActivity.id,
                message: {
                  ...feedback,
                  hasAudioNext: Boolean(feedbackAudioMediaId),
                },
                intent: "practice_feedback",
                questionId: pendingQuestion.id,
                today,
              });

              if (feedbackAudioMediaId) {
                await waitBeforeSend(
                  channel,
                  user.id,
                  DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
                  { replyToMessageId: messageId },
                );
                await sendAndSaveMessage({
                  channel,
                  userId: user.id,
                  activityId: activeActivity.id,
                  message: {
                    ...(feedbackSpeechText ?? feedback),
                    audioMediaId: feedbackAudioMediaId,
                  },
                  intent: "practice_feedback",
                  questionId: pendingQuestion.id,
                  today,
                });
              }

              if (isIntensiveMode && !canContinueIntensive) {
                const limitMsg = formatDailyPracticeLimitReached();
                await updateActivity(activeActivity.id, user.id, {
                  intensiveUntil: null,
                });
                await waitBeforeSend(
                  channel,
                  user.id,
                  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                  { replyToMessageId: messageId },
                );
                if (tipMsg) {
                  await sendAndSaveMessage({
                    channel,
                    userId: user.id,
                    activityId: activeActivity.id,
                    message: tipMsg,
                    intent: "eval_tip",
                    questionId: pendingQuestion.id,
                    today,
                  });
                }
                if (hasClearedReviewQueue) {
                  await waitBeforeSend(
                    channel,
                    user.id,
                    DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                  await sendAndSaveMessage(reviewUpToDateParams);
                  await waitBeforeSend(
                    channel,
                    user.id,
                    DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                if (answerMilestone) {
                  if (tipMsg && !hasClearedReviewQueue) {
                    await waitBeforeSend(
                      channel,
                      user.id,
                      DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
                      { replyToMessageId: messageId },
                    );
                  }
                  await handleAnswerMilestone(
                    answerMilestone,
                    milestoneParams,
                  );
                  await waitBeforeSend(
                    channel,
                    user.id,
                    DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                if (
                  !activeActivity.roundCompleted &&
                  (await isRoundPoolExhausted(activeActivity))
                ) {
                  await completeRoundZero(
                    activeActivity,
                    today,
                    channel,
                    messageId,
                  );
                  await waitBeforeSend(
                    channel,
                    user.id,
                    AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                await sendAndSaveMessage({
                  channel,
                  userId: user.id,
                  activityId: activeActivity.id,
                  message: limitMsg,
                  intent: "practice_feedback",
                  today,
                });
                await maybeSendActivitySuggestion({
                  activity: activeActivity,
                  userId: user.id,
                  isLastAnswerCorrect: evalStatus === "right",
                  channel,
                  today,
                  replyToMessageId: messageId,
                });
                return;
              }

              if (hasAutoNextQuestion) {
                await waitBeforeSend(
                  channel,
                  user.id,
                  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                  { replyToMessageId: messageId },
                );
                if (tipMsg) {
                  tipSent = true;
                  await sendAndSaveMessage({
                    channel,
                    userId: user.id,
                    activityId: activeActivity.id,
                    message: tipMsg,
                    intent: "eval_tip",
                    questionId: pendingQuestion.id,
                    today,
                  });
                  await waitBeforeSend(
                    channel,
                    user.id,
                    DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                if (hasClearedReviewQueue) {
                  await sendAndSaveMessage(reviewUpToDateParams);
                  await waitBeforeSend(
                    channel,
                    user.id,
                    DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                if (answerMilestone) {
                  await handleAnswerMilestone(
                    answerMilestone,
                    milestoneParams,
                  );
                  await waitBeforeSend(
                    channel,
                    user.id,
                    DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                const sent = await handleIntensiveNextQuestion(
                  activeActivity,
                  user.id,
                  today,
                  channel,
                  false,
                  messageId,
                );
                if (sent) return;
              }

              if (interactionCount === 1) {
                const guideMsg = formatGuideAfterFirstFeedback();
                await waitBeforeSend(
                  channel,
                  user.id,
                  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                  { replyToMessageId: messageId },
                );
                if (tipMsg && !tipSent) {
                  await sendAndSaveMessage({
                    channel,
                    userId: user.id,
                    activityId: activeActivity.id,
                    message: tipMsg,
                    intent: "eval_tip",
                    questionId: pendingQuestion.id,
                    today,
                  });
                  await waitBeforeSend(
                    channel,
                    user.id,
                    AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                if (hasClearedReviewQueue) {
                  await sendAndSaveMessage(reviewUpToDateParams);
                  await waitBeforeSend(
                    channel,
                    user.id,
                    AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                if (answerMilestone) {
                  await handleAnswerMilestone(
                    answerMilestone,
                    milestoneParams,
                  );
                  await waitBeforeSend(
                    channel,
                    user.id,
                    AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                    { replyToMessageId: messageId },
                  );
                }
                await sendAndSaveMessage({
                  channel,
                  userId: user.id,
                  activityId: activeActivity.id,
                  message: guideMsg,
                  intent: "guide_after_first_feedback",
                  today,
                });
                return;
              }

              if (tipMsg && !tipSent) {
                await waitBeforeSend(
                  channel,
                  user.id,
                  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                  { replyToMessageId: messageId },
                );
                await sendAndSaveMessage({
                  channel,
                  userId: user.id,
                  activityId: activeActivity.id,
                  message: tipMsg,
                  intent: "eval_tip",
                  questionId: pendingQuestion.id,
                  today,
                });
              }

              if (hasClearedReviewQueue) {
                await waitBeforeSend(
                  channel,
                  user.id,
                  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                  { replyToMessageId: messageId },
                );
                await sendAndSaveMessage(reviewUpToDateParams);
              }

              if (answerMilestone) {
                await waitBeforeSend(
                  channel,
                  user.id,
                  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                  { replyToMessageId: messageId },
                );
                await handleAnswerMilestone(
                  answerMilestone,
                  milestoneParams,
                );
              }

              if (
                !activeActivity.roundCompleted &&
                (await isRoundPoolExhausted(activeActivity))
              ) {
                await waitBeforeSend(
                  channel,
                  user.id,
                  AFTER_FEEDBACK_MESSAGE_INTERVAL_SEC * 1000,
                  { replyToMessageId: messageId },
                );
                await completeRoundZero(
                  activeActivity,
                  today,
                  channel,
                  messageId,
                );
              }

              if (!isIntensiveMode || !AUTO_QUESTION_ENABLED) {
                await maybeSendActivitySuggestion({
                  activity: activeActivity,
                  userId: user.id,
                  isLastAnswerCorrect: evalStatus === "right",
                  channel,
                  today,
                  replyToMessageId: messageId,
                });
              }

              return;
            }
          }
        }

        const waitingActions = await findPracticeActions(
          activeActivity,
          user.id,
          today,
        );
        const doubtDoc = waitingActions?.canContinue
          ? await findDocById(activeActivity.docId, user.id)
          : null;
        // Aguardando Continuar: texto livre vira duvida na thread do feedback,
        // nunca avaliacao (Product-Rules Secao 8.7).
        if (waitingActions?.canContinue && doubtDoc) {
          await saveUserMsg({
            userId: user.id,
            activityId: activeActivity.id,
            content: text,
            intent: DOUBT_USER_INTENT,
            input,
            today,
            questionId: waitingActions.questionId,
            parentId: waitingActions.messageId,
          });
          await answerDoubt({
            activity: activeActivity,
            actions: waitingActions,
            userId: user.id,
            today,
            channel,
            replyToMessageId: messageId,
            doc: doubtDoc,
            doubt: text,
          });
          return;
        }
        reply = waitingActions?.canContinue
          ? formatAwaitingContinue()
          : formatPracticeWaiting();
        break;
      }
    }

    await saveUserMsg({
      userId: user.id,
      activityId: activeActivity?.id,
      content: text,
      intent: messageIntent,
      input,
      today,
    });
    await sendAndSaveMessage({
      channel,
      userId: user.id,
      activityId: activeActivity?.id,
      message: reply,
      today,
    });
    return;
  } catch (err) {
    console.error("[handleIncomingMessage] falha ao processar mensagem", {
      userId: user.id,
      err,
    });
    if (!hasSent()) {
      try {
        await sendAndSaveMessage({
          channel,
          userId: user.id,
          activityId: activeActivity?.id,
          message: formatGenericError(),
        });
      } catch (sendErr) {
        console.error("[handleIncomingMessage] falha ao enviar erro generico", {
          userId: user.id,
          err: sendErr,
        });
      }
    }
  } finally {
    await updateUserLastResponse(user.id, messageId);
    // Fim do turno: apaga o "digitando" e avisa o cliente que o Continuar ja
    // pode aparecer, depois do feedback, do audio e da dica.
    await channel.notifyTypingStop(user.id);
  }
}

type ContinuePracticeParams = {
  activity: Activity;
  userId: string;
  today: Date;
  channel: MessageChannel;
  replyToMessageId: string;
};

async function continuePractice(params: ContinuePracticeParams): Promise<void> {
  const { activity, userId, today, channel, replyToMessageId } = params;
  await channel.notifyTyping(userId, { replyToMessageId });
  await handleIntensiveNextQuestion(
    activity,
    userId,
    today,
    channel,
    false,
    replyToMessageId,
  );
}

// Sem pergunta pendente de novo: canContinue so e true sem pendencia, o que
// trava o clique duplo tambem no servidor.
async function handleContinueButton(
  params: ContinuePracticeParams,
): Promise<void> {
  const { activity, userId, today, channel } = params;
  const usage = await getTodayUsage(userId, today);
  const practiceCount = usage?.practiceCount ?? 0;
  if (!canPracticeToday(practiceCount, usage?.intensiveCount ?? 0, true)) {
    await sendAndSaveMessage({
      channel,
      userId,
      activityId: activity.id,
      message: formatDailyPracticeLimitReached(),
      today,
    });
    return;
  }
  const actions = await findPracticeActions(activity, userId, today);
  if (actions?.canContinue) await continuePractice(params);
}

async function handleOpenDoubtButton(
  params: ContinuePracticeParams,
): Promise<void> {
  const { activity, userId, today } = params;
  const actions = await findPracticeActions(activity, userId, today);
  if (actions) await openDoubtThread({ ...params, actions });
}

async function handleIntensiveNextQuestion(
  activity: Activity,
  userId: string,
  today: Date,
  channel: MessageChannel,
  skipRoundComplete = false,
  replyToMessageId?: string,
): Promise<boolean> {
  const {
    id: activityId,
    docId,
    lastQuestionId,
    roundCompleted,
    intervalMinutes,
    executionCount,
  } = activity;
  const lastId = lastQuestionId;

  if (!roundCompleted) {
    const sm2 = await findSm2EligibleQuestion(activityId, lastId);
    if (sm2) {
      await sendIntensiveQuestion(
        sm2,
        activity,
        userId,
        executionCount,
        intervalMinutes,
        today,
        channel,
        replyToMessageId,
      );
      return true;
    }

    const unanswered = await findNextUnansweredQuestion(activityId, lastId);
    if (unanswered) {
      await sendIntensiveQuestion(
        unanswered,
        activity,
        userId,
        executionCount,
        intervalMinutes,
        today,
        channel,
        replyToMessageId,
      );
      return true;
    }

    await channel.notifyTyping(userId, { replyToMessageId });
    const outcome = await generateQuestionIfPoolNotFull(activity, {
      channel,
      replyToMessageId,
    });
    if (!outcome.poolExhausted) {
      if (outcome.question) {
        await sendIntensiveQuestion(
          outcome.question,
          activity,
          userId,
          executionCount,
          intervalMinutes,
          today,
          channel,
          replyToMessageId,
        );
        return true;
      }
      const pendingMsg = formatIntensivePendingQuestion();
      await sendAndSaveMessage({
        channel,
        userId,
        activityId,
        message: pendingMsg,
        intent: "pending_question",
        today,
      });
      return true;
    }

    if (!skipRoundComplete) {
      await completeRoundZero(activity, today, channel, replyToMessageId);
    }
    const next = await findNextGeneralQuestion(activityId, lastId);
    if (next) {
      await waitBeforeSend(
        channel,
        userId,
        DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
        { replyToMessageId },
      );
      await sendIntensiveQuestion(
        next,
        activity,
        userId,
        executionCount,
        intervalMinutes,
        today,
        channel,
        replyToMessageId,
      );
    }
    return true;
  }

  const next = await findNextGeneralQuestion(activityId, lastId);
  if (next) {
    await sendIntensiveQuestion(
      next,
      activity,
      userId,
      executionCount,
      intervalMinutes,
      today,
      channel,
      replyToMessageId,
    );
    return true;
  }
  return false;
}

async function sendIntensiveQuestion(
  question: Question,
  activity: Activity,
  userId: string,
  executionCount: number,
  intervalMinutes: number,
  today: Date,
  channel: MessageChannel,
  replyToMessageId?: string,
): Promise<void> {
  const reopened = await reopenForSending(question, activity, {
    channel,
    replyToMessageId,
  });

  if (executionCount === 0) {
    const startMsg = formatActivityStart(activity.title);
    await sendAndSaveMessage({
      channel,
      userId,
      activityId: activity.id,
      message: startMsg,
      intent: "activity_start",
      today,
    });
    await waitBeforeSend(channel, userId, DEFAULT_MESSAGE_INTERVAL_SEC * 1000, {
      replyToMessageId,
    });
  }

  const questionText = formatQuestion(reopened, { level: activity.userLevel });

  await sendAndSaveMessage({
    channel,
    userId,
    activityId: activity.id,
    message: questionText,
    intent: "practice_question",
    questionId: reopened.id,
    today,
  });
  await updateActivity(activity.id, userId, {
    waitingUser: true,
    executionCount: executionCount + 1,
    lastQuestionId: reopened.id,
    nextMessageAt: new Date(Date.now() + intervalMinutes * 60 * 1000),
    intensiveUntil: new Date(Date.now() + INTENSIVE_UNTIL_MIN * 60 * 1000),
  });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
type SaveUserMsgParams = {
  userId: string;
  content: string;
  intent: MessageIntent | typeof DOUBT_USER_INTENT;
  input: Pick<
    IncomingMessage,
    | "externalId"
    | "mediaType"
    | "mediaId"
    | "mediaMetadata"
    | "receivedAt"
    | "messageId"
  >;
  today: Date;
  metadata?: Record<string, string | number | null>;
  activityId?: string;
  questionId?: string;
  parentId?: string;
};

// Formatos em que a resposta por voz nao e avaliada: a pergunta segue pendente.
const TEXT_ONLY_ANSWER_REFUSALS: Partial<
  Record<QuestionFormat, { format: () => FormattedMessage; intent: string }>
> = {
  [QuestionFormat.audio_transcription]: {
    format: formatAudioQuestionNeedsText,
    intent: "audio_answer_needs_text",
  },
  [QuestionFormat.word_order]: {
    format: formatWordOrderNeedsText,
    intent: "word_order_needs_text",
  },
  [QuestionFormat.audio_word_order]: {
    format: formatWordOrderNeedsText,
    intent: "word_order_needs_text",
  },
};

async function markOptionListAnswered(params: {
  userId: string;
  questionId: string;
  buttonId?: string;
  answerText: string;
}): Promise<void> {
  const messages = await findOptionListMessagesByQuestion(
    params.userId,
    params.questionId,
  );
  const target = messages
    .map((m) => ({
      id: m.id,
      interactive: m.interactive as FormattedMessage["interactive"],
    }))
    .find((m) => m.interactive && !m.interactive.disabled);
  if (!target?.interactive) return;

  if (target.interactive.isWordOrder) {
    await updateMessageInteractive(
      target.id,
      params.userId,
      buildAnsweredWordOrder(
        target.interactive,
        resolveWordOrderIds(target.interactive.buttons, params.answerText),
      ),
    );
    return;
  }

  const selectedId = resolveSelectedButtonId(
    target.interactive.buttons,
    params.buttonId,
    params.answerText,
  );
  await markOptionListSelection({
    userId: params.userId,
    messageId: target.id,
    interactive: target.interactive,
    selectedId,
  });
}

async function markOptionListSelection(params: {
  userId: string;
  messageId: string;
  interactive: NonNullable<FormattedMessage["interactive"]>;
  selectedId: string | null;
}): Promise<void> {
  if (params.interactive.disabled) return;
  await updateMessageInteractive(
    params.messageId,
    params.userId,
    buildAnsweredInteractive(params.interactive, params.selectedId),
  );
}

async function resolveNoActiveActivityReply(
  userId: string,
  fallback: FormattedMessage,
): Promise<FormattedMessage> {
  const current = await findCurrentActivityByUser(userId);
  return current?.status === "paused"
    ? formatActivityIsPaused(current.title)
    : fallback;
}

async function blockAnswerLanguage(params: {
  channel: MessageChannel;
  userId: string;
  activityId: string;
  question: Pick<Question, "id" | "metadata">;
  expected: AnswerLanguage;
  detected?: string;
  text: string;
  input: IncomingMessage;
  today: Date;
}): Promise<void> {
  const { channel, userId, activityId, question, expected, input, today } =
    params;
  await saveUserMsg({
    userId,
    content: params.text,
    intent: "free_text",
    input,
    today,
    activityId,
  });
  await updateQuestion(question.id, {
    metadata: incrementLanguageBlockCount(question.metadata),
  });
  await sendAndSaveMessage({
    channel,
    userId,
    activityId,
    message: formatAnswerLanguageMismatch(expected, params.detected),
    intent: "answer_language_mismatch",
    questionId: question.id,
    today,
  });
}

async function saveUserMsg(params: SaveUserMsgParams): Promise<Message> {
  const {
    userId,
    content,
    intent,
    input,
    today,
    metadata,
    activityId,
    questionId,
    parentId,
  } = params;
  let message: Message;
  try {
    message = await saveMessage({
      id: input.messageId,
      userId,
      role: "user",
      content,
      intent,
      externalId: input.externalId,
      mediaType: input.mediaType,
      mediaId: input.mediaId,
      metadata: metadata ?? input.mediaMetadata,
      receivedAt: input.receivedAt,
      activityId,
      questionId,
      parentId,
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002" &&
      input.externalId
    ) {
      const existing = await findMessageByExternalId(input.externalId, userId);
      if (existing) return existing;
    }
    throw err;
  }
  await incrementUserMessageCount(userId, today);
  return message;
}

export async function runOnboardingAndFirstActivityFlow(
  user: { id: string; phone: string | null },
  today: Date,
  channel: MessageChannel,
  activityId?: string,
): Promise<void> {
  try {
    if (user.phone) {
      await markWaitlistActive(user.phone);
    }
  } catch (e) {
    console.error(
      `[runOnboardingAndFirstActivityFlow] Error to mark user ${user.id} as active in waitlist`,
      e,
    );
  }

  if (!(await claimUserOnboarding(user.id))) return;

  const msgs = [
    formatOnboardingMsg1(),
    formatOnboardingMsg2(),
    formatOnboardingMsg3(),
    formatCreateActivityPrompt(true),
  ];

  for (let i = 0; i < msgs.length; i++) {
    if (i > 0) {
      await waitBeforeSend(
        channel,
        user.id,
        ONBOARDING_MESSAGE_INTERVAL_SEC * 1000,
      );
    }
    await sendAndSaveMessage({
      channel,
      userId: user.id,
      activityId,
      message: msgs[i],
      today,
    });
  }
}

// "Tentar de novo" da falha de criacao: repete o ultimo pedido da modal.
// Sem pedido guardado, responde como o comando nova atividade (abre a modal).
async function retryActivityCreation(params: {
  user: Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">;
  input: IncomingMessage;
  text: string;
  today: Date;
  channel: MessageChannel;
  activityId?: string;
}): Promise<void> {
  const { user, input, text, today, channel, activityId } = params;
  await saveUserMsg({
    userId: user.id,
    activityId,
    content: text,
    intent: "new_activity",
    input,
    today,
  });
  const outcome = await prepareActivityRetry(user);
  if (outcome?.status === "created") {
    await createTextActivity(user.id, outcome.request, channel, today);
    return;
  }
  if (outcome?.status === "daily_limit" || outcome?.status === "already_creating") {
    const message =
      outcome.status === "daily_limit"
        ? formatDailyActivityLimitReached()
        : formatActivityCreationInProgress();
    await sendAndSaveMessage({ channel, userId: user.id, activityId, message, today });
    return;
  }
  await sendOpenCommand(user.id, "open_create_activity", input.externalId);
}

// Toque no card do feedback. Sem sugestao util, abre a modal de escolha: quem
// decidiu continuar nunca trava num erro.
async function startSuggestedActivity(params: {
  user: Pick<User, "id" | "planStatus" | "planExpiresAt" | "timezone">;
  input: IncomingMessage;
  text: string;
  today: Date;
  channel: MessageChannel;
  activityId?: string;
  button: NonNullable<ReturnType<typeof parseSuggestionButtonId>>;
}): Promise<void> {
  const { user, input, text, today, channel, activityId, button } = params;
  await saveUserMsg({ userId: user.id, activityId, content: text, intent: "new_activity", input, today });
  const outcome = await prepareSuggestedActivity(user, {
    sourceActivityId: button.activityId,
    purpose: button.purpose,
  }).catch((err: unknown) => {
    console.error("[startSuggestedActivity] failed", { userId: user.id, err });
    return null;
  });
  if (outcome?.status === "created") {
    await createSuggestedActivity({
      userId: user.id,
      sourceActivityId: button.activityId,
      suggestion: outcome.suggestion,
      channel,
      today,
    });
    return;
  }
  if (outcome?.status === "daily_limit" || outcome?.status === "already_creating") {
    const message =
      outcome.status === "daily_limit"
        ? formatDailyActivityLimitReached()
        : formatActivityCreationInProgress();
    await sendAndSaveMessage({ channel, userId: user.id, activityId, message, today });
    return;
  }
  await sendOpenCommand(user.id, "open_create_activity", input.externalId);
}

async function sendOpenCommand(
  userId: string,
  action: "open_create_activity" | "open_support" | "open_level",
  replyTo: string | undefined,
): Promise<void> {
  await sendCommand({
    userId,
    command: { action, payload: {}, replyTo: replyTo ?? null },
  });
}

export async function startConversationIfNeeded(
  user: {
    id: string;
    onboardedAt: Date | null;
    phone: string | null;
    timezone: string;
  },
  channel: MessageChannel,
): Promise<{ started: boolean }> {
  if (await findCurrentActivityByUser(user.id)) return { started: false };

  const today = startOfUserDay(new Date(), user.timezone);
  if (!user.onboardedAt) {
    await runOnboardingAndFirstActivityFlow(user, today, channel);
  } else {
    const activityCount = await countAllActivitiesByUser(user.id);
    await sendAndSaveMessage({
      channel,
      userId: user.id,
      message: formatCreateActivityPrompt(activityCount === 0),
      today,
    });
  }
  return { started: true };
}

