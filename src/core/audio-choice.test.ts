import { describe, expect, it, vi } from "vitest";
import { evaluateAudioChoice, hasAudioChoiceOptions } from "./audio-choice";

// lib/prisma instancia o PrismaClient no import; os testes so precisam dos enums
vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));

const SENTENCE = "I am waiting for the bus.";
const CORRECT = "Estou esperando o ônibus.";
const OPTIONS = [
  "Eu perdi o ônibus.",
  CORRECT,
  "O ônibus está atrasado.",
  "Estou procurando o ônibus.",
];
const BUTTONS = OPTIONS.map((label, i) => ({
  id: `audio_option_${i + 1}`,
  label,
}));

function evaluate(answer: string, buttonId?: string, isUserUnknown = false) {
  return evaluateAudioChoice({
    buttons: BUTTONS,
    buttonId,
    answer,
    correct: CORRECT,
    sentence: SENTENCE,
    isUserUnknown,
  });
}

describe("hasAudioChoiceOptions", () => {
  it("exige 4 opções distintas com a correta entre elas", () => {
    expect(hasAudioChoiceOptions(OPTIONS, CORRECT)).toBe(true);
    expect(hasAudioChoiceOptions(OPTIONS.slice(0, 3), CORRECT)).toBe(false);
    expect(hasAudioChoiceOptions(OPTIONS, "Vou pegar o ônibus.")).toBe(false);
    expect(
      hasAudioChoiceOptions([OPTIONS[3], OPTIONS[0], CORRECT, OPTIONS[2]], CORRECT),
    ).toBe(true);
    expect(
      hasAudioChoiceOptions([CORRECT, CORRECT, OPTIONS[0], OPTIONS[2]], CORRECT),
    ).toBe(false);
    expect(hasAudioChoiceOptions(OPTIONS, undefined)).toBe(false);
  });
});

describe("evaluateAudioChoice", () => {
  it("acerta pelo botão, pelo número e pelo texto da opção", () => {
    expect(evaluate(CORRECT, "audio_option_2").status).toBe("right");
    expect(evaluate("2").status).toBe("right");
    expect(evaluate("estou esperando o onibus.").status).toBe("right");
  });

  it("opção errada, texto fora das opções e não sei são erro", () => {
    expect(evaluate("Eu perdi o ônibus.", "audio_option_1").status).toBe("wrong");
    expect(evaluate("esperando o ônibus").status).toBe("wrong");
    const unknown = evaluate("não sei", undefined, true);
    expect(unknown.status).toBe("wrong");
    expect(unknown.user_unknown).toBe(true);
  });

  it("feedback é a frase do áudio com o sentido certo, sem LLM nem dica", () => {
    const result = evaluate("1");
    expect(result.feedback_text).toBe(SENTENCE);
    expect(result.feedback_translation).toBe(CORRECT);
    expect(result.right_answer).toBe(CORRECT);
    expect(result.eval_tip_class).toBe("none");
    expect(result.provider).toBeNull();
  });
});
