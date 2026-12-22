import {
  findCurrentActivityByUser,
  findEligibleActivities,
  incrementActivityFormatFallback,
  incrementActivityQuestionCount,
  updateActivity,
} from "../repo/activities.repo";
import {
  findDocById,
  findPendingDocByUser,
  findStalePendingDocs,
  updateDoc,
} from "../repo/docs.repo";
import {
  findNextUnansweredQuestion,
  findSm2EligibleQuestion,
  reopenQuestion,
  createQuestions,
  findQuestionById,
  findQuestionSnapshotFormats,
  countQuestionFormatsByActivity,
  findLatestUnansweredQuestion,
  findNextGeneralQuestion,
  findUsedContentItemIds,
  CreateQuestionData,
  RegeneratedQuestionContent,
} from "../repo/questions.repo";
import {
  findUserById,
} from "../repo/users.repo";
import { MessageChannel, TypingTarget } from "../types/message-channel";
import { sendAndSaveMessage, waitBeforeSend } from "./message-sender-service";
import {
  formatQuestion,
  pickImageRecognitionPrompt,
  formatActivityStart,
  formatFirstQuestionFailed,
  formatDocProcessingTimedOut,
  formatFirstRoundEnd,
} from "../core/formatters";
import { canPractice } from "../core/access";
import {
  MAX_RETRY_ATTEMPTS,
  RETRY_DELAY_MS,
  DOC_PENDING_TIMEOUT_MS,
  DEFAULT_MESSAGE_INTERVAL_SEC,
  AUDIO_QUESTION_FORMATS,
  IMAGE_QUESTION_FORMATS,
} from "../lib/constants";
import { Activity, Doc, Question, QuestionFormat } from "../lib/prisma";
import {
  findContentItem,
  findNextUnusedContentItem,
  listOtherItemTerms,
  mergeContentVariants,
  parseContentData,
} from "../core/content-data";
import type { ContentItem } from "../types/content-item";
import {
  FormatCounts,
  mergeFormatCounts,
  parseFormatFallbacks,
  pickNextFormat,
} from "../core/question-format-picker";
import { hasAudioChoiceOptions } from "../core/audio-choice";
import { needsNewContent } from "../core/question-regeneration";
import { shuffle } from "lodash";
import {
  findWordOrderIneligibility,
  pickWordOrderDistractors,
  shuffleWordOrderPieces,
  splitWordOrderPieces,
} from "../core/word-order";
import { generateNextQuestion } from "../vendors/llm.vendor";
import { SectionQuestionResult } from "../lib/llm-schemas";
import {
  getQuestionExamples,
  validateGeneratedQuestion,
  sanitizeQuestionData,
} from "../core/format-loader";
import { startOfUserDay } from "../lib/datetime-utils";
import { ulid } from "ulid";
import { storeQuestionImage } from "./question-image-service";
import { storeQuestionAudio } from "./question-audio-service";
import { buildRoundCompletedSummary } from "./activity-service";
import { tryCloseActivityAggregates } from "./activity-summary-service";
import { clearContentMetadata, ScoreMetadata } from "../lib/activity-score";

const IMAGE_QUESTION_ROLLOUT_FRACTION = parseFloat(
  process.env.IMAGE_QUESTION_ROLLOUT_FRACTION ?? "0",
);
const AUDIO_QUESTION_ROLLOUT_FRACTION = parseFloat(
  process.env.AUDIO_QUESTION_ROLLOUT_FRACTION ?? "0",
);

type CronResult = {
  processed: number;
  skipped: number;
  errors: number;
};

const STALE_DOC_BATCH_SIZE = 100;

async function failStalePendingDoc(
  doc: { id: string; userId: string },
  channel: MessageChannel,
): Promise<void> {
  await updateDoc(doc.id, doc.userId, {
    status: "failed",
    error: `Doc pending more than ${DOC_PENDING_TIMEOUT_MS} ms.`,
  });
  const user = await findUserById(doc.userId);
  if (!user) return;
  const activity = await findCurrentActivityByUser(doc.userId);
  await sendAndSaveMessage({
    channel,
    userId: doc.userId,
    activityId: activity?.id,
    message: formatDocProcessingTimedOut(),
    intent: "system_error",
    today: startOfUserDay(new Date(), user.timezone),
  });
}

