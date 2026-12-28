import z from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { QuestionFormat } from "./prisma";

export const schemaToJson = (schema: z.ZodType<any>) => {
  const { $schema, additionalProperties, ...cleanSchema } = zodToJsonSchema(
    schema,
  ) as any;
  return cleanSchema?.properties;
};

export const schemaToJsonLite = (schema: z.ZodType<any>): any => {
  if (schema instanceof z.ZodString) return "";
  if (schema instanceof z.ZodBoolean) return false;
  if (schema instanceof z.ZodNumber) return 0;
  if (schema instanceof z.ZodNull) return null;

  if (schema instanceof z.ZodNullable) {
    return schemaToJsonLite(schema.unwrap());
  }

  if (schema instanceof z.ZodObject) {
    const shape = schema.shape;
    return Object.fromEntries(
      Object.entries(shape).map(([key, value]) => [
        key,
        schemaToJsonLite(value as z.ZodType<any>),
      ]),
    );
  }

  if (
    schema instanceof z.ZodUnion ||
    schema instanceof z.ZodDiscriminatedUnion
  ) {
    return schemaToJsonLite((schema.options as z.ZodType<any>[])[0]);
  }

  return null;
};

export const visionSchema = z.object({
  status: z.enum(["ok", "blocked", "unreadable"]),
  transcription_type: z.enum(["text", "description", ""]),
  content: z.string(),
  status_message: z.string(),
});

export type VisionResult = z.infer<typeof visionSchema>;

export const contentItemOutputSchema = z.object({
  term: z.string(),
  meaning: z.string(),
  termVariants: z.array(z.string()),
  meaningVariants: z.array(z.string()),
  hint: z.string().nullable(),
});

// So o material enviado tem trecho de origem; no conteudo gerado a IA e a fonte.
const extractedContentItemOutputSchema = contentItemOutputSchema.extend({
  raw: z.string().nullable(),
});

export const docProcessingSchema = z.object({
  title: z.string(),
  level: z.enum(["basic", "intermediate", "advanced"]),
  isValid: z.boolean(),
  invalidReason: z.string().nullable(),
  items: z.array(extractedContentItemOutputSchema),
});

export type DocProcessingResult = z.infer<typeof docProcessingSchema>;

export const topicValidationSchema = z.object({
  isValid: z.boolean(),
  invalidReason: z.string().nullable(),
  subtopics: z.array(z.string()),
});

export type TopicValidationResult = z.infer<typeof topicValidationSchema>;

export const focusContentSchema = z.object({
  isValid: z.boolean(),
  invalidReason: z.string().nullable(),
  title: z.string(),
  level: z.enum(["basic", "intermediate", "advanced"]),
  items: z.array(contentItemOutputSchema),
  // Vazia na criacao normal: so a sugestao leva um padrao de erro.
  patternItems: z.array(contentItemOutputSchema),
});

export type FocusContentResult = z.infer<typeof focusContentSchema>;

export const activityRequestSchema = z.object({
  isAllowed: z.boolean(),
  isSufficient: z.boolean(),
  missingHint: z.string().nullable(),
  examples: z.array(z.string()),
  domainKey: z.string().nullable(),
  topic: z.string().nullable(),
  levelFromText: z.enum(["basic", "intermediate", "advanced"]).nullable(),
  focusKeysFromText: z.array(z.string()),
});

export type ActivityRequestResult = z.infer<typeof activityRequestSchema>;

export const listValidationSchema = z.object({
  items: z.array(
    contentItemOutputSchema.extend({
      raw: z.string(),
    }),
  ),
  discarded: z.array(
    z.object({
      raw: z.string(),
      reason: z.string(),
    }),
  ),
});

export type ListValidationResult = z.infer<typeof listValidationSchema>;

export const sectionQuestionSchema = z.object({
  question: z.string(),
  answerKeys: z.array(z.string()),
  questionFormat: z.string().nullable(),
  questionOptions: z.array(z.string()),
  warning: z.string().nullable(),
  imageable: z.boolean().nullable(),
  imageableReason: z.string().nullable(),
  questionImageDescription: z.string().nullable(),
  questionAudioText: z.string().nullable(),
});

