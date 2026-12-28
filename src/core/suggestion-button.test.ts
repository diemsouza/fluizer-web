import { describe, expect, it } from "vitest";
import { buildSuggestionButtonId, parseSuggestionButtonId } from "./suggestion-button";

describe("suggestion button", () => {
  it("leva a atividade de origem", () => {
    expect(parseSuggestionButtonId(buildSuggestionButtonId("01ABC"))).toBe("01ABC");
    expect(parseSuggestionButtonId("suggestion_advance:")).toBeNull();
    expect(parseSuggestionButtonId("practice_now")).toBeNull();
    expect(parseSuggestionButtonId(undefined)).toBeNull();
  });

  it("card antigo de reforco cai no mesmo caminho", () => {
    expect(parseSuggestionButtonId("suggestion_reinforce:01ABC")).toBe("01ABC");
  });
});