async function failStalePendingDocs(channel: MessageChannel): Promise<number> {
  const createdBefore = new Date(Date.now() - DOC_PENDING_TIMEOUT_MS);
  const docs = await findStalePendingDocs(createdBefore, STALE_DOC_BATCH_SIZE);
  let errors = 0;
  for (const doc of docs) {
    try {
      await failStalePendingDoc(doc, channel);
    } catch (err) {
      console.error(`[processActivityCron] stale doc ${doc.id} error:`, err);
      errors++;
    }
  }
  return errors;
}

export async function processActivityCron(
  channel: MessageChannel,
): Promise<CronResult> {
  let errors = await failStalePendingDocs(channel);
  const activities = await findEligibleActivities(100);

  let processed = 0;
  let skipped = 0;

  for (const activity of activities) {
    try {
      const user = await findUserById(activity.userId);
      if (!user || !canPractice(user)) {
        skipped++;
        continue;
      }

      const pendingDoc = await findPendingDocByUser(activity.userId);
      if (pendingDoc) {
        skipped++;
        continue;
      }

      const doc = await findDocById(activity.docId, activity.userId);
      if (!doc) {
        skipped++;
        continue;
      }

      if (activity.intensiveUntil && activity.intensiveUntil > new Date()) {
        skipped++;
        continue;
      }

      // Cadência normal (Product-Rules §8) pausada: prática migrou para o web e
      // o disparo/frequência do lado web ainda não existe. Bloco original
      // comentado abaixo para reativar. TODO: review
      //
      // if (activity.waitingUser) {
      //   skipped++;
      //   continue;
      // }
      //
      // const today = startOfDay(new Date());
      //
      // const question = await selectNextQuestion(activity, today, channel);
      // if (!question) {
      //   skipped++;
      //   continue;
      // }
      //
      // await sendCadenceQuestion(question, activity, today, channel);
      //
      // processed++;
      skipped++;
      continue;
    } catch (err) {
      console.error(
        `[processActivityCron] activity ${activity.id} error:`,
        err,
      );
      errors++;
    }
  }

  return { processed, skipped, errors };
}

async function sendCadenceQuestion(
  question: Question,
  activity: Activity,
  today: Date,
  channel: MessageChannel,
): Promise<void> {
  const reopened = await reopenForSending(question, activity, { channel });

  if (activity.executionCount === 0) {
    const startMsg = formatActivityStart(activity.title);
    await sendAndSaveMessage({
      channel,
      userId: activity.userId,
      activityId: activity.id,
      message: startMsg,
      intent: "activity_start",
      today,
    });
  }

  const questionText = formatQuestion(reopened, { level: activity.userLevel });

  await sendAndSaveMessage({
    channel,
    userId: activity.userId,
    activityId: activity.id,
    message: questionText,
    intent: "practice_question",
    questionId: reopened.id,
    today,
  });
  await updateActivity(activity.id, activity.userId, {
    executionCount: activity.executionCount + 1,
    nextMessageAt: new Date(Date.now() + activity.intervalMinutes * 60 * 1000),
    waitingUser: true,
    lastQuestionId: reopened.id,
  });
}

// Sem a primeira pergunta nao existe feedback, entao o Continuar nao aparece:
// o aviso aponta para /continuar, que gera a pergunta nesse estado.
export async function sendFirstQuestionNow(
  activity: Activity,
  today: Date,
  channel: MessageChannel,
  replyToMessageId?: string,
): Promise<boolean> {
  const isSent = await trySendFirstQuestion(
    activity,
    today,
    channel,
    replyToMessageId,
  );
  if (!isSent) {
    await sendAndSaveMessage({
      channel,
      userId: activity.userId,
      activityId: activity.id,
      message: formatFirstQuestionFailed(),
      intent: "first_question_failed",
    });
  }
  return isSent;
}

