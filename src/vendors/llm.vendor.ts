import type { SuggestionErrorPattern } from "../core/activity-suggestion";
import {
  generateText,
  ModelMessage,
  NoObjectGeneratedError,
  Output,
} from "ai";
import { z } from "zod";
import { openai } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";
import { extractText } from "unpdf";
import {
  docProcessingSchema,
  DocProcessingResult,
  visionSchema,
  VisionResult,
  sectionQuestionSchema,
  SectionQuestionResult,
  AnswerEvaluationResult,
  imageAnswerEvaluationSchema,
  ImageAnswerEvaluationFields,
  textAnswerEvaluationSchema,
  TextAnswerEvaluationFields,
  topicValidationSchema,
  TopicValidationResult,
  focusContentSchema,
  FocusContentResult,
  activityRequestSchema,
  ActivityRequestResult,
  listValidationSchema,
  ListValidationResult,
  doubtAnswerSchema,
  DoubtAnswerResult,
  activitySummarySchema,
  ActivitySummaryResult,
  activitySuggestionSchema,
  ActivitySuggestionResult,
} from "../lib/llm-schemas";
import { parseJsonWithFallback } from "../lib/json-utils";
import { formatContentItemForPrompt } from "../core/content-data";
import type { ContentItem } from "../types/content-item";
import { llmUsageService } from "../services/llm-usage-service";
import { llmLogService } from "../services/llm-log-service";
import {
  VOICE_PROMPT,
  DOC_EXTRACTION_PROMPT,
  ANSWER_EVALUATION_PROMPT,
  ANSWER_EVALUATION_IMAGE_PROMPT,
  ANSWER_EVALUATION_TIP_PROMPT,
  GEN_VOCABULARY_PROMPT,
  GEN_CONTENT_PROMPT,
  TOPIC_VALIDATION_PROMPT,
  ACTIVITY_REQUEST_PROMPT,
  LIST_VALIDATION_PROMPT,
  OCR_DOCUMENT_PROMPT,
  DOUBT_ANSWER_PROMPT,
  ACTIVITY_SUMMARY_PROMPT,
  ACTIVITY_SUGGESTION_PROMPT,
} from "../lib/prompts";
import { AiProvider, DocSource, Level, QuestionFormat } from "../lib/prisma";
import { getFocusEnumPromptText } from "../core/focus";
import { DOMAINS } from "../lib/constants";

/*
claude-haiku-4-5-20251001 -> US$ 1,00 / US$ 5,00
gpt-4.1 -> $2.00 / $8.00
gpt-4.1-mini -> $0.20 / $1.60
gpt-5-mini -> $0.25 / $2.00
gpt-5.6-luna -> $0.20 / $1.20
*/

const MODEL_ANTHROPIC = String(process.env.ANTHROPIC_MODEL);
const MODEL_OPENAI = String(process.env.OPENAI_MODEL);
const PROVIDER_STANDARD = String(process.env.AI_PROVIDER) as
  | "openai"
  | "anthropic";

// Leitura interna, fora do turno do usuario: modelo barato, sem seguir o
// AI_PROVIDER.
const MODEL_ACTIVITY_SUMMARY = "gpt-5.6-luna";
const MODEL_ACTIVITY_SUGGESTION = MODEL_ACTIVITY_SUMMARY;
// A sugestao e pedida com a pessoa esperando: passou disso, sai sem sugestao.
const ACTIVITY_SUGGESTION_TIMEOUT_MS = 20_000;

// ─── Doc extraction ───────────────────────────────────────────────────────────

const getStandardModel = () => {
  if (PROVIDER_STANDARD === "anthropic") return MODEL_ANTHROPIC;
  return MODEL_OPENAI;
};

const getStandardLanguageModel = () => {
  if (PROVIDER_STANDARD === "anthropic") return anthropic(getStandardModel());
  return openai(getStandardModel());
};

