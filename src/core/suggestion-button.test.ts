import { describe, expect, it } from "vitest";
import { buildSuggestionButtonId, parseSuggestionButtonId } from "./suggestion-button";

describe("suggestion button", () => {
  it("leva o proposito e a atividade de origem", () => {
    expect(parseSuggestionButtonId(buildSuggestionButtonId("reinforce", "01ABC"))).toEqual({
      purpose: "reinforce",
      activityId: "01ABC",
    });
    expect(parseSuggestionButtonId("suggestion_advance:")).toBeNull();
    expect(parseSuggestionButtonId("practice_now")).toBeNull();
    expect(parseSuggestionButtonId(undefined)).toBeNull();
  });
});
