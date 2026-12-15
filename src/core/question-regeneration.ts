import type { Question, QuestionStatus } from "../lib/prisma";

// Acerto volta em outro formato. Vem do status, sem ligar Question.regenerate,
// que marca so pergunta com problema (imagem, enunciado ou voto de problema).
export function shouldChangeFormat(status: QuestionStatus | null): boolean {
  return status === "right";
}

export function needsNewContent(
  question: Pick<Question, "regenerate" | "status">,
): boolean {
  return question.regenerate || shouldChangeFormat(question.status);
}