async function trySendFirstQuestion(
  activity: Activity,
  today: Date,
  channel: MessageChannel,
  replyToMessageId?: string,
): Promise<boolean> {
  try {
    await channel.notifyTyping(activity.userId, { replyToMessageId });
    const outcome = await generateQuestionIfPoolNotFull(activity, {
      channel,
      replyToMessageId,
    });
    if (outcome.poolExhausted || !outcome.question) return false;

    await waitBeforeSend(
      channel,
      activity.userId,
      DEFAULT_MESSAGE_INTERVAL_SEC * 1000,
      { replyToMessageId },
    );
    await sendCadenceQuestion(
      outcome.question,
      activity,
      today,
      channel,
    );
    return true;
  } catch (err) {
    console.error(
      `[sendFirstQuestionNow] activity ${activity.id} failed:`,
      err,
    );
    return false;
  }
}

// selectNextQuestion: só era usada pelo ramo de envio de pergunta da cadência
// normal (§8), pausado em processActivityCron. TODO: review
// async function selectNextQuestion(
//   activity: Activity,
//   today: Date,
//   channel: MessageChannel,
// ): Promise<{
//   id: string;
//   question: string;
//   status: QuestionStatus | null;
//   questionFormat: QuestionFormat | null;
//   questionOptions: string[];
//   termHint: string | null;
// } | null> {
//   const lastId = activity.lastQuestionId;
//
//   if (!activity.roundCompleted) {
//     const sm2 = await findSm2EligibleQuestion(activity.id, lastId);
//     if (sm2) return sm2;
//
//     const unanswered = await findNextUnansweredQuestion(activity.docId, lastId);
//     if (unanswered) return unanswered;
//
//     const outcome = await generateQuestionIfPoolNotFull(activity);
//     if (!outcome.poolExhausted) {
//       if (outcome.question) return outcome.question;
//       return null;
//     }
//
//     await completeRoundZero(activity, today, channel);
//   }
//
//   return findNextGeneralQuestion(activity.id, lastId);
// }

type QuestionGenBaseParams = Omit<
  Parameters<typeof generateNextQuestion>[0],
  "format" | "questionExamples" | "retryContext"
>;

type MediaQuestionOutcome =
  | { status: "success"; data: CreateQuestionData }
  | { status: "fallback"; reason: string };

async function generateValidatedQuestion(
  format: QuestionFormat,
  baseParams: QuestionGenBaseParams,
): Promise<SectionQuestionResult | null> {
  const genParams = {
    ...baseParams,
    format,
    questionExamples: getQuestionExamples([format], baseParams.level),
    retryContext: undefined as string | undefined,
  };

  for (let attempt = 0; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    const generated = await generateNextQuestion(genParams);
    if (!generated) {
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      continue;
    }

    genParams.retryContext = validateGeneratedQuestion(generated);
    if (!genParams.retryContext) return generated;
  }

  return null;
}

async function buildImageQuestion(
  format: QuestionFormat,
  baseParams: QuestionGenBaseParams,
  typing?: TypingTarget,
  existingQuestionId?: string,
): Promise<MediaQuestionOutcome> {
  const generated = await generateValidatedQuestion(format, baseParams);
  if (!generated) {
    return { status: "fallback", reason: "question_generation_failed" };
  }
  if (generated.imageable !== true) {
    return {
      status: "fallback",
      reason: `not_imageable: term="${generated.term ?? ""}" key="${generated.answerKeys[0] ?? ""}" reason="${generated.imageableReason ?? ""}"`,
    };
  }
  const description = generated.questionImageDescription?.trim();
  if (!description) {
    return { status: "fallback", reason: "missing_image_description" };
  }
  const data = sanitizeQuestionData(generated);
  if (data.answerKeys.length === 0) {
    return { status: "fallback", reason: "missing_answer_keys" };
  }
  // No image_transcription a pergunta guia vem da geracao; no
  // image_recognition o enunciado e sorteado aqui e salvo na pergunta.
  if (format === QuestionFormat.image_transcription && !data.question) {
    return { status: "fallback", reason: "missing_question" };
  }

  const questionId = existingQuestionId ?? ulid();
  // Texto + imagem pode passar dos 25s do indicador: renova antes da imagem.
  if (typing) {
    await typing.channel.notifyTyping(baseParams.userId, {
      replyToMessageId: typing.replyToMessageId,
    });
  }
  const image = await storeQuestionImage({
    questionId,
    description,
    userId: baseParams.userId,
    docId: baseParams.docId,
  });
  if (image.status === "error") {
    return {
      status: "fallback",
      reason: `${image.reason} description="${description}"`,
    };
  }

  return {
    status: "success",
    data: {
      ...data,
      id: questionId,
      question:
        format === QuestionFormat.image_recognition
          ? pickImageRecognitionPrompt(baseParams.level)
          : data.question,
      questionImageMediaId: image.mediaId,
      questionImageDescription: description,
    },
  };
}

