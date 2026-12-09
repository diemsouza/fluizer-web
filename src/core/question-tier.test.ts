import { describe, expect, it, vi } from "vitest";
import { Level } from "../lib/prisma";
import { getInitialTier, getNextTier } from "./question-tier";

// lib/prisma instancia o PrismaClient no import; os testes so precisam dos enums
vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));

describe("getInitialTier", () => {
  it("comeca no piso do nivel", () => {
    expect(getInitialTier(Level.basic)).toBe(1);
    expect(getInitialTier(Level.intermediate)).toBe(2);
    expect(getInitialTier(Level.advanced)).toBe(3);
  });
});

describe("getNextTier", () => {
  it("acerto sobe um tier ate o teto", () => {
    let tier = getInitialTier(Level.basic);
    const path = [tier];
    for (let i = 0; i < 4; i++) {
      tier = getNextTier(tier, "right", Level.basic);
      path.push(tier);
    }
    expect(path).toEqual([1, 2, 3, 3, 3]);
    expect(getNextTier(3, "right", Level.intermediate)).toBe(4);
    expect(getNextTier(4, "right", Level.advanced)).toBe(4);
  });

  it("erro e parcial mantem o tier", () => {
    expect(getNextTier(2, "wrong", Level.basic)).toBe(2);
    expect(getNextTier(2, "partial", Level.basic)).toBe(2);
  });

  it("tier acima do teto nunca desce", () => {
    expect(getNextTier(4, "right", Level.basic)).toBe(4);
    expect(getNextTier(4, "wrong", Level.basic)).toBe(4);
  });
});