const isReasoningModel = () => {
  const model = getStandardModel();
  return (
    model.startsWith("gpt-5") ||
    model.startsWith("o1") ||
    model.startsWith("o3")
  );
};

export async function generateDocSections(params: {
  rawContent: string;
  docType: string;
  userId: string;
  docId: string;
}): Promise<DocProcessingResult | null> {
  const { rawContent, userId, docId } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: DocProcessingResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  const systemPrompt = DOC_EXTRACTION_PROMPT;
  const userPrompt = `Conteúdo recebido:
{raw_content}`.replace("{raw_content}", rawContent);

  try {
    const llmResult = await generateText({
      model: getStandardLanguageModel(),
      output: Output.object({ schema: docProcessingSchema }),
      ...(isReasoningModel()
        ? {
            providerOptions: {
              openai: { reasoningEffort: "low" },
            },
          }
        : { temperature: 0.2 }),
      system: systemPrompt,
      prompt: userPrompt,
    });
    inputTokens += llmResult.usage?.inputTokens ?? 0;
    outputTokens += llmResult.usage?.outputTokens ?? 0;
    cachedTokens += llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output;
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      try {
        result = docProcessingSchema.parse(
          parseJsonWithFallback(err.text.trim()),
        );
      } catch {
        // structured parse failed after NoObjectGeneratedError
      }
    } else if (err instanceof Error) {
      logError = err.message;
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId,
    usageType: "topic_extraction",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "doc-extraction",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    input: { system: systemPrompt, prompt: userPrompt },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
    docId,
  });

  return result;
}

// ─── Topic validation ─────────────────────────────────────────────────────────

const TOPIC_VALIDATION_ERROR_REASON =
  "Não foi possível usar esse assunto. Escolha outro.";

export async function generateTopicValidation(params: {
  level: Level;
  domain: string;
  topic: string;
  userId: string;
}): Promise<
  | { status: "valid"; subtopics: string[] }
  | { status: "error"; reason: string }
> {
  const { level, domain, topic, userId } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: TopicValidationResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  const systemPrompt = TOPIC_VALIDATION_PROMPT.replace("{level}", level)
    .replace("{domain}", domain)
    .replace("{topic}", topic);
  const userPrompt = `Tema: {topic}`.replace("{topic}", topic);

  try {
    const llmResult = await generateText({
      model: getStandardLanguageModel(),
      output: Output.object({ schema: topicValidationSchema }),
      ...(isReasoningModel()
        ? {
            providerOptions: {
              openai: { reasoningEffort: "low" },
            },
          }
        : { temperature: 0.5 }),
      system: systemPrompt,
      prompt: userPrompt,
    });
    inputTokens += llmResult.usage?.inputTokens ?? 0;
    outputTokens += llmResult.usage?.outputTokens ?? 0;
    cachedTokens += llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output;
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      try {
        result = topicValidationSchema.parse(
          parseJsonWithFallback(err.text.trim()),
        );
      } catch {
        // structured parse failed after NoObjectGeneratedError
      }
    } else if (err instanceof Error) {
      logError = err.message;
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId: null,
    usageType: "topic_validation",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "topic-validation",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    input: { system: systemPrompt, prompt: userPrompt },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
  });

  if (!result || !result.isValid) {
    return { status: "error", reason: TOPIC_VALIDATION_ERROR_REASON };
  }

  return { status: "valid", subtopics: result.subtopics || [] };
}

// ─── Focus content generation ────────────────────────────────────────────────

const FOCUS_CONTENT_ERROR_REASON =
  "Não foi possível usar essa opção. Tente outra.";

export async function generateFocusContent(params: {
  level: Level;
  domain: string;
  topic: string;
  subtopic: string;
  focusKeys: string[];
  userId: string;
  errorPattern?: SuggestionErrorPattern | null;
}): Promise<
  | { status: "content"; data: FocusContentResult }
  | { status: "error"; reason: string }
