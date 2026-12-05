import type { Activity, Doc } from "../lib/prisma";
import type { MessageChannel } from "../types/message-channel";
import type { PracticeActions } from "../core/practice-pill";
import type { GeneratedDocMetadata } from "../types/domain";
import type { FormattedMessage } from "../types/out-message";
import {
  buildDoubtContext,
  buildDoubtConversation,
  DOUBT_ANSWER_INTENT,
  DOUBT_BLOCKED_INTENT,
  DOUBT_FAILED_INTENT,
  DOUBT_INTRO_INTENT,
  DOUBT_LAST_INTENT,
  DOUBT_USER_INTENT,
  resolveDoubtBudget,
  type DoubtBudget,
  type DoubtThreadTurn,
} from "../core/doubt";
import {
  formatDoubtFailed,
  formatDoubtIntro,
  formatDoubtLastAnswer,
  formatDoubtLimitReached,
  formatQuestion,
} from "../core/formatters";
import { DEFAULT_MESSAGE_INTERVAL_SEC } from "../lib/constants";
import { sanitizeText } from "../lib/utils";
import { getTodayUsage, incrementDailyDoubtCount } from "../repo/daily-usage.repo";
import {
  countThreadMessagesByIntent,
  findOptionListMessagesByQuestion,
  findThreadMessages,
} from "../repo/messages.repo";
import { findDoubtQuestion, type DoubtQuestion } from "../repo/questions.repo";
import { updateActivity } from "../repo/activities.repo";
import { generateDoubtAnswer } from "../vendors/llm.vendor";
import { sendAndSaveMessage, waitBeforeSend } from "./message-sender-service";

type DoubtTurnParams = {
  activity: Activity;
  actions: PracticeActions;
  userId: string;
  today: Date;
  channel: MessageChannel;
  replyToMessageId: string;
};

async function findDoubtBudget(
  userId: string,
  parentId: string,
  today: Date,
): Promise<DoubtBudget> {
  const [threadAnswers, usage] = await Promise.all([
    countThreadMessagesByIntent(userId, parentId, DOUBT_ANSWER_INTENT),
    getTodayUsage(userId, today),
  ]);
  return resolveDoubtBudget({ threadAnswers, dailyCount: usage?.doubtCount ?? 0 });
}

async function sendThreadMessage(
  params: DoubtTurnParams,
  message: FormattedMessage,
  intent: string,
): Promise<void> {
  const { activity, actions, userId, today, channel } = params;
  await sendAndSaveMessage({
    channel,
    userId,
    activityId: activity.id,
    message,
    intent,
    questionId: actions.questionId,
    parentId: actions.messageId,
    today,
  });
}

// Botao de duvida: abre a thread com texto fixo, sem LLM e sem consumir nada.
export async function openDoubtThread(params: DoubtTurnParams): Promise<void> {
  const { actions } = params;
  if (!actions.canContinue || actions.isDoubtOpen) return;
  await sendThreadMessage(params, formatDoubtIntro(), DOUBT_INTRO_INTENT);
}

function resolveSelectedOption(
  messages: { interactive: unknown }[],
): string | null {
  for (const { interactive } of messages) {
    const value = interactive as FormattedMessage["interactive"] | null;
    if (!value?.selectedId) continue;
    const button = value.buttons.find((b) => b.id === value.selectedId);
    if (button) return button.label;
  }
  return null;
}

function resolveSubject(activity: Activity, doc: Doc): string {
  const metadata = doc.metadata as GeneratedDocMetadata | null;
  return metadata?.topic ?? activity.title;
}

async function buildQuestionContext(
  activity: Activity,
  doc: Doc,
  question: DoubtQuestion,
  userId: string,
): Promise<string> {
  const options = question.questionOptions;
  const optionMessages =
    options.length > 0
      ? await findOptionListMessagesByQuestion(userId, question.id)
      : [];
  const formatted = formatQuestion(question, { level: activity.userLevel });
  return buildDoubtContext({
    questionText: formatted.text,
    questionFormat: question.questionFormat,
    answerKeys: question.answerKeys,
    options,
    selectedOption: resolveSelectedOption(optionMessages),
    audioPhrase: question.question,
    imageDescription: question.questionImageDescription,
    userAnswer: question.answer,
    status: question.status,
    feedbackText: question.feedbackText,
    feedbackTranslation: question.feedbackTranslation,
    evalTip: question.evalTip,
    evalTipClass: question.evalTipClass,
    level: activity.userLevel,
    subject: resolveSubject(activity, doc),
  });
}

// A mensagem atual do usuario ja foi gravada: ela sai do historico e vai como prompt.
function splitThread(
  messages: { role: string; content: string; intent: string | null }[],
): { turns: DoubtThreadTurn[]; isButtonEntry: boolean } {
  const turns = messages
    .filter((m) => m.intent === DOUBT_USER_INTENT || m.intent === DOUBT_ANSWER_INTENT)
    .map((m) => ({
      role: m.role === "user" ? ("user" as const) : ("assistant" as const),
      content: m.content,
    }));
  return {
    turns: turns.slice(0, -1),
    isButtonEntry: messages.some((m) => m.intent === DOUBT_INTRO_INTENT),
  };
}

async function generateThreadAnswer(
  params: DoubtTurnParams & { doc: Doc; doubt: string },
): Promise<string | null> {
  const { activity, actions, userId, doc, doubt } = params;
  const question = await findDoubtQuestion(actions.questionId, userId);
  if (!question) return null;
  const [context, threadMessages] = await Promise.all([
    buildQuestionContext(activity, doc, question, userId),
    findThreadMessages(userId, actions.messageId),
  ]);
  const { turns, isButtonEntry } = splitThread(threadMessages);
  const result = await generateDoubtAnswer({
    context,
    conversation: buildDoubtConversation(turns),
    doubt,
    entrySource: isButtonEntry ? "button" : "typed",
    userId,
    docId: doc.id,
    questionId: question.id,
  });
  const answer = result ? sanitizeText(result.answer) : "";
  return answer || null;
}

// Uma resposta do tutor por mensagem. Barrada ou com falha, nada e consumido.
export async function answerDoubt(
  params: DoubtTurnParams & { doc: Doc; doubt: string },
): Promise<void> {
  const { activity, actions, userId, today, channel, replyToMessageId } = params;
  const budget = await findDoubtBudget(userId, actions.messageId, today);
  if (budget.isBlocked) {
    await sendThreadMessage(params, formatDoubtLimitReached(), DOUBT_BLOCKED_INTENT);
    return;
  }

  await channel.notifyTyping(userId, { replyToMessageId });
  const answer = await generateThreadAnswer(params);
  if (!answer) {
    await sendThreadMessage(params, formatDoubtFailed(), DOUBT_FAILED_INTENT);
    return;
  }

  await sendThreadMessage(params, { text: answer }, DOUBT_ANSWER_INTENT);
  await incrementDailyDoubtCount(userId, today);
  // Duvida e engajamento: zera a contagem de dias do lembrete (Product-Rules Secao 12).
  await updateActivity(activity.id, userId, { lastInteractionAt: new Date() });

  if (!budget.isLastAnswer) return;
  await waitBeforeSend(channel, userId, DEFAULT_MESSAGE_INTERVAL_SEC * 1000, {
    replyToMessageId,
  });
  await sendThreadMessage(params, formatDoubtLastAnswer(), DOUBT_LAST_INTENT);
}
