import { describe, expect, it } from "vitest";
import { canPracticeToday, canStartActivity } from "./limits";

describe("canPracticeToday", () => {
  it("libera ate a 60a pratica do dia e bloqueia a partir dela", () => {
    expect(canPracticeToday(0, 0, true)).toBe(true);
    expect(canPracticeToday(59, 59, true)).toBe(true);
    expect(canPracticeToday(60, 60, true)).toBe(false);
    expect(canPracticeToday(61, 0, false)).toBe(false);
  });

  it("com a cadencia pausada, o teto de 36 do intensivo nao vale", () => {
    expect(canPracticeToday(36, 36, true)).toBe(true);
  });
});

describe("canStartActivity", () => {
  it("permite 5 atividades por dia", () => {
    expect(canStartActivity(4)).toBe(true);
    expect(canStartActivity(5)).toBe(false);
  });
});
