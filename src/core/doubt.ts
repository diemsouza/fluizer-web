import { AUDIO_QUESTION_FORMATS, DOUBT_DAILY_MAX, DOUBT_THREAD_MAX, IMAGE_QUESTION_FORMATS } from "../lib/constants";
import type { Level, QuestionFormat } from "../lib/prisma";

export const DOUBT_USER_INTENT = "practice_doubt";
export const DOUBT_INTRO_INTENT = "practice_doubt_intro";
export const DOUBT_ANSWER_INTENT = "practice_doubt_answer";
export const DOUBT_LAST_INTENT = "practice_doubt_last";
export const DOUBT_BLOCKED_INTENT = "practice_doubt_blocked";
export const DOUBT_FAILED_INTENT = "practice_doubt_failed";

export type DoubtEntrySource = "button" | "typed";

export type DoubtBudget = {
  remaining: number;
  isBlocked: boolean;
  isLastAnswer: boolean;
};

// So a resposta do tutor enviada consome: turno que falhou ou foi barrado nao conta.
export function resolveDoubtBudget(input: {
  threadAnswers: number;
  dailyCount: number;
}): DoubtBudget {
  const threadLeft = DOUBT_THREAD_MAX - input.threadAnswers;
  const dailyLeft = DOUBT_DAILY_MAX - input.dailyCount;
  const remaining = Math.max(0, Math.min(threadLeft, dailyLeft));
  return {
    remaining,
    isBlocked: remaining === 0,
    isLastAnswer: threadLeft === 1,
  };
}

export type DoubtThreadTurn = { role: "user" | "assistant"; content: string };

// Mensagem de origem -> ultima mensagem da thread dela. Sem thread, sem entrada.
export function findThreadEndIds(
  messages: { id: string; parentId?: string }[],
): Map<string, string> {
  const endIds = new Map<string, string>();
  for (const { id, parentId } of messages) {
    if (parentId) endIds.set(parentId, id);
  }
  return endIds;
}

export type DoubtContextInput = {
  questionText: string;
  questionFormat: QuestionFormat | null;
  answerKeys: string[];
  options: string[];
  selectedOption: string | null;
  audioPhrase: string | null;
  imageDescription: string | null;
  userAnswer: string | null;
  status: string | null;
  feedbackText: string | null;
  feedbackTranslation: string | null;
  evalTip: string | null;
  evalTipClass: string | null;
  level: Level;
  subject: string;
};

function line(label: string, value: string | null | undefined): string[] {
  const trimmed = value?.trim();
  return trimmed ? [`${label}: ${trimmed}`] : [];
}

const STATUS_LABEL: Record<string, string> = {
  right: "certa",
  partial: "parcial",
  wrong: "errada",
};

// Em acerto a dica so existe como alternativa (Product-Rules Secao 6.2): o
// rotulo deixa claro para a IA que ela nao aponta erro.
function tipLabel(evalTipClass: string | null): string {
  return evalTipClass === "alternative" ? "Dica de alternativa" : "Dica";
}

function isFormatIn(format: QuestionFormat | null, list: QuestionFormat[]): boolean {
  return format !== null && list.includes(format);
}

export function buildDoubtContext(input: DoubtContextInput): string {
  const hasOptions = input.options.length > 0;
  return [
    ...line("Assunto da atividade", input.subject),
    ...line("Nível do inglês", input.level),
    ...line("Formato", input.questionFormat),
    ...line("Pergunta", input.questionText),
    ...(isFormatIn(input.questionFormat, AUDIO_QUESTION_FORMATS)
      ? line("Frase do áudio", input.audioPhrase)
      : []),
    ...(isFormatIn(input.questionFormat, IMAGE_QUESTION_FORMATS)
      ? line("Cena da imagem", input.imageDescription)
      : []),
    ...(hasOptions ? line("Opções", input.options.join(" | ")) : []),
    ...(hasOptions ? line("Opção escolhida", input.selectedOption) : []),
    ...line("Respostas válidas", input.answerKeys.join(", ")),
    ...line("Resposta do usuário", input.userAnswer),
    ...line(
      "Resultado da avaliação",
      input.status ? (STATUS_LABEL[input.status] ?? input.status) : null,
    ),
    ...line("Feedback", input.feedbackText),
    ...line("Tradução do feedback", input.feedbackTranslation),
    ...line(tipLabel(input.evalTipClass), input.evalTip),
    ...line("Classe da dica", input.evalTip ? input.evalTipClass : null),
  ].join("\n");
}

export function buildDoubtConversation(turns: DoubtThreadTurn[]): string {
  return turns
    .map((turn) =>
      turn.role === "user" ? `Usuário: ${turn.content}` : `Explicação: ${turn.content}`,
    )
    .join("\n");
}