> {
  const { level, domain, topic, subtopic, focusKeys, userId, errorPattern } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: FocusContentResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  const systemPrompt = GEN_CONTENT_PROMPT.replace("{level}", level)
    .replace("{domain}", domain)
    .replace("{topic}", topic)
    .replace("{subtopic}", subtopic)
    .replace("{focus_enum}", getFocusEnumPromptText())
    .replace("{focus_keys}", focusKeys.join(", "));

  const variation = `Variação: ${Math.floor(Math.random() * 1000)}`;
  const userPrompt = errorPattern
    ? `${variation}\n\nPadrão de erro: ${JSON.stringify(errorPattern)}`
    : variation;

  try {
    const llmResult = await generateText({
      model: getStandardLanguageModel(),
      output: Output.object({ schema: focusContentSchema }),
      ...(isReasoningModel()
        ? {
            providerOptions: {
              openai: { reasoningEffort: "low" },
            },
          }
        : { temperature: 0.5 }),
      system: systemPrompt,
      prompt: userPrompt,
    });
    inputTokens += llmResult.usage?.inputTokens ?? 0;
    outputTokens += llmResult.usage?.outputTokens ?? 0;
    cachedTokens += llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output;
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      try {
        result = focusContentSchema.parse(
          parseJsonWithFallback(err.text.trim()),
        );
      } catch {
        // structured parse failed after NoObjectGeneratedError
      }
    } else if (err instanceof Error) {
      logError = err.message;
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId: null,
    usageType: "practice_generation",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "gen-content",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    input: { system: systemPrompt, prompt: userPrompt },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
  });

  if (!result || !result.isValid) {
    return { status: "error", reason: FOCUS_CONTENT_ERROR_REASON };
  }

  return { status: "content", data: result };
}

// ─── Activity request (modal de nova atividade) ──────────────────────────────

function getDomainEnumPromptText(): string {
  return DOMAINS.map((domain) => `- ${domain.id}: ${domain.label}`).join("\n");
}

export async function generateActivityRequest(params: {
  text: string;
  level: Level;
  domainHint: string;
  userId: string;
}): Promise<ActivityRequestResult | null> {
  const { text, level, domainHint, userId } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: ActivityRequestResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  const systemPrompt = ACTIVITY_REQUEST_PROMPT.replace("{text}", text)
    .replace("{level}", level)
    .replace("{domain_hint}", domainHint)
    .replace("{domain_enum}", getDomainEnumPromptText())
    .replace("{focus_enum}", getFocusEnumPromptText());
  const userPrompt = `Texto: {text}`.replace("{text}", text);

  try {
    const llmResult = await generateText({
      model: getStandardLanguageModel(),
      output: Output.object({ schema: activityRequestSchema }),
      ...(isReasoningModel()
        ? {
            providerOptions: {
              openai: { reasoningEffort: "low" },
            },
          }
        : { temperature: 0.2 }),
      system: systemPrompt,
      prompt: userPrompt,
    });
    inputTokens += llmResult.usage?.inputTokens ?? 0;
    outputTokens += llmResult.usage?.outputTokens ?? 0;
    cachedTokens += llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output;
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      try {
        result = activityRequestSchema.parse(
          parseJsonWithFallback(err.text.trim()),
        );
      } catch {
        // structured parse failed after NoObjectGeneratedError
      }
    } else if (err instanceof Error) {
      logError = err.message;
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId: null,
    usageType: "activity_request",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "activity-request",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    input: { system: systemPrompt, prompt: userPrompt },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
  });

  return result;
}

// ─── List validation (entrada "Minha lista") ─────────────────────────────────