async function buildAudioQuestion(
  format: QuestionFormat,
  baseParams: QuestionGenBaseParams,
  typing?: TypingTarget,
  existingQuestionId?: string,
): Promise<MediaQuestionOutcome> {
  const generated = await generateValidatedQuestion(format, baseParams);
  if (!generated) {
    return { status: "fallback", reason: "question_generation_failed" };
  }
  const sentence = generated.questionAudioText?.trim();
  if (!sentence) {
    return { status: "fallback", reason: "missing_audio_text" };
  }
  const data = sanitizeQuestionData(generated);
  // Antes do TTS: sem a correta entre as 4 opcoes o card fica sem resposta.
  if (
    format === QuestionFormat.audio_choice &&
    !hasAudioChoiceOptions(data.questionOptions ?? [], data.answerKeys[0])
  ) {
    return {
      status: "fallback",
      reason: `invalid_options: key="${data.answerKeys[0] ?? ""}" options="${(data.questionOptions ?? []).join(" | ")}"`,
    };
  }

  const questionId = existingQuestionId ?? ulid();
  if (typing) {
    await typing.channel.notifyTyping(baseParams.userId, {
      replyToMessageId: typing.replyToMessageId,
    });
  }
  const audio = await storeQuestionAudio({
    questionId,
    text: sentence,
    userId: baseParams.userId,
    level: baseParams.level,
  });
  if (audio.status === "error") {
    return { status: "fallback", reason: audio.reason };
  }

  // A frase fica na Question para avaliacao e feedback; formatQuestion nunca
  // a coloca no texto da mensagem, so a instrucao. Na transcricao a resposta
  // e a propria frase; na traducao, as referencias em PT geradas.
  const answerKeys =
    format === QuestionFormat.audio_transcription ? [sentence] : data.answerKeys;
  if (answerKeys.length === 0) {
    return { status: "fallback", reason: "missing_answer_keys" };
  }
  return {
    status: "success",
    data: {
      ...data,
      id: questionId,
      question: sentence,
      answerKeys,
      questionAudioMediaId: audio.mediaId,
    },
  };
}

// A frase em EN vem da geracao (answerKeys[0]) e a frase em PT no enunciado;
// as pecas embaralhadas ficam gravadas na pergunta, entao o reenvio depois do
// erro mostra a mesma ordem.
async function buildWordOrderQuestion(
  baseParams: QuestionGenBaseParams,
  existingQuestionId?: string,
): Promise<MediaQuestionOutcome> {
  const generated = await generateValidatedQuestion(
    QuestionFormat.word_order,
    baseParams,
  );
  if (!generated) {
    return { status: "fallback", reason: "question_generation_failed" };
  }
  const data = sanitizeQuestionData(generated);
  const sentence = data.answerKeys[0];
  const ineligible = findWordOrderIneligibility({
    sentence,
    translation: data.question,
    terms: [baseParams.item.term, ...baseParams.item.termVariants],
  });
  if (ineligible || !sentence) {
    return {
      status: "fallback",
      reason: `${ineligible ?? "missing_sentence"}: term="${baseParams.item.term}" sentence="${sentence ?? ""}"`,
    };
  }
  return {
    status: "success",
    data: {
      ...data,
      id: existingQuestionId ?? ulid(),
      answerKeys: [sentence],
      questionOptions: shuffleWordOrderPieces(splitWordOrderPieces(sentence)),
    },
  };
}

