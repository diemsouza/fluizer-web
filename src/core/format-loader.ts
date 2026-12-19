import { readFileSync } from "node:fs";
import { join } from "node:path";
import { shuffle } from "lodash";
import { Level, QuestionFormat } from "../lib/prisma";
import {
  AUDIO_QUESTION_FORMATS,
  IMAGE_QUESTION_FORMATS,
} from "../lib/constants";
import { SectionQuestionResult } from "../lib/llm-schemas";
import { sanitizeText } from "../lib/utils";
import { RetryContext } from "../types/retry-context";
import { CreateQuestionData } from "../repo/questions.repo";

const FORMAT_FILES: Record<QuestionFormat, string> = {
  [QuestionFormat.gap_fill]: read("gap_fill.md"),
  [QuestionFormat.recall]: read("recall.md"),
  [QuestionFormat.recall_inverted]: read("recall_inverted.md"),
  [QuestionFormat.scenario]: read("scenario.md"),
  [QuestionFormat.choice]: read("choice.md"),
  [QuestionFormat.open_text]: read("open_text.md"),
  [QuestionFormat.open_question]: read("open_question.md"),
  [QuestionFormat.image_recognition]: read("image_recognition.md"),
  [QuestionFormat.audio_transcription]: read("audio_transcription.md"),
  [QuestionFormat.audio_translation]: read("audio_translation.md"),
  [QuestionFormat.image_transcription]: read("image_transcription.md"),
  [QuestionFormat.word_order]: read("word_order.md"),
  [QuestionFormat.audio_word_order]: read("audio_word_order.md"),
  [QuestionFormat.audio_choice]: read("audio_choice.md"),
};

function read(file: string): string {
  return readFileSync(
    join(process.cwd(), "prompts", "examples", file),
    "utf-8",
  ).trim();
}

function extractSection(
  content: string,
  level: Level,
  section: "question" | "feedback",
): string {
  const levelHeader = `## ${level.toUpperCase()}`;
  const sectionHeader = `### ${section}`;

  const levelStart = content.indexOf(levelHeader);
  if (levelStart === -1) {
    throw new Error(`Level "${level}" not found`);
  }

  const afterLevel = levelStart + levelHeader.length;
  const nextLevel = content.indexOf("\n## ", afterLevel);
  const levelBlock = content.slice(
    afterLevel,
    nextLevel === -1 ? undefined : nextLevel,
  );

  const sectionStart = levelBlock.indexOf(sectionHeader);
  if (sectionStart === -1) {
    throw new Error(`Section "${section}" not found in level "${level}"`);
  }

  const afterSection = sectionStart + sectionHeader.length;
  const nextSection = levelBlock.indexOf("\n### ", afterSection);
  return levelBlock
    .slice(afterSection, nextSection === -1 ? undefined : nextSection)
    .trim();
}

function buildBlock(
  format: QuestionFormat,
  level: Level,
  section: "question" | "feedback",
): string {
  return `${format}:\n${extractSection(FORMAT_FILES[format], level, section)}`;
}

export function getQuestionExamples(
  formats: QuestionFormat[],
  level: Level,
): string {
  return formats.map((f) => buildBlock(f, level, "question")).join("\n\n");
}

export function getFeedbackExamples(
  formats: QuestionFormat[],
  level: Level,
): string {
  return formats.map((f) => buildBlock(f, level, "feedback")).join("\n\n");
}

function stripQuoted(text: string): string {
  // remove trechos entre aspas (retas ou tipográficas) antes de contar "?"
  return text.replace(/["“”][^"“”]*["“”]/g, "");
}

function looksLikeManyQuestion(question: string): boolean {
  const stripped = stripQuoted(question);
  const marks = (stripped.match(/\?/g) || []).length;
  return marks > 2;
}

// Aceita parênteses retos "()" e tipográficos "（）", com pelo menos
// um caractere alfanumérico dentro (evita falso positivo em "(...)"
// vazio ou pontuação solta).
const PARENTHESIZED_TERM_RE = /[\(（][^()\)）]*[a-zA-Z0-9À-ÿ][^()\)）]*[\)）]/;

