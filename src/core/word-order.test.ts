import { describe, expect, it, vi } from "vitest";
import {
  buildAnsweredWordOrder,
  evaluateWordOrder,
  findWordOrderIneligibility,
  pickWordOrderDistractors,
  resolveWordOrderIds,
  shuffleWordOrderPieces,
  splitWordOrderPieces,
} from "./word-order";

// lib/prisma instancia o PrismaClient no import; os testes so precisam dos enums
vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));

const SENTENCE = "I am waiting for the bus.";
const TRANSLATION = "Estou esperando o ônibus.";

describe("splitWordOrderPieces", () => {
  it("corta por espaço e mantém a pontuação colada", () => {
    expect(splitWordOrderPieces("  I don't  like it, really. ")).toEqual([
      "I",
      "don't",
      "like",
      "it,",
      "really.",
    ]);
  });
});

describe("findWordOrderIneligibility", () => {
  const base = { sentence: SENTENCE, translation: TRANSLATION, terms: ["bus"] };

  it("aceita frase com o termo e até 8 palavras", () => {
    expect(findWordOrderIneligibility(base)).toBeNull();
  });

  it("recusa sem frase ou sem tradução", () => {
    expect(findWordOrderIneligibility({ ...base, sentence: "" })).toBe(
      "missing_sentence",
    );
    expect(findWordOrderIneligibility({ ...base, translation: " " })).toBe(
      "missing_sentence",
    );
  });

  it("recusa mais de 8 palavras", () => {
    const sentence = "I am waiting for the bus near my house.";
    expect(findWordOrderIneligibility({ ...base, sentence })).toBe(
      "too_many_pieces",
    );
  });

  it("recusa menos de 3 palavras", () => {
    expect(findWordOrderIneligibility({ ...base, sentence: "The bus." })).toBe(
      "too_few_pieces",
    );
  });

  it("recusa frase sem o termo, aceita variante", () => {
    expect(findWordOrderIneligibility({ ...base, terms: ["train"] })).toBe(
      "missing_term",
    );
    expect(
      findWordOrderIneligibility({ ...base, terms: ["train", "the bus"] }),
    ).toBeNull();
  });
});

describe("shuffleWordOrderPieces", () => {
  it("nunca devolve a ordem certa e mantém as mesmas peças", () => {
    const pieces = splitWordOrderPieces(SENTENCE);
    for (let i = 0; i < 200; i++) {
      const shuffled = shuffleWordOrderPieces(pieces);
      expect(shuffled.join(" ")).not.toBe(SENTENCE);
      expect([...shuffled].sort()).toEqual([...pieces].sort());
    }
  });
});

describe("shuffleWordOrderPieces com distratoras", () => {
  it("mistura as distratoras e nunca abre com a frase na ordem", () => {
    const pieces = splitWordOrderPieces(SENTENCE);
    for (let i = 0; i < 200; i++) {
      const shuffled = shuffleWordOrderPieces(pieces, ["train", "still"]);
      expect(shuffled.slice(0, pieces.length).join(" ")).not.toBe(SENTENCE);
      expect([...shuffled].sort()).toEqual(
        [...pieces, "train", "still"].sort(),
      );
    }
  });
});

describe("pickWordOrderDistractors", () => {
  const base = { sentence: SENTENCE, excluded: ["bus"] };

  it("usa as candidatas na ordem, até 2", () => {
    expect(
      pickWordOrderDistractors({
        ...base,
        candidates: ["train", "ticket", "station"],
      }),
    ).toEqual(["train", "ticket"]);
  });

  it("descarta palavra da frase e variação óbvia dela", () => {
    expect(
      pickWordOrderDistractors({
        ...base,
        candidates: ["The", "buses", "waited", "waits", "train"],
      }),
    ).toEqual(["train"]);
  });

  it("descarta termo de várias palavras ou com pontuação", () => {
    expect(
      pickWordOrderDistractors({
        ...base,
        candidates: ["run out of", "ticket.", "don't", "late"],
      }),
    ).toEqual(["late"]);
  });

  it("tira maiúscula e não repete variação entre as escolhidas", () => {
    expect(
      pickWordOrderDistractors({
        ...base,
        candidates: ["Ticket", "tickets", "Late"],
      }),
    ).toEqual(["ticket", "late"]);
  });

  it("sem candidata válida devolve vazio", () => {
    expect(
      pickWordOrderDistractors({ ...base, candidates: ["bus", "waiting"] }),
    ).toEqual([]);
  });
});

describe("evaluateWordOrder", () => {
  const base = {
    sentence: SENTENCE,
    translation: TRANSLATION,
    isUserUnknown: false,
  };

  it("ignora caixa, pontuação e espaços repetidos", () => {
    const result = evaluateWordOrder({
      ...base,
      answer: "i am  waiting for the BUS",
    });
    expect(result.status).toBe("right");
    expect(result.feedback_text).toBe(SENTENCE);
    expect(result.feedback_translation).toBe(TRANSLATION);
  });

  it("ordem diferente é erro, nunca parcial", () => {
    const result = evaluateWordOrder({
      ...base,
      answer: "I am waiting the bus for.",
    });
    expect(result.status).toBe("wrong");
    expect(result.right_answer).toBe(SENTENCE);
    expect(result.eval_tip_class).toBe("none");
  });

  it("desconhecimento é erro", () => {
    const result = evaluateWordOrder({
      ...base,
      answer: "não sei",
      isUserUnknown: true,
    });
    expect(result.status).toBe("wrong");
    expect(result.user_unknown).toBe(true);
  });
});

describe("resolveWordOrderIds", () => {
  const buttons = ["the", "bus.", "I", "the", "see"].map((label, i) => ({
    id: `word_piece_${i + 1}`,
    label,
  }));

  it("liga cada palavra a uma peça livre, inclusive repetidas", () => {
    expect(resolveWordOrderIds(buttons, "I see the the bus.")).toEqual([
      "word_piece_3",
      "word_piece_5",
      "word_piece_1",
      "word_piece_4",
      "word_piece_2",
    ]);
  });

  it("sobra de peça (distratora ou resposta incompleta) ainda vira ordem", () => {
    expect(resolveWordOrderIds(buttons, "I see the bus")).toEqual([
      "word_piece_3",
      "word_piece_5",
      "word_piece_1",
      "word_piece_2",
    ]);
  });

  it("palavra fora das peças, peça a mais ou resposta vazia não vira ordem", () => {
    expect(resolveWordOrderIds(buttons, "I see the a bus.")).toBeNull();
    expect(resolveWordOrderIds(buttons, "I see the the the bus.")).toBeNull();
    expect(resolveWordOrderIds(buttons, "  ")).toBeNull();
  });
});

describe("buildAnsweredWordOrder", () => {
  const interactive = {
    body: TRANSLATION,
    buttons: [{ id: "word_piece_1", label: "I" }],
    isWordOrder: true,
  };

  it("trava com a montagem quando houver", () => {
    expect(buildAnsweredWordOrder(interactive, ["word_piece_1"])).toEqual({
      ...interactive,
      disabled: true,
      orderedIds: ["word_piece_1"],
    });
    expect(buildAnsweredWordOrder(interactive, null)).toEqual({
      ...interactive,
      disabled: true,
    });
  });
});
