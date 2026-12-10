import { describe, expect, it } from "vitest";
import {
  ACTIVITY_SITUATIONS,
  isSituationText,
  listSituations,
} from "./activity-situations";
import { DOMAINS, LEVEL_OPTIONS } from "../lib/constants";

const MIN_SITUATIONS_PER_COMBINATION = 10;
const DOMAIN_IDS: string[] = DOMAINS.map((domain) => domain.id);
const LEVELS: string[] = LEVEL_OPTIONS.map((option) => option.level);

describe("seed de situações", () => {
  it.each(
    DOMAINS.flatMap((domain) =>
      LEVEL_OPTIONS.map((option) => [domain.id, option.level] as const),
    ),
  )(`%s + %s tem pelo menos ${MIN_SITUATIONS_PER_COMBINATION}`, (domain, level) => {
    expect(listSituations(domain, level).length).toBeGreaterThanOrEqual(
      MIN_SITUATIONS_PER_COMBINATION,
    );
  });

  it("todo item tem objetivo válido, de 1 a 3 níveis válidos e texto", () => {
    for (const situation of ACTIVITY_SITUATIONS) {
      expect(DOMAIN_IDS).toContain(situation.domain);
      expect(situation.levels.length).toBeGreaterThanOrEqual(1);
      expect(situation.levels.length).toBeLessThanOrEqual(3);
      expect(new Set(situation.levels).size).toBe(situation.levels.length);
      for (const level of situation.levels) expect(LEVELS).toContain(level);
      expect(situation.text.trim()).toBe(situation.text);
      expect(situation.text.length).toBeGreaterThan(0);
    }
  });

  it("não repete texto dentro do mesmo objetivo", () => {
    const keys = ACTIVITY_SITUATIONS.map((s) => `${s.domain}:${s.text}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("listSituations", () => {
  it("mantém a ordem do arquivo", () => {
    const expected = ACTIVITY_SITUATIONS.filter(
      (s) => s.domain === "work" && s.levels.includes("advanced"),
    ).map((s) => s.text);
    expect(listSituations("work", "advanced")).toEqual(expected);
  });
});

describe("isSituationText", () => {
  it("reconhece a situação em qualquer nível do objetivo", () => {
    const [situation] = listSituations("work", "advanced");
    expect(isSituationText(situation, "work")).toBe(true);
    expect(isSituationText(` ${situation} `, "work")).toBe(true);
  });

  it("não reconhece texto editado nem de outro objetivo", () => {
    const [situation] = listSituations("work", "basic");
    expect(isSituationText(`${situation} amanhã`, "work")).toBe(false);
    expect(isSituationText(situation, "travel")).toBe(false);
  });
});
