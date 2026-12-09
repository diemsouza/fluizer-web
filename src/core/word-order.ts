import { shuffle } from "lodash";
import type {
  AnswerEvaluationResult,
  ImageAnswerEvaluationFields,
  TextAnswerEvaluationFields,
} from "../lib/llm-schemas";
import type {
  FormattedMessage,
  FormattedMessageButton,
} from "../types/out-message";
import { isTermInAnswer, toComparable } from "./eval-tip";

export const WORD_ORDER_MIN_PIECES = 3;
export const WORD_ORDER_MAX_PIECES = 8;
export const WORD_ORDER_MAX_DISTRACTORS = 2;
const SHUFFLE_ATTEMPTS = 10;
const INFLECTION_SUFFIXES = ["'s", "ing", "ed", "es", "s", "d"];
const MIN_STEM_LENGTH = 3;

export type WordOrderIneligibleReason =
  | "missing_sentence"
  | "too_few_pieces"
  | "too_many_pieces"
  | "missing_term";

// Pontuacao fica colada na palavra: a peca e o que esta entre espacos.
export function splitWordOrderPieces(sentence: string): string[] {
  return sentence.trim().split(/\s+/).filter(Boolean);
}

export function findWordOrderIneligibility(params: {
  sentence: string | undefined;
  translation: string;
  terms: string[];
}): WordOrderIneligibleReason | null {
  if (!params.sentence?.trim() || !params.translation.trim()) {
    return "missing_sentence";
  }
  const pieces = splitWordOrderPieces(params.sentence);
  if (pieces.length < WORD_ORDER_MIN_PIECES) return "too_few_pieces";
  if (pieces.length > WORD_ORDER_MAX_PIECES) return "too_many_pieces";
  const sentence = params.sentence;
  const hasTerm = params.terms.some((term) => isTermInAnswer(term, sentence));
  return hasTerm ? null : "missing_term";
}

function isSameOrder(pieces: string[], sentence: string): boolean {
  return toComparable(pieces.join(" ")) === toComparable(sentence);
}

// Embaralha ate sair de uma ordem que ja seria a resposta (as pecas da frase,
// na ordem, logo no inicio). Pecas todas iguais nao tem outra ordem: devolve a
// ultima tentativa.
export function shuffleWordOrderPieces(
  sentencePieces: string[],
  distractors: string[] = [],
): string[] {
  const all = [...sentencePieces, ...distractors];
  const sentence = sentencePieces.join(" ");
  const startsWithAnswer = (pieces: string[]): boolean =>
    isSameOrder(pieces.slice(0, sentencePieces.length), sentence);
  let shuffled = shuffle(all);
  for (let i = 1; i < SHUFFLE_ATTEMPTS; i++) {
    if (!startsWithAnswer(shuffled)) break;
    shuffled = shuffle(all);
  }
  return shuffled;
}

// A palavra e as bases que sobram tirando um sufixo de flexao: duas palavras
// com alguma forma em comum sao variacao obvia uma da outra (need/needs,
// bus/buses, wait/waiting).
function toWordForms(word: string): string[] {
  const lower = word.toLowerCase().replace(/[^a-z']/g, "");
  const bases = INFLECTION_SUFFIXES.filter((suffix) => lower.endsWith(suffix))
    .map((suffix) => lower.slice(0, -suffix.length))
    .filter((base) => base.length >= MIN_STEM_LENGTH);
  return [lower.replace(/'/g, ""), ...bases];
}

function toDistractorPiece(candidate: string): string | null {
  const piece = candidate.trim();
  if (!/^[A-Za-z]+$/.test(piece)) return null;
  return piece === "I" ? piece : piece.toLowerCase();
}

// Distratora e uma palavra solta, sem pontuacao nem maiuscula que a denuncie,
// fora da frase e sem ser variacao obvia de uma palavra dela (plural, -ed,
// -ing, possessivo). Candidatas na ordem recebida: material primeiro, modelo
// depois.
export function pickWordOrderDistractors(params: {
  sentence: string;
  excluded: string[];
  candidates: string[];
  max?: number;
}): string[] {
  const max = params.max ?? WORD_ORDER_MAX_DISTRACTORS;
  const blocked = new Set(
    [params.sentence, ...params.excluded]
      .flatMap(splitWordOrderPieces)
      .flatMap(toWordForms),
  );
  const picked: string[] = [];
  for (const candidate of params.candidates) {
    if (picked.length >= max) break;
    const piece = toDistractorPiece(candidate);
    if (!piece) continue;
    const forms = toWordForms(piece);
    if (forms.some((form) => blocked.has(form))) continue;
    forms.forEach((form) => blocked.add(form));
    picked.push(piece);
  }
  return picked;
}

export function isWordOrderAnswerRight(
  answer: string,
  sentence: string,
): boolean {
  return toComparable(answer) === toComparable(sentence);
}

// Mesmo formato da avaliacao do LLM, sem provider nem modelo. Usado pelas
// avaliacoes sem LLM (montar a frase e ouvir e escolher).
export type DeterministicEvaluation = AnswerEvaluationResult &
  ImageAnswerEvaluationFields &
  TextAnswerEvaluationFields & { provider: null; model: null };

// Sem LLM: so acerto ou erro, nunca parcial nem dica. O feedback e a frase
// certa em EN, com a frase em PT como traducao.
export function evaluateWordOrder(params: {
  answer: string;
  sentence: string;
  translation: string;
  isUserUnknown: boolean;
}): DeterministicEvaluation {
  const isRight =
    !params.isUserUnknown &&
    isWordOrderAnswerRight(params.answer, params.sentence);
  return {
    status: isRight ? "right" : "wrong",
    feedback_text: params.sentence,
    feedback_translation: params.translation,
    right_answer: params.sentence,
    user_unknown: params.isUserUnknown,
    answer_language: "en",
    eval_tip_class: "none",
    eval_tip: null,
    provider: null,
    model: null,
  };
}

// Liga cada palavra da resposta a uma peca ainda livre com o mesmo texto.
// Pecas podem sobrar (distratoras, resposta incompleta). Resposta digitada com
// palavra fora das pecas ou vazia nao vira ordem: o card trava sem mostrar a
// montagem.
export function resolveWordOrderIds(
  buttons: FormattedMessageButton[],
  answerText: string,
): string[] | null {
  const words = splitWordOrderPieces(answerText).map(toComparable);
  if (words.length === 0 || words.length > buttons.length) return null;
  const free = buttons.map((b) => ({ id: b.id, key: toComparable(b.label) }));
  const ids: string[] = [];
  for (const word of words) {
    const index = free.findIndex((piece) => piece.key === word);
    if (index === -1) return null;
    ids.push(free[index].id);
    free.splice(index, 1);
  }
  return ids;
}

export function buildAnsweredWordOrder(
  interactive: NonNullable<FormattedMessage["interactive"]>,
  orderedIds: string[] | null,
): NonNullable<FormattedMessage["interactive"]> {
  return {
    ...interactive,
    disabled: true,
    ...(orderedIds ? { orderedIds } : {}),
  };
}
