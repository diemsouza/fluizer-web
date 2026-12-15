import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canPractice, getDaysUntil } from "./access";

const NOW = new Date("2026-12-01T12:00:00Z");
const FUTURE = new Date("2026-12-01T12:00:01Z");
const PAST = new Date("2026-12-01T11:59:59Z");

describe("canPractice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("plano ativo dentro do prazo pratica", () => {
    expect(canPractice({ planStatus: "active", planExpiresAt: FUTURE })).toBe(
      true,
    );
  });

  it("cortesia sem data de expiracao pratica", () => {
    expect(canPractice({ planStatus: "active", planExpiresAt: null })).toBe(
      true,
    );
  });

  it("data vencida bloqueia antes de a rotina diaria mudar o status", () => {
    expect(canPractice({ planStatus: "active", planExpiresAt: PAST })).toBe(
      false,
    );
  });

  it("status expirado bloqueia mesmo com data futura", () => {
    expect(canPractice({ planStatus: "expired", planExpiresAt: FUTURE })).toBe(
      false,
    );
  });
});

describe("getDaysUntil", () => {
  it("arredonda para cima o dia incompleto", () => {
    expect(getDaysUntil(new Date("2026-12-03T12:00:00Z"), NOW)).toBe(2);
    expect(getDaysUntil(new Date("2026-12-03T13:00:00Z"), NOW)).toBe(3);
  });

  it("sem data vale 0", () => {
    expect(getDaysUntil(null, NOW)).toBe(0);
  });
});
