import { describe, expect, it } from "vitest";
import { needsNewContent, shouldChangeFormat } from "./question-regeneration";

describe("shouldChangeFormat", () => {
  it("so o acerto troca o formato", () => {
    expect(shouldChangeFormat("right")).toBe(true);
    for (const status of ["partial", "wrong", "pending", null] as const) {
      expect(shouldChangeFormat(status)).toBe(false);
    }
  });
});

describe("needsNewContent", () => {
  it("acerto sem problema gera conteudo novo com a marca desligada", () => {
    expect(needsNewContent({ regenerate: false, status: "right" })).toBe(true);
  });

  it("problema marcado gera conteudo novo em qualquer status", () => {
    for (const status of ["right", "partial", "wrong", "pending"] as const) {
      expect(needsNewContent({ regenerate: true, status })).toBe(true);
    }
  });

  it("erro, parcial e pendente sem problema reenviam a mesma pergunta", () => {
    for (const status of ["partial", "wrong", "pending", null] as const) {
      expect(needsNewContent({ regenerate: false, status })).toBe(false);
    }
  });
});