function missingParenthesizedTerm(question: string): boolean {
  return !PARENTHESIZED_TERM_RE.test(question);
}

const NESTED_PARENTHESIS_RE = /[\(（][^()（）]*[\(（]/;

const TRAILING_PUNCTUATION_RE = /^[\s.!?…,;:"'”»]*$/;

function hasTextAfterParenthesis(question: string): boolean {
  const lastClose = Math.max(
    question.lastIndexOf(")"),
    question.lastIndexOf("）"),
  );
  return !TRAILING_PUNCTUATION_RE.test(question.slice(lastClose + 1));
}

export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, ""); // remove acentos
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Verifica se algum item de answerKeys aparece de forma literal na pergunta,
// como palavra ou expressão inteira (não como substring de outra palavra).
function containsAnswerInQuestion(
  question: string,
  term: string,
  answerKeys: string[],
): string | undefined {
  const normalizedTerm = normalizeForMatch(term.trim());
  const normalizedQuestion = normalizeForMatch(question);

  for (const answer of answerKeys) {
    const trimmed = answer.trim();
    if (!trimmed) continue;

    const normalizedAnswer = normalizeForMatch(trimmed);

    // term (PT) e answer (EN) são a mesma palavra depois de normalizar.
    // é cognato (vídeo/video, hotel/hotel), pula esse answerKey.
    if (normalizedAnswer === normalizedTerm) {
      continue;
    }

    const pattern = new RegExp(
      `(?<![a-z0-9À-ÿ])${escapeRegExp(normalizedAnswer)}(?![a-z0-9À-ÿ])`,
      "i",
    );

    if (pattern.test(normalizedQuestion)) {
      return trimmed;
    }
  }

  return undefined;
}

// Verifica quantos itens de answerKeys aparecem literalmente na pergunta.
// Só o primeiro deveria aparecer (quando aparecer), nunca mais de um.
function countAnswerKeysInQuestion(
  question: string,
  answerKeys: string[],
): string[] {
  const normalizedQuestion = normalizeForMatch(question);
  const matches: string[] = [];

  for (const answer of answerKeys) {
    const trimmed = answer.trim();
    if (!trimmed) continue;

    const normalizedAnswer = normalizeForMatch(trimmed);
    const pattern = new RegExp(
      `(?<![a-z0-9À-ÿ])${escapeRegExp(normalizedAnswer)}(?![a-z0-9À-ÿ])`,
      "i",
    );

    if (pattern.test(normalizedQuestion)) {
      matches.push(trimmed);
    }
  }

  return matches;
}

function overflowMaxWords(limit: number, question: string) {
  const situationOnly = question
    .replace(/\([^)]*\)/g, "")
    .slice(0, question.lastIndexOf(".") + 1 || question.length)
    .trim();

  const situationWordCount = situationOnly.split(/\s+/).filter(Boolean).length;

  return situationWordCount > limit;
}

export function validateGeneratedQuestion(
  question: SectionQuestionResult,
): string | undefined {
  if (question.warning) {
    console.warn(`[validateGeneratedQuestion] ${question.warning}`);
    return question.warning;
  }

  const format = question.questionFormat as QuestionFormat;
  const isQuestionTextOptional =
    IMAGE_QUESTION_FORMATS.includes(format) ||
    AUDIO_QUESTION_FORMATS.includes(format);
  if (!question.question.trim() && !isQuestionTextOptional) {
    const warning = `Pergunta descartada por vir sem enunciado: formato ${question.questionFormat} A: ${question.answerKeys}`;
    console.warn(`[validateGeneratedQuestion] ${warning}`);
    return warning;
  }

  if (looksLikeManyQuestion(question.question)) {
    const warning = `Pergunta descartada por parecer conter mais de uma pergunta: Q: ${question.question} A: ${question.answerKeys}`;
    console.warn(`[validateGeneratedQuestion] ${warning}`);
    return warning;
  }

  if (NESTED_PARENTHESIS_RE.test(question.question)) {
    const warning = `Pergunta descartada por ter parêntese dentro de parêntese, o parêntese traz só a tradução, sem a distinção: Q: ${question.question} A: ${question.answerKeys}`;
    console.warn(`[validateGeneratedQuestion] ${warning}`);
    return warning;
  }

  if (
    question.questionFormat === "scenario" &&
    missingParenthesizedTerm(question.question)
  ) {
    const warning = `Pergunta de cenário descartada por não trazer o termo entre parênteses: Q: ${question.question} A: ${question.answerKeys}`;
    console.warn(`[validateGeneratedQuestion] ${warning}`);
    return warning;
  }

  if (
    question.questionFormat === "scenario" &&
    hasTextAfterParenthesis(question.question)
  ) {
    const warning = `Pergunta de cenário descartada por ter texto depois do parêntese, o parêntese deve ser o último elemento da situação: Q: ${question.question} A: ${question.answerKeys}`;
    console.warn(`[validateGeneratedQuestion] ${warning}`);
    return warning;
  }

  const leakedAnswer = containsAnswerInQuestion(
    question.question,
    question.term ?? "",
    question.answerKeys,
  );

  if (leakedAnswer) {
    const warning = `Pergunta descartada por conter a resposta no próprio enunciado ("${leakedAnswer}"): Q: ${question.question} A: ${question.answerKeys}`;
    console.warn(`[validateGeneratedQuestion] ${warning}`);
    return warning;
  }

  if (question.termHint) {
    const leakedAnswerInHint = containsAnswerInQuestion(
      question.termHint,
      question.term ?? "",
      question.answerKeys,
    );
    if (leakedAnswerInHint) {
      const warning = `Pergunta descartada por conter a resposta no termHint ("${leakedAnswerInHint}"): Q: ${question.question} A: ${question.answerKeys} Hint: ${question.termHint}`;
      console.warn(`[validateGeneratedQuestion] ${warning}`);
      return warning;
    }
  }

  const matchedAnswerKeys = countAnswerKeysInQuestion(
    question.question,
    question.answerKeys,
  );

  if (matchedAnswerKeys.length > 1) {
    const warning = `Pergunta descartada por referenciar mais de um answerKey ("${matchedAnswerKeys.join(
      '", "',
    )}"): Q: ${question.question} A: ${question.answerKeys}`;
    console.warn(`[validateGeneratedQuestion] ${warning}`);
    return warning;
  }

  const maxWords = 15; // Limite de palavras para perguntas de cenário
  if (
    question.questionFormat === "scenario" &&
    overflowMaxWords(maxWords, question.question)
  ) {
    const warning = `Pergunta descartada por estourar o limite de ${maxWords} palavras da situação, desconsiderando termo em parênteses e pergunta final. Q: ${question.question}`;
    console.warn(`[validateGeneratedQuestion] ${warning}`);
    return warning;
  }

  return undefined;
}

const FORMATS_WITH_OPTIONS: QuestionFormat[] = [
  QuestionFormat.choice,
  QuestionFormat.image_recognition,
  QuestionFormat.audio_choice,
];

export function sanitizeQuestionData(
  data: SectionQuestionResult,
): CreateQuestionData {
  // sanitize termHint to remove leading/trailing non-alphanumeric characters
  const termHing = data.termHint
    ? sanitizeText(
        data.termHint.replace(/^[^a-zA-Z0-9À-ÿ]+|[^a-zA-Z0-9À-ÿ]+$/g, ""),
      )
    : undefined;
  return {
    question: sanitizeText(data.question),
    answerKeys: data.answerKeys.map((k) => sanitizeText(k)),
    questionFormat: data.questionFormat as QuestionFormat,
    questionOptions: FORMATS_WITH_OPTIONS.includes(
      data.questionFormat as QuestionFormat,
    )
      ? shuffle(data.questionOptions.map((o) => sanitizeText(o)))
      : [],
    term: data.term ? sanitizeText(data.term) : undefined,
    termHint: termHing,
    meaning: data.meaning ? sanitizeText(data.meaning) : undefined,
    sourceContent: data.sourceContent
      ? sanitizeText(data.sourceContent)
      : undefined,
    contentItemId: data.contentItemId ?? undefined,
  };
}