// term, meaning, termHint e sourceContent vem do item do conteudo, nunca do LLM.
export type SectionQuestionResult = z.infer<typeof sectionQuestionSchema> & {
  term: string | null;
  termHint: string | null;
  meaning: string | null;
  sourceContent: string | null;
  contentItemId: string | null;
};

export const sectionQuestionsSchema = z.object({
  questions: z.array(sectionQuestionSchema),
});

export const answerEvaluationSchema = z.object({
  status: z.enum(["right", "partial", "wrong"]),
  feedback_text: z.string(),
  feedback_translation: z.string(),
  right_answer: z.string().nullable(),
  user_unknown: z.boolean().nullable(),
  answer_language: z.enum(["en", "pt", "other", "unclear"]),
  eval_tip_class: z.enum([
    "calque",
    "near_synonym",
    "structure",
    "collocation",
    "literal_idiom",
    "register",
    "alternative",
    "homophone",
    "connected_speech",
    "word_form",
    "lookalike",
    "spelling",
    "none",
  ]),
  eval_tip: z.string().nullable(),
});

export type AnswerEvaluationResult = z.infer<typeof answerEvaluationSchema>;

export const doubtAnswerSchema = z.object({
  answer: z.string(),
});

export type DoubtAnswerResult = z.infer<typeof doubtAnswerSchema>;

export const imageAnswerEvaluationSchema = answerEvaluationSchema.extend({
  image_mismatch: z.boolean().nullable(),
  image_mismatch_reason: z.string().nullable(),
});

export const textAnswerEvaluationSchema = answerEvaluationSchema.extend({
  question_mismatch: z.boolean().nullable(),
  question_mismatch_reason: z.string().nullable(),
});

export type TextAnswerEvaluationFields = Partial<
  Pick<
    z.infer<typeof textAnswerEvaluationSchema>,
    "question_mismatch" | "question_mismatch_reason"
  >
>;

export type ImageAnswerEvaluationFields = Partial<
  Pick<
    z.infer<typeof imageAnswerEvaluationSchema>,
    "image_mismatch" | "image_mismatch_reason"
  >
>;

export const SUMMARY_ERROR_CLASSES = [
  "calque",
  "near_synonym",
  "structure",
  "collocation",
  "literal_idiom",
  "register",
  "homophone",
  "connected_speech",
  "word_form",
  "lookalike",
  "unknown_term",
  "undetermined",
] as const;

// Sem .max nas listas: passar do teto corta em resolveActivitySummary em vez de
// derrubar a chamada inteira.
export const activitySummarySchema = z.object({
  strengths: z.array(
    z.object({
      skill: z.enum([
        "recognition",
        "production",
        "sentence_building",
        "listening",
      ]),
      lines: z.array(z.number()),
    }),
  ),
  gaps: z.array(
    z.object({
      errorClass: z.enum(SUMMARY_ERROR_CLASSES),
      lines: z.array(z.number()),
    }),
  ),
  reviewLines: z.array(z.number()),
  formatReadings: z.array(
    z.object({
      strongerFormat: z.nativeEnum(QuestionFormat),
      weakerFormat: z.nativeEnum(QuestionFormat),
      meaning: z.enum([
        "recognizes_not_produces",
        "reads_not_hears",
        "knows_words_not_order",
        "other",
      ]),
      signal: z.enum(["real_gap", "small_sample"]),
    }),
  ),
});

export type ActivitySummaryResult = z.infer<typeof activitySummarySchema>;
export type SummarySkill = ActivitySummaryResult["strengths"][number]["skill"];
export type SummaryErrorClass =
  ActivitySummaryResult["gaps"][number]["errorClass"];
export type SummaryFormatMeaning =
  ActivitySummaryResult["formatReadings"][number]["meaning"];
export type SummaryFormatSignal =
  ActivitySummaryResult["formatReadings"][number]["signal"];

// Sem .max: os tetos sao aplicados em resolveSuggestionDraft.
export const activitySuggestionSchema = z.object({
  domainKey: z.string().nullable(),
  topic: z.string(),
  focusKeys: z.array(z.string()),
  reseedIndexes: z.array(z.number()),
  // description livre: o padrao pode ser qualquer confusao que se repita.
  errorPattern: z
    .object({ description: z.string(), exampleIndexes: z.array(z.number()) })
    .nullable(),
});

export type ActivitySuggestionResult = z.infer<typeof activitySuggestionSchema>;
