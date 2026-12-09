import { describe, expect, it } from "vitest";
import {
  buildListTitle,
  checkListCount,
  countListLines,
  parseListLines,
  resolveListLimits,
} from "./list-input";

describe("parseListLines", () => {
  it("separa significado so pelo hifen cercado de espacos", () => {
    const lines = parseListLines("invoice - cobrança\ncheck-in\nto catch up");
    expect(lines).toEqual([
      { term: "invoice", meaning: "cobrança", raw: "invoice - cobrança" },
      { term: "check-in", meaning: null, raw: "check-in" },
      { term: "to catch up", meaning: null, raw: "to catch up" },
    ]);
  });

  it("tira o marcador de lista e aceita travessao como separador", () => {
    const lines = parseListLines("• How's it going? — Como vão as coisas? (casual).");
    expect(lines).toEqual([
      {
        term: "How's it going?",
        meaning: "Como vão as coisas? (casual).",
        raw: "How's it going? - Como vão as coisas? (casual).",
      },
    ]);
  });

  it("ignora linhas vazias e duplicadas", () => {
    expect(countListLines("a\n\n  \nA\nb\r\nb")).toBe(2);
  });

  it("mantem a linha inteira quando o termo fica vazio", () => {
    expect(parseListLines(" - x")[0]).toMatchObject({ meaning: null });
  });
});

describe("resolveListLimits", () => {
  it("lista nova usa minimo 5 e teto 50", () => {
    expect(resolveListLimits()).toEqual({ min: 5, max: 50 });
  });

  it("adicao limita a 20 por vez e ao que resta do total", () => {
    expect(resolveListLimits(10).max).toBe(20);
    expect(resolveListLimits(40).max).toBe(10);
    expect(resolveListLimits(50).max).toBe(0);
  });
});

describe("checkListCount", () => {
  it("classifica o tamanho", () => {
    const limits = resolveListLimits();
    expect(checkListCount(4, limits)).toBe("too_few");
    expect(checkListCount(5, limits)).toBe("ok");
    expect(checkListCount(51, limits)).toBe("too_many");
    expect(checkListCount(1, resolveListLimits(50))).toBe("full");
  });
});

describe("buildListTitle", () => {
  it("usa os primeiros termos", () => {
    expect(buildListTitle(["deadline", "invoice", "reliable", "x"])).toBe(
      "Minha lista: deadline, invoice, reliable",
    );
  });

  it("limita o tamanho", () => {
    expect(buildListTitle(["a".repeat(80)]).length).toBeLessThanOrEqual(60);
  });
});