// Mesma frase do word_order, mas o enunciado e o audio dela e a frase em PT
// fica so na pergunta, para o feedback. Distratoras primeiro dos outros itens
// do material, depois das candidatas que a geracao devolve em questionOptions
// (sanitizeQuestionData as descarta fora dos formatos de escolha). Sem
// distratora o formato nao serve: sem ela, monta-se pela gramatica sem ouvir.
async function buildAudioWordOrderQuestion(
  baseParams: QuestionGenBaseParams,
  materialTerms: string[],
  typing?: TypingTarget,
  existingQuestionId?: string,
): Promise<MediaQuestionOutcome> {
  const format = QuestionFormat.audio_word_order;
  const generated = await generateValidatedQuestion(format, baseParams);
  if (!generated) {
    return { status: "fallback", reason: "question_generation_failed" };
  }
  const data = sanitizeQuestionData(generated);
  const sentence = data.answerKeys[0];
  const terms = [baseParams.item.term, ...baseParams.item.termVariants];
  const ineligible = findWordOrderIneligibility({
    sentence,
    translation: data.question,
    terms,
  });
  if (ineligible || !sentence) {
    return {
      status: "fallback",
      reason: `${ineligible ?? "missing_sentence"}: term="${baseParams.item.term}" sentence="${sentence ?? ""}"`,
    };
  }
  const distractors = pickWordOrderDistractors({
    sentence,
    excluded: terms,
    candidates: [...shuffle(materialTerms), ...generated.questionOptions],
  });
  if (distractors.length === 0) {
    return {
      status: "fallback",
      reason: `no_distractors: sentence="${sentence}" model="${generated.questionOptions.join(", ")}"`,
    };
  }

  const questionId = existingQuestionId ?? ulid();
  if (typing) {
    await typing.channel.notifyTyping(baseParams.userId, {
      replyToMessageId: typing.replyToMessageId,
    });
  }
  const audio = await storeQuestionAudio({
    questionId,
    text: sentence,
    userId: baseParams.userId,
    level: baseParams.level,
  });
  if (audio.status === "error") {
    return { status: "fallback", reason: audio.reason };
  }

  return {
    status: "success",
    data: {
      ...data,
      id: questionId,
      answerKeys: [sentence],
      questionOptions: shuffleWordOrderPieces(
        splitWordOrderPieces(sentence),
        distractors,
      ),
      questionAudioMediaId: audio.mediaId,
    },
  };
}

function buildMediaQuestion(
  format: QuestionFormat,
  baseParams: QuestionGenBaseParams,
  materialTerms: string[],
  typing?: TypingTarget,
  existingQuestionId?: string,
): Promise<MediaQuestionOutcome> | null {
  if (IMAGE_QUESTION_FORMATS.includes(format)) {
    return buildImageQuestion(format, baseParams, typing, existingQuestionId);
  }
  if (AUDIO_QUESTION_FORMATS.includes(format)) {
    return buildAudioQuestion(format, baseParams, typing, existingQuestionId);
  }
  if (format === QuestionFormat.word_order) {
    return buildWordOrderQuestion(baseParams, existingQuestionId);
  }
  if (format === QuestionFormat.audio_word_order) {
    return buildAudioWordOrderQuestion(
      baseParams,
      materialTerms,
      typing,
      existingQuestionId,
    );
  }
  return null;
}

// Formato de midia que falha (nao imageable, erro de geracao, TTS, vendor ou
// upload) ou montar a frase sem frase ou distratora elegivel cai em outro
// formato sem midia nem montar a frase para o mesmo item, sem aviso ao usuario,
// entre os formatos do nivel.
// A tentativa conta como aparicao (Activity.metadata.formatFallbacks), senao a
// rotacao balanceada empurraria o mesmo formato de novo na proxima pergunta.
async function buildQuestionData(
  activity: Pick<Activity, "id" | "userId">,
  lastFormat: QuestionFormat | null,
  formatCounts: FormatCounts,
  termFormats: QuestionFormat[],
  baseParams: QuestionGenBaseParams,
  materialTerms: string[],
  typing?: TypingTarget,
  existingQuestionId?: string,
): Promise<CreateQuestionData | null> {
  let format = pickNextFormat(lastFormat, {
    level: baseParams.level,
    termFormats,
    canUseImage: Math.random() < IMAGE_QUESTION_ROLLOUT_FRACTION,
    canUseAudio: Math.random() < AUDIO_QUESTION_ROLLOUT_FRACTION,
    canUseWordOrder: true,
    formatCounts,
  });

  const mediaOutcome = await buildMediaQuestion(
    format,
    baseParams,
    materialTerms,
    typing,
    existingQuestionId,
  );
  if (mediaOutcome?.status === "success") return mediaOutcome.data;
  if (mediaOutcome) {
    console.warn(
      `[buildQuestionData] ${format} fallback: ${mediaOutcome.reason}`,
    );
    await incrementActivityFormatFallback(activity.id, activity.userId, format);
    format = pickNextFormat(lastFormat, {
      level: baseParams.level,
      termFormats,
      canUseImage: false,
      canUseAudio: false,
      canUseWordOrder: false,
      formatCounts,
    });
    if (typing) {
      await typing.channel.notifyTyping(baseParams.userId, {
        replyToMessageId: typing.replyToMessageId,
      });
    }
  }

  const validated = await generateValidatedQuestion(format, baseParams);
  if (!validated) return null;
  const data = sanitizeQuestionData(validated);
  return {
    ...data,
    answerKeys: mergeContentVariants(data.answerKeys, baseParams.item, format),
  };
}

