import { readFileSync } from "fs";
import { join } from "path";

function read(file: string): string {
  return readFileSync(join(process.cwd(), "prompts", file), "utf-8").trim();
}

export const VOICE_PROMPT = read("voice.md");
export const DOC_EXTRACTION_PROMPT = read("doc-extraction.md");
export const GEN_CONTENT_PROMPT = read("gen-content.md");
export const TOPIC_VALIDATION_PROMPT = read("topic-validation.md");
export const ACTIVITY_REQUEST_PROMPT = read("activity-request.md");
export const LIST_VALIDATION_PROMPT = read("list-validation.md");

export const GEN_VOCABULARY_PROMPT = read("gen-vocabulary.md");

export const ANSWER_EVALUATION_PROMPT = read("answer-evaluation.md");
export const ANSWER_EVALUATION_IMAGE_PROMPT = read("answer-evaluation-image.md");
export const ANSWER_EVALUATION_TIP_PROMPT = read("answer-evaluation-tip.md");

export const DOUBT_ANSWER_PROMPT = read("doubt-answer.md");

export const ACTIVITY_SUMMARY_PROMPT = read("activity-summary.md");

export const ACTIVITY_SUGGESTION_PROMPT = read("activity-suggestion.md");

export const OCR_DOCUMENT_PROMPT = read("ocr-document.md");

export const QUESTION_IMAGE_STYLE_PROMPT = read("question-image.md");
