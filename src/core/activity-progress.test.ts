import { describe, expect, it } from "vitest";
import { readProgressMilestone, resolveHalfMilestone } from "./activity-progress";

describe("resolveHalfMilestone", () => {
  it("dispara na metade da primeira rodada", () => {
    expect(
      resolveHalfMilestone({ round: "first_round", answered: 10, total: 20 }),
    ).toBe("first_round_half");
  });

  it("dispara na metade da revisao", () => {
    expect(
      resolveHalfMilestone({ round: "review", answered: 10, total: 20 }),
    ).toBe("review_half");
  });

  it("arredonda para cima com total impar", () => {
    expect(
      resolveHalfMilestone({ round: "first_round", answered: 12, total: 25 }),
    ).toBeNull();
    expect(
      resolveHalfMilestone({ round: "first_round", answered: 13, total: 25 }),
    ).toBe("first_round_half");
  });

  it("nao dispara antes nem depois da metade", () => {
    expect(
      resolveHalfMilestone({ round: "first_round", answered: 9, total: 20 }),
    ).toBeNull();
    expect(
      resolveHalfMilestone({ round: "first_round", answered: 11, total: 20 }),
    ).toBeNull();
  });

  it("nao dispara com 10 itens ou menos", () => {
    expect(
      resolveHalfMilestone({ round: "first_round", answered: 5, total: 10 }),
    ).toBeNull();
    expect(
      resolveHalfMilestone({ round: "review", answered: 3, total: 5 }),
    ).toBeNull();
    expect(
      resolveHalfMilestone({ round: "first_round", answered: 6, total: 11 }),
    ).toBe("first_round_half");
  });
});

describe("readProgressMilestone", () => {
  it("le so marcos com imagem", () => {
    expect(readProgressMilestone({ progressMilestone: "review_half" })).toBe(
      "review_half",
    );
    expect(
      readProgressMilestone({ progressMilestone: "first_round_end" }),
    ).toBeNull();
    expect(readProgressMilestone(null)).toBeNull();
  });
});