function loadContentItems(doc: Pick<Doc, "id" | "contentData">): ContentItem[] {
  const items = parseContentData(doc.contentData);
  if (!items) {
    console.error(`[loadContentItems] doc ${doc.id} contentData invalido`);
    return [];
  }
  return items;
}

async function loadFormatCounts(activity: Activity): Promise<FormatCounts> {
  return mergeFormatCounts(
    await countQuestionFormatsByActivity(activity.id, activity.userId),
    parseFormatFallbacks(activity.metadata),
  );
}

async function loadLastFormat(
  activity: Activity,
): Promise<QuestionFormat | null> {
  if (!activity.lastQuestionId) return null;
  const lastQuestion = await findQuestionById(activity.lastQuestionId);
  return lastQuestion?.questionFormat ?? null;
}

async function loadTermFormats(question: Question): Promise<QuestionFormat[]> {
  const snapshotFormats = await findQuestionSnapshotFormats(
    question.id,
    question.userId,
  );
  return question.questionFormat
    ? [question.questionFormat, ...snapshotFormats]
    : snapshotFormats;
}

// Mesmo item, num formato que o termo ainda nao teve: com o mesmo formato a
// pergunta sairia quase igual.
async function buildRegeneratedContent(
  question: Question,
  activity: Activity,
  typing: TypingTarget,
): Promise<RegeneratedQuestionContent | null> {
  if (!question.contentItemId) return null;
  try {
    await typing.channel.notifyTyping(activity.userId, {
      replyToMessageId: typing.replyToMessageId,
    });
    const doc = await findDocById(activity.docId, activity.userId);
    const items = doc ? loadContentItems(doc) : [];
    const item = findContentItem(items, question.contentItemId);
    if (!doc || !item) return null;
    const data = await buildQuestionData(
      activity,
      await loadLastFormat(activity),
      await loadFormatCounts(activity),
      await loadTermFormats(question),
      {
        sectionTitle: doc.title ?? "",
        item,
        level: activity.userLevel,
        userId: activity.userId,
        docId: activity.docId,
      },
      listOtherItemTerms(items, item.id),
      typing,
      question.id,
    );
    if (!data) return null;
    return {
      question: data.question,
      answerKeys: data.answerKeys,
      questionFormat: data.questionFormat,
      questionOptions: data.questionOptions,
      questionImageMediaId: data.questionImageMediaId,
      questionImageDescription: data.questionImageDescription,
      questionAudioMediaId: data.questionAudioMediaId,
      metadata: clearContentMetadata(
        (question.metadata as ScoreMetadata | null) ?? {},
      ),
    };
  } catch (err) {
    console.error(
      `[buildRegeneratedContent] question ${question.id} failed:`,
      err,
    );
    return null;
  }
}

// O envio precisa do conteudo novo, por isso reabre antes de enviar. Falha na
// geracao nao sobrescreve nada e a marca de problema continua: segue com outra
// pergunta elegivel ou, sem outra, com a mesma, sem nova tentativa em sequencia.
export async function reopenForSending(
  question: Question,
  activity: Activity,
  typing: TypingTarget,
): Promise<Question> {
  const reopenParams = { userId: activity.userId, activityId: activity.id };
  if (!needsNewContent(question)) {
    return reopenQuestion({ ...reopenParams, id: question.id });
  }
  const newContent = await buildRegeneratedContent(question, activity, typing);
  if (newContent) {
    return reopenQuestion({ ...reopenParams, id: question.id, newContent });
  }
  const other = await findNextGeneralQuestion(activity.id, question.id);
  return reopenQuestion({ ...reopenParams, id: (other ?? question).id });
}