export async function generateListValidation(params: {
  lines: string[];
  userId: string;
  docId?: string | null;
}): Promise<ListValidationResult | null> {
  const { lines, userId, docId = null } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: ListValidationResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  // Replacer em funcao: o texto do usuario pode conter "$&" ou "$1".
  const systemPrompt = LIST_VALIDATION_PROMPT.replace("{lines}", () =>
    lines.join("\n"),
  );
  const userPrompt = "Valide as linhas da lista.";

  try {
    const llmResult = await generateText({
      model: getStandardLanguageModel(),
      output: Output.object({ schema: listValidationSchema }),
      ...(isReasoningModel()
        ? {
            providerOptions: {
              openai: { reasoningEffort: "low" },
            },
          }
        : { temperature: 0.2 }),
      system: systemPrompt,
      prompt: userPrompt,
    });
    inputTokens += llmResult.usage?.inputTokens ?? 0;
    outputTokens += llmResult.usage?.outputTokens ?? 0;
    cachedTokens += llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output;
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      try {
        result = listValidationSchema.parse(
          parseJsonWithFallback(err.text.trim()),
        );
      } catch {
        // structured parse failed after NoObjectGeneratedError
      }
    } else if (err instanceof Error) {
      logError = err.message;
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId,
    usageType: "list_validation",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "list-validation",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    input: { system: systemPrompt, prompt: userPrompt },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
  });

  return result;
}

// ─── Question generation ─────────────────────────────────────────────────────

export async function generateNextQuestion(params: {
  sectionTitle: string;
  item: ContentItem;
  level: Level;
  format: QuestionFormat;
  questionExamples: string;
  questionFocus?: string;
  userId: string;
  docId: string;
  retryContext?: string;
}): Promise<SectionQuestionResult | null> {
  const {
    sectionTitle,
    item,
    level,
    format,
    questionExamples,
    questionFocus,
    userId,
    docId,
    retryContext,
  } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: SectionQuestionResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  const systemPrompt = GEN_VOCABULARY_PROMPT
    .replace("{voice}", VOICE_PROMPT)
    .replace("{question_examples}", questionExamples)
    .replace("{format}", format)
    .replace("{question_focus}", questionFocus ?? "")
    .replace("{level}", level);

  let userPrompt = `Seção: {section_title}
Item do conteúdo:
{section_content}
Nível do inglês: {level}
Variação: {variation_seed}`
    .replace("{section_title}", sectionTitle)
    .replace("{section_content}", formatContentItemForPrompt(item))
    .replace("{level}", level)
    .replace("{variation_seed}", String(Math.floor(Math.random() * 1000)));

  if (retryContext) {
    userPrompt += `\n\nEvite o erro da tentativa anterior que foi rejeitada: ${retryContext}`;
  }

  try {
    const llmResult = await generateText({
      model: getStandardLanguageModel(),
      output: Output.object({ schema: sectionQuestionSchema }),
      system: systemPrompt,
      ...(isReasoningModel()
        ? {
            providerOptions: {
              openai: { reasoningEffort: "low" },
            },
          }
        : { temperature: 0.2 }),
      prompt: userPrompt,
    });
    inputTokens += llmResult.usage?.inputTokens ?? 0;
    outputTokens += llmResult.usage?.outputTokens ?? 0;
    cachedTokens += llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    const parsed = sectionQuestionSchema.parse(
      parseJsonWithFallback(llmResult.text.trim()),
    );
    result = {
      ...parsed,
      questionFormat: format,
      term: item.term,
      meaning: item.meaning,
      termHint: item.hint,
      sourceContent: item.raw,
      contentItemId: item.id,
    };
  } catch (err) {
    if (err instanceof Error) logError = err.message;
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId,
    usageType: "question_extraction",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "gen-vocabulary",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    input: { system: systemPrompt, prompt: userPrompt },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
    docId,
  });

  return result;
}

// ─── Answer evaluation ────────────────────────────────────────────────────────

type EvaluationOutput = AnswerEvaluationResult &
  ImageAnswerEvaluationFields &
  TextAnswerEvaluationFields;

type AnswerEvaluationResultWithProvider = EvaluationOutput & {
  provider: AiProvider;
  model: string;
};

