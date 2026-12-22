import { describe, expect, it } from "vitest";
import type { ActivitySuggestion, TopicSuggestion } from "./activity-suggestion";
import type { ActivitySummary } from "./activity-summary";
import { resolveGenericReason, resolveSuggestionReason } from "./suggestion-reason";

const TERM = { activityId: "a1", contentItemId: "c1", term: "lobby", avoidFormats: [] };

function topic(overrides: Partial<TopicSuggestion> = {}): ActivitySuggestion {
  return {
    kind: "topic",
    version: 2,
    purpose: "advance",
    generatedAt: "",
    diagnosisGeneratedAt: "",
    level: "basic",
    reseedTerms: [],
    model: "m",
    domainKey: "travel",
    topicMode: "new_topic",
    topic: "Aeroporto",
    subtopics: ["Embarque"],
    subtopic: "Embarque",
    focusKeys: ["vocabulary"],
    ...overrides,
  };
}

function diagnosis(formatReadings: ActivitySummary["formatReadings"]): ActivitySummary {
  return {
    version: 3,
    generatedAt: "",
    aggregatesGeneratedAt: "",
    model: "m",
    confidence: "normal",
    strengths: [],
    gaps: [],
    reviewTerms: [],
    formatReadings,
  };
}

describe("resolveSuggestionReason", () => {
  it("uma linha por caso", () => {
    expect(resolveSuggestionReason(topic(), null)).toBe("new_topic");
    expect(resolveSuggestionReason(topic({ reseedTerms: [TERM] }), null)).toBe("new_topic_with_terms");
    expect(resolveSuggestionReason(topic({ topicMode: "continue", reseedTerms: [TERM] }), null)).toBe(
      "reinforce_same_topic",
    );
    expect(resolveSuggestionReason(topic({ purpose: "reinforce", topicMode: "continue" }), null)).toBe(
      "reinforce_same_topic",
    );
    const source: ActivitySuggestion = {
      kind: "source",
      version: 2,
      purpose: "advance",
      generatedAt: "",
      diagnosisGeneratedAt: "",
      level: "basic",
      reseedTerms: [TERM],
      docId: "d1",
    };
    expect(resolveSuggestionReason(source, null)).toBe("source_terms");
  });

  it("continuar sem termo nao tem linha", () => {
    expect(resolveSuggestionReason(topic({ topicMode: "continue" }), null)).toBeNull();
  });

  it("leitura de escrita com sinal forte vence, amostra pequena nao", () => {
    const reading = {
      strongerFormat: "choice",
      weakerFormat: "recall",
      meaning: "recognizes_not_produces",
    } as const;
    expect(resolveSuggestionReason(topic(), diagnosis([{ ...reading, signal: "real_gap" }]))).toBe(
      "format_writing",
    );
    expect(resolveSuggestionReason(topic(), diagnosis([{ ...reading, signal: "small_sample" }]))).toBe(
      "new_topic",
    );
  });
});

describe("resolveGenericReason", () => {
  it("so promete o que o modelo nao pode desmentir", () => {
    expect(resolveGenericReason({ kind: "topic", hasCandidates: true, mustChangeTopic: true })).toBe(
      "new_topic_with_terms",
    );
    expect(resolveGenericReason({ kind: "topic", hasCandidates: false, mustChangeTopic: true })).toBe(
      "new_topic",
    );
    expect(resolveGenericReason({ kind: "topic", hasCandidates: true, mustChangeTopic: false })).toBe(
      "reinforce_same_topic",
    );
    expect(resolveGenericReason({ kind: "topic", hasCandidates: false, mustChangeTopic: false })).toBeNull();
    expect(resolveGenericReason({ kind: "source", hasCandidates: true, mustChangeTopic: false })).toBe(
      "source_terms",
    );
  });
});