export type GenerateOutcome =
  | { poolExhausted: true }
  | { poolExhausted: false; question: Question | null };

export async function generateQuestionIfPoolNotFull(
  activity: Activity,
  typing?: TypingTarget,
): Promise<GenerateOutcome> {
  if (
    activity.questionLimit > 0 &&
    activity.questionCount >= activity.questionLimit
  ) {
    return { poolExhausted: true };
  }

  const doc = await findDocById(activity.docId, activity.userId);
  if (!doc) return { poolExhausted: true };
  const items = loadContentItems(doc);
  const item = findNextUnusedContentItem(
    items,
    await findUsedContentItemIds(activity.id, activity.userId),
  );
  if (!item) return { poolExhausted: true };

  const questionData = await buildQuestionData(
    activity,
    await loadLastFormat(activity),
    await loadFormatCounts(activity),
    // Termo re-semeado de outra atividade volta num formato que ainda nao errou.
    item.avoidFormats ?? [],
    {
      sectionTitle: doc.title ?? "",
      item,
      level: activity.userLevel,
      userId: activity.userId,
      docId: activity.docId,
    },
    listOtherItemTerms(items, item.id),
    typing,
  );

  if (!questionData) return { poolExhausted: false, question: null };

  await createQuestions(activity, [questionData]);

  await incrementActivityQuestionCount(activity.id, activity.userId);

  return {
    poolExhausted: false,
    question: await findLatestUnansweredQuestion(activity.id),
  };
}

export async function isRoundPoolExhausted(
  activity: Activity,
): Promise<boolean> {
  const sm2 = await findSm2EligibleQuestion(
    activity.id,
    activity.lastQuestionId,
  );
  if (sm2) return false;

  const unanswered = await findNextUnansweredQuestion(
    activity.id,
    activity.lastQuestionId,
  );
  if (unanswered) return false;

  if (
    activity.questionLimit > 0 &&
    activity.questionCount >= activity.questionLimit
  ) {
    return true;
  }

  const doc = await findDocById(activity.docId, activity.userId);
  if (!doc) return true;
  const usedIds = await findUsedContentItemIds(activity.id, activity.userId);
  return !findNextUnusedContentItem(loadContentItems(doc), usedIds);
}

export async function completeRoundZero(
  activity: Pick<
    Activity,
    "id" | "userId" | "intervalMinutes" | "completedAt"
  >,
  today: Date,
  channel: MessageChannel,
  replyToMessageId?: string,
): Promise<void> {
  const { id: activityId, userId, intervalMinutes } = activity;
  // completedAt marca o primeiro fechamento da rodada; lista que ganha termos
  // reabre e fecha de novo, sem repetir o aviso de fim (Product-Rules Secao 2).
  const isFirstCompletion = activity.completedAt === null;
  await updateActivity(activityId, userId, {
    roundCompleted: true,
    waitingUser: false,
    nextMessageAt: new Date(Date.now() + intervalMinutes * 60 * 1000),
    lastQuestionId: null,
    ...(isFirstCompletion ? { completedAt: new Date() } : {}),
  });
  await tryCloseActivityAggregates(activityId, userId);

  await channel.notifyTyping(userId, { replyToMessageId });
  const msg = await buildRoundCompletedSummary(activityId, userId);

  await sendAndSaveMessage({
    channel,
    userId,
    activityId,
    message: msg,
    intent: "practice_complete",
    today,
  });
  if (!isFirstCompletion) return;

  await waitBeforeSend(channel, userId, DEFAULT_MESSAGE_INTERVAL_SEC * 1000, {
    replyToMessageId,
  });
  await sendAndSaveMessage({
    channel,
    userId,
    activityId,
    message: formatFirstRoundEnd(),
    intent: "progress_milestone",
    today,
  });
}
