import { describe, expect, it } from "vitest";
import { calculatePoolSize } from "./pool-size";

describe("calculatePoolSize", () => {
  it("uma pergunta por item, sem repetir, ate 25", () => {
    expect(calculatePoolSize(0)).toBe(0);
    expect(calculatePoolSize(8)).toBe(8);
    expect(calculatePoolSize(25)).toBe(25);
    expect(calculatePoolSize(26)).toBe(25);
  });
});