type EvaluationImage = { data: Buffer; mediaType: string };

type EvaluationImageContext = {
  description: string;
  term: string | null;
  meaning: string | null;
};

function formatImageContext({
  description,
  term,
  meaning,
}: EvaluationImageContext): string {
  const sourceItem = [term, meaning && `(${meaning})`]
    .filter(Boolean)
    .join(" ");
  return `\nCena da imagem: ${description}\nItem de origem: ${sourceItem}`;
}

// imageDetail so existe no OpenAI, o Anthropic ignora.
function buildEvaluationInput(
  userPrompt: string,
  image: EvaluationImage | undefined,
): { prompt: string } | { messages: ModelMessage[] } {
  if (!image) return { prompt: userPrompt };
  return {
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: userPrompt },
          {
            type: "image",
            image: image.data,
            mediaType: image.mediaType,
            providerOptions: { openai: { imageDetail: "low" } },
          },
        ],
      },
    ],
  };
}

export async function generateAnswerEvaluation(params: {
  question: string;
  answerKeys: string[];
  userAnswer: string;
  feedbackExamples: string;
  contentOrigin: DocSource;
  questionFormat: string;
  level: Level;
  userId: string;
  docId: string;
  questionFormats: QuestionFormat[];
  image?: EvaluationImage;
  imageContext?: EvaluationImageContext;
}): Promise<AnswerEvaluationResultWithProvider | null> {
  const {
    question,
    answerKeys,
    userAnswer,
    feedbackExamples,
    contentOrigin,
    questionFormat,
    level,
    userId,
    docId,
    image,
    imageContext,
  } = params;
  const evaluationSchema: z.ZodType<EvaluationOutput> = image
    ? imageAnswerEvaluationSchema
    : textAnswerEvaluationSchema;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: AnswerEvaluationResultWithProvider | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  const systemPrompt = (
    image ? ANSWER_EVALUATION_IMAGE_PROMPT : ANSWER_EVALUATION_PROMPT
  )
    .replace("{voice}", VOICE_PROMPT)
    .replace("{tip}", ANSWER_EVALUATION_TIP_PROMPT)
    .replace("{content_origin}", contentOrigin)
    .replace("{feedback_examples}", feedbackExamples);

  let userPrompt = `Pergunta: {question}
Formato: {question_format}
Respostas válidas: {answer_keys}
Nível do inglês: {level}
Resposta do usuário: {user_answer}`
    .replace("{question}", question)
    .replace("{answer_keys}", answerKeys.join(", "))
    .replace("{user_answer}", userAnswer)
    .replace("{level}", level)
    .replace("{question_format}", questionFormat);

  userPrompt += imageContext ? formatImageContext(imageContext) : "";

  try {
    const llmResult = await generateText({
      model: getStandardLanguageModel(),
      system: systemPrompt,
      output: Output.object({ schema: evaluationSchema }),
      ...(isReasoningModel()
        ? {
            providerOptions: {
              openai: { reasoningEffort: "low" },
            },
          }
        : { temperature: 0.3 }),
      ...buildEvaluationInput(userPrompt, image),
    });
    inputTokens += llmResult.usage?.inputTokens ?? 0;
    outputTokens += llmResult.usage?.outputTokens ?? 0;
    cachedTokens += llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = {
      ...(llmResult.output || {}),
      provider: PROVIDER_STANDARD,
      model: getStandardModel(),
    };
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      try {
        result = {
          ...(evaluationSchema.parse(
            parseJsonWithFallback(err.text.trim()),
          ) || {}),
          provider: PROVIDER_STANDARD,
          model: getStandardModel(),
        };
      } catch {
        // structured parse failed after NoObjectGeneratedError
      }
    } else if (err instanceof Error) {
      logError = err.message;
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId,
    usageType: "answer_evaluation",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "answer-evaluation",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    input: {
      system: systemPrompt,
      prompt: userPrompt,
      image: image ? "attached" : undefined,
    },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
    docId,
  });

  return result;
}

