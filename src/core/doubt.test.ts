import { describe, expect, it, vi } from "vitest";
import { QuestionFormat } from "../lib/prisma";
import {
  buildDoubtContext,
  buildDoubtConversation,
  findThreadEndIds,
  resolveDoubtBudget,
} from "./doubt";
import {
  formatDoubtFailed,
  formatDoubtIntro,
  formatDoubtLastAnswer,
  formatDoubtLimitReached,
} from "./formatters";

// lib/prisma instancia o PrismaClient no import; os testes so precisam dos enums
vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));

const baseContext = {
  questionText: "Complete: I ___ sleepy (estou)",
  questionFormat: QuestionFormat.gap_fill,
  answerKeys: ["am"],
  options: [],
  selectedOption: null,
  audioPhrase: "I am sleepy",
  imageDescription: "A tired person yawning",
  userAnswer: "I sleepy",
  status: "wrong",
  feedbackText: "I am sleepy after lunch.",
  feedbackTranslation: "Estou com sono depois do almoço.",
  evalTip: null,
  evalTipClass: "none",
  level: "basic" as const,
  subject: "Rotina",
};

describe("resolveDoubtBudget", () => {
  it("libera com saldo na thread e no dia", () => {
    expect(resolveDoubtBudget({ threadAnswers: 0, dailyCount: 0 })).toEqual({
      remaining: 5,
      isBlocked: false,
      isLastAnswer: false,
    });
  });

  it("marca a quinta resposta da thread como a ultima", () => {
    expect(resolveDoubtBudget({ threadAnswers: 4, dailyCount: 4 }).isLastAnswer).toBe(true);
  });

  it("bloqueia com a thread cheia", () => {
    expect(resolveDoubtBudget({ threadAnswers: 5, dailyCount: 5 }).isBlocked).toBe(true);
  });

  it("bloqueia com o teto diario, mesmo em thread nova", () => {
    const budget = resolveDoubtBudget({ threadAnswers: 0, dailyCount: 15 });
    expect(budget).toEqual({ remaining: 0, isBlocked: true, isLastAnswer: false });
  });

  it("o saldo e o menor entre thread e dia", () => {
    expect(resolveDoubtBudget({ threadAnswers: 1, dailyCount: 13 }).remaining).toBe(2);
  });
});

describe("findThreadEndIds", () => {
  it("aponta cada origem para a ultima mensagem da thread dela", () => {
    const endIds = findThreadEndIds([
      { id: "f1" },
      { id: "d1", parentId: "f1" },
      { id: "d2", parentId: "f1" },
      { id: "q2" },
      { id: "f2" },
      { id: "d3", parentId: "f2" },
      { id: "c1" },
    ]);
    expect(Array.from(endIds)).toEqual([
      ["f1", "d2"],
      ["f2", "d3"],
    ]);
  });

  it("sem thread, nao tem entrada", () => {
    expect(findThreadEndIds([{ id: "f1" }]).size).toBe(0);
  });
});

describe("buildDoubtContext", () => {
  it("leva nivel, assunto, resposta e feedback", () => {
    const context = buildDoubtContext(baseContext);
    expect(context).toContain("Assunto da atividade: Rotina");
    expect(context).toContain("Nível do inglês: basic");
    expect(context).toContain("Resposta do usuário: I sleepy");
    expect(context).toContain("Tradução do feedback: Estou com sono depois do almoço.");
  });

  it("frase do audio e cena so nos formatos delas", () => {
    const gapFill = buildDoubtContext(baseContext);
    expect(gapFill).not.toContain("Frase do áudio");
    expect(gapFill).not.toContain("Cena da imagem");
    const audio = buildDoubtContext({
      ...baseContext,
      questionFormat: QuestionFormat.audio_transcription,
    });
    expect(audio).toContain("Frase do áudio: I am sleepy");
    const image = buildDoubtContext({
      ...baseContext,
      questionFormat: QuestionFormat.image_transcription,
    });
    expect(image).toContain("Cena da imagem: A tired person yawning");
  });

  it("opcoes e escolhida so com lista de opcoes", () => {
    const context = buildDoubtContext({
      ...baseContext,
      questionFormat: QuestionFormat.choice,
      options: ["tired", "hungry"],
      selectedOption: "hungry",
    });
    expect(context).toContain("Opções: tired | hungry");
    expect(context).toContain("Opção escolhida: hungry");
  });

  it("resultado em portugues e dica de alternativa em acerto", () => {
    const context = buildDoubtContext({
      ...baseContext,
      status: "right",
      evalTip: "Você também poderia usar *get ready*.",
      evalTipClass: "alternative",
    });
    expect(context).toContain("Resultado da avaliação: certa");
    expect(context).toContain("Dica de alternativa: Você também poderia usar *get ready*.");
  });

  it("classe da dica so quando ha dica", () => {
    expect(buildDoubtContext(baseContext)).not.toContain("Classe da dica");
  });
});

describe("buildDoubtConversation", () => {
  it("mantem a ordem e marca os papeis", () => {
    expect(
      buildDoubtConversation([
        { role: "user", content: "por que am?" },
        { role: "assistant", content: "Sleepy pede o verbo to be." },
      ]),
    ).toBe("Usuário: por que am?\nExplicação: Sleepy pede o verbo to be.");
  });
});

describe("textos fixos da thread", () => {
  const texts = [
    formatDoubtIntro().text,
    formatDoubtLastAnswer().text,
    formatDoubtLimitReached().text,
    formatDoubtFailed().text,
  ];

  it("nunca terminam com pergunta nem usam travessao", () => {
    for (const text of texts) {
      expect(text.trim().endsWith("?")).toBe(false);
      expect(text).not.toMatch(/[—–]/);
    }
  });

  it("abertura e so o convite", () => {
    expect(formatDoubtIntro().text).toBe(
      "Escreva sua dúvida sobre essa pergunta.",
    );
  });
});