// ─── Doubt answer ─────────────────────────────────────────────────────────────

// Uma chamada por mensagem da thread de duvida. entrySource vai no input do
// LlmLog para medir botao "Tirar duvida" contra texto digitado.
export async function generateDoubtAnswer(params: {
  context: string;
  conversation: string;
  doubt: string;
  entrySource: "button" | "typed";
  userId: string;
  docId: string;
  questionId: string;
}): Promise<DoubtAnswerResult | null> {
  const { context, conversation, doubt, entrySource, userId, docId, questionId } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: DoubtAnswerResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  const systemPrompt = DOUBT_ANSWER_PROMPT.replace("{voice}", () => VOICE_PROMPT)
    .replace("{context}", () => context)
    .replace("{conversation}", () => conversation);
  const userPrompt = doubt;

  try {
    const llmResult = await generateText({
      model: getStandardLanguageModel(),
      system: systemPrompt,
      output: Output.object({ schema: doubtAnswerSchema }),
      ...(isReasoningModel()
        ? { providerOptions: { openai: { reasoningEffort: "low" } } }
        : { temperature: 0.3 }),
      prompt: userPrompt,
    });
    inputTokens += llmResult.usage?.inputTokens ?? 0;
    outputTokens += llmResult.usage?.outputTokens ?? 0;
    cachedTokens += llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output ?? null;
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      try {
        result = doubtAnswerSchema.parse(parseJsonWithFallback(err.text.trim()));
      } catch (parseErr) {
        logError = parseErr instanceof Error ? parseErr.message : String(parseErr);
      }
    } else if (err instanceof Error) {
      logError = err.message;
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId,
    usageType: "doubt_answer",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "doubt-answer",
    provider: PROVIDER_STANDARD,
    model: getStandardModel(),
    input: { system: systemPrompt, prompt: userPrompt, entrySource },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
    docId,
    questionId,
  });

  return result;
}

// ─── PDF extraction ───────────────────────────────────────────────────────────

// ─── Activity summary ─────────────────────────────────────────────────────────

export type ActivitySummaryGeneration = {
  result: ActivitySummaryResult | null;
  rawOutput: string | null;
  model: string;
  error: string | null;
};

export async function generateActivitySummary(params: {
  input: string;
  userId: string;
  docId: string;
}): Promise<ActivitySummaryGeneration> {
  const { input, userId, docId } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: ActivitySummaryResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  try {
    const llmResult = await generateText({
      model: openai(MODEL_ACTIVITY_SUMMARY),
      system: ACTIVITY_SUMMARY_PROMPT,
      output: Output.object({ schema: activitySummarySchema }),
      providerOptions: { openai: { reasoningEffort: "low" } },
      prompt: input,
    });
    inputTokens = llmResult.usage?.inputTokens ?? 0;
    outputTokens = llmResult.usage?.outputTokens ?? 0;
    cachedTokens = llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output ?? null;
  } catch (err) {
    logError = err instanceof Error ? err.message : String(err);
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      const parsed = activitySummarySchema.safeParse(
        parseJsonWithFallback(err.text.trim()),
      );
      if (parsed.success) {
        result = parsed.data;
        logError = null;
      }
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId,
    usageType: "activity_summary",
    provider: "openai",
    model: MODEL_ACTIVITY_SUMMARY,
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "activity-summary",
    provider: "openai",
    model: MODEL_ACTIVITY_SUMMARY,
    input: { system: ACTIVITY_SUMMARY_PROMPT, prompt: input },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
    docId,
  });

  return { result, rawOutput, model: MODEL_ACTIVITY_SUMMARY, error: logError };
}

// ─── Activity suggestion ──────────────────────────────────────────────────────

export type ActivitySuggestionGeneration = {
  result: ActivitySuggestionResult | null;
  rawOutput: string | null;
  model: string;
  error: string | null;
};

export async function generateActivitySuggestion(params: {
  input: string;
  userId: string;
  docId: string;
}): Promise<ActivitySuggestionGeneration> {
  const { input, userId, docId } = params;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: ActivitySuggestionResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  try {
    const llmResult = await generateText({
      model: openai(MODEL_ACTIVITY_SUGGESTION),
      system: ACTIVITY_SUGGESTION_PROMPT,
      output: Output.object({ schema: activitySuggestionSchema }),
      providerOptions: { openai: { reasoningEffort: "low" } },
      prompt: input,
      abortSignal: AbortSignal.timeout(ACTIVITY_SUGGESTION_TIMEOUT_MS),
    });
    inputTokens = llmResult.usage?.inputTokens ?? 0;
    outputTokens = llmResult.usage?.outputTokens ?? 0;
    cachedTokens = llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output ?? null;
  } catch (err) {
    logError = err instanceof Error ? err.message : String(err);
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      const parsed = activitySuggestionSchema.safeParse(
        parseJsonWithFallback(err.text.trim()),
      );
      if (parsed.success) {
        result = parsed.data;
        logError = null;
      }
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId,
    usageType: "activity_suggestion",
    provider: "openai",
    model: MODEL_ACTIVITY_SUGGESTION,
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "activity-suggestion",
    provider: "openai",
    model: MODEL_ACTIVITY_SUGGESTION,
    input: { system: ACTIVITY_SUGGESTION_PROMPT, prompt: input },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
    docId,
  });

  return { result, rawOutput, model: MODEL_ACTIVITY_SUGGESTION, error: logError };
}

export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  const { text } = await extractText(new Uint8Array(buffer));
  return Array.isArray(text) ? text.join("\n") : text;
}

// ─── Image transcription ──────────────────────────────────────────────────────

export async function extractTextFromImage(
  buffer: Buffer,
  userId: string,
): Promise<VisionResult> {
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedTokens = 0;
  let result: VisionResult | null = null;
  let rawOutput: string | null = null;
  let logError: string | null = null;
  const startTime = Date.now();

  try {
    const llmResult = await generateText({
      model: openai("gpt-4o-mini"),
      output: Output.object({ schema: visionSchema }),
      messages: [
        {
          role: "user",
          content: [
            { type: "image", image: buffer },
            { type: "text", text: OCR_DOCUMENT_PROMPT },
          ],
        },
      ],
    });
    inputTokens = llmResult.usage?.inputTokens ?? 0;
    outputTokens = llmResult.usage?.outputTokens ?? 0;
    cachedTokens = llmResult.usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    rawOutput = llmResult.text ?? null;
    result = llmResult.output as VisionResult;
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err) && err.text) {
      rawOutput = err.text;
      try {
        result = visionSchema.parse(parseJsonWithFallback(err.text.trim()));
      } catch {
        // structured parse failed after NoObjectGeneratedError
      }
    } else if (err instanceof Error) {
      logError = err.message;
    }
  }

  const durationMs = Date.now() - startTime;

  await llmUsageService.registerUsage({
    userId,
    docId: null,
    usageType: "ocr",
    provider: "openai",
    model: "gpt-4o-mini",
    inputTokens,
    outputTokens,
    cachedTokens,
  });

  await llmLogService.registerLog({
    stage: "ocr",
    provider: "openai",
    model: "gpt-4o-mini",
    input: { prompt: OCR_DOCUMENT_PROMPT },
    output: rawOutput,
    parsedOutput: result,
    success: result !== null,
    error: logError,
    inputTokens,
    outputTokens,
    cachedTokens,
    durationMs,
    userId,
  });

  if (!result) {
    result = {
      status: "unreadable",
      transcription_type: "",
      content: "",
      status_message: logError ?? "Falha ao processar a imagem.",
    };
  }
  return result;
}
