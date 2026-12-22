import { describe, expect, it } from "vitest";
import type { ActivitySuggestionResult } from "../lib/llm-schemas";
import type { GeneratedDocMetadata } from "../types/domain";
import type { ActivityAggregates } from "./activity-aggregates";
import type { ActivitySummary } from "./activity-summary";
import {
  ACTIVITY_SUGGESTION_VERSION,
  buildAxes,
  buildPracticedTopics,
  buildReseedCandidates,
  buildSourceSuggestion,
  buildTopicSuggestionContext,
  completeTopicSuggestion,
  findBlockedFocusKeys,
  buildReinforceSuggestion,
  countReinforceStreak,
  hasSuggestionEvidence,
  isReinforceAllowed,
  isSuggestionCurrent,
  revalidateTopicSuggestion,
  toUnreviewedItems,
  type TopicSuggestion,
  pickReseedTerms,
  resolveReseedCap,
  resolveTopicSuggestion,
  type SuggestionEvidence,
  type SuggestionHistoryEntry,
  type TopicSuggestionContext,
} from "./activity-suggestion";

const NOW = new Date("2026-12-21T12:00:00.000Z");

function aggregates(overrides: Partial<ActivityAggregates> = {}): ActivityAggregates {
  return {
    version: 3,
    generatedAt: "2026-12-20T10:00:00.000Z",
    isPartial: false,
    score: 6,
    context: { domain: "Viagens", topic: "Hotel", subtopic: "Recepção", focus: [], level: "basic" },
    lexical: [],
    form: [],
    format: [{ format: "choice", right: 8, partial: 0, wrong: 2 }],
    doubts: [],
    excluded: [],
    coverage: {
      questionsDelivered: 10,
      validAttempts: 10,
      validQuestions: 10,
      attemptsFound: 10,
      attemptsCounted: 10,
      orphanDoubts: 0,
    },
    ...overrides,
  };
}

function diagnosis(overrides: Partial<ActivitySummary> = {}): ActivitySummary {
  return {
    version: 3,
    generatedAt: "2026-12-20T10:01:00.000Z",
    aggregatesGeneratedAt: "2026-12-20T10:00:00.000Z",
    model: "m",
    confidence: "normal",
    strengths: [],
    gaps: [],
    reviewTerms: [],
    formatReadings: [],
    ...overrides,
  };
}

function evidence(
  activityId: string,
  overrides: { aggregates?: Partial<ActivityAggregates>; diagnosis?: Partial<ActivitySummary> } = {},
): SuggestionEvidence {
  return {
    activityId,
    aggregates: aggregates(overrides.aggregates),
    diagnosis: diagnosis(overrides.diagnosis),
  };
}

function reviewTerms(ids: string[]): ActivitySummary["reviewTerms"] {
  return ids.map((id, index) => ({ line: index + 1, contentItemId: id, term: `term ${id}` }));
}

function metadata(overrides: Partial<GeneratedDocMetadata> = {}): GeneratedDocMetadata {
  return {
    domainKey: "travel",
    domain: "Viagens Internacionais",
    topic: "Check-in no hotel",
    subtopics: ["Recepção", "Reserva", "Quarto"],
    subtopic: "Recepção",
    focusKeys: ["vocabulary"],
    focus: ["Vocabulário geral"],
    ...overrides,
  };
}

function entry(id: string, meta: GeneratedDocMetadata | null): SuggestionHistoryEntry {
  return { activityId: id, metadata: meta };
}

function result(overrides: Partial<ActivitySuggestionResult> = {}): ActivitySuggestionResult {
  return {
    topicMode: "continue",
    topic: null,
    focusKeys: ["vocabulary"],
    reseedIndexes: [],
    ...overrides,
  };
}

function context(
  history: SuggestionHistoryEntry[],
  newestFirst: SuggestionEvidence[] = [evidence("a1")],
): TopicSuggestionContext {
  const built = buildTopicSuggestionContext({
    unreviewed: [],
    current: history[0].metadata ?? metadata(),
    history,
    newestFirst,
    nextItemCount: 25,
  });
  if (typeof built === "string") throw new Error(built);
  return built;
}

describe("piso e frescor", () => {
  it("abaixo de 8 perguntas validas nao ha sugestao", () => {
    const low = evidence("a1", {
      aggregates: { coverage: { ...aggregates().coverage, validQuestions: 7 } },
    });
    expect(hasSuggestionEvidence(low)).toBe(false);
    expect(hasSuggestionEvidence(evidence("a1"))).toBe(true);
    expect(hasSuggestionEvidence(null)).toBe(false);
  });

  it("gravada vale so na mesma versao e no mesmo diagnostico", () => {
    const base = evidence("a1");
    const suggestion = buildSourceSuggestion({
      unreviewed: [],
      evidence: evidence("a1", { diagnosis: { reviewTerms: reviewTerms(["c1"]) } }),
      docId: "d1",
      activeItemCount: 20,
      level: "basic",
      generatedAt: NOW,
    });
    if (typeof suggestion === "string") throw new Error(suggestion);
    expect(isSuggestionCurrent({ diagnosis: base.diagnosis, suggestion })).toBe(true);
    expect(
      isSuggestionCurrent({
        diagnosis: { ...base.diagnosis, generatedAt: "2026-12-21T00:00:00.000Z" },
        suggestion,
      }),
    ).toBe(false);
    expect(
      isSuggestionCurrent({
        diagnosis: base.diagnosis,
        suggestion: { ...suggestion, version: ACTIVITY_SUGGESTION_VERSION - 1 },
      }),
    ).toBe(false);
  });
});

describe("tipo source", () => {
  it("sem termo para re-semear fica vazio", () => {
    expect(
      buildSourceSuggestion({
        unreviewed: [],
        evidence: evidence("a1"),
        docId: "d1",
        activeItemCount: 20,
        level: "basic",
        generatedAt: NOW,
      }),
    ).toBe("no_reseed_terms");
  });

  it("volta a mesma fonte com os termos e os formatos a evitar", () => {
    const source = evidence("a1", {
      aggregates: {
        lexical: [
          { contentItemId: "c1", term: "x", meaning: "y", wrong: 1, partial: 1, formats: ["recall", "recall", "gap_fill"] },
        ],
      },
      diagnosis: { reviewTerms: reviewTerms(["c1", "c2"]) },
    });
    const suggestion = buildSourceSuggestion({
      unreviewed: [],
      evidence: source,
      docId: "d1",
      activeItemCount: 20,
      level: "intermediate",
      generatedAt: NOW,
    });
    expect(suggestion).toMatchObject({
      kind: "source",
      docId: "d1",
      level: "intermediate",
      reseedTerms: [
        { activityId: "a1", contentItemId: "c1", avoidFormats: ["recall", "gap_fill"] },
        { activityId: "a1", contentItemId: "c2", avoidFormats: [] },
      ],
    });
  });

  it("lista curta segura o reforco em minoria", () => {
    const source = evidence("a1", { diagnosis: { reviewTerms: reviewTerms(["c1", "c2", "c3"]) } });
    const suggestion = buildSourceSuggestion({
      unreviewed: [],
      evidence: source,
      docId: "d1",
      activeItemCount: 4,
      level: "basic",
      generatedAt: NOW,
    });
    expect(typeof suggestion !== "string" && suggestion.reseedTerms).toHaveLength(1);
  });
});

describe("reforco", () => {
  it("teto e minoria e no maximo 5", () => {
    expect(resolveReseedCap(25)).toBe(5);
    expect(resolveReseedCap(7)).toBe(3);
    expect(resolveReseedCap(2)).toBe(0);
  });

  it("indicados primeiro, completa ate 3 e corta no teto", () => {
    const candidates = buildReseedCandidates([
      evidence("a1", { diagnosis: { reviewTerms: reviewTerms(["c1", "c2", "c3", "c4"]) } }),
    ]);
    expect(pickReseedTerms(candidates, [4, 9], 5).map((t) => t.contentItemId)).toEqual([
      "c4",
      "c1",
      "c2",
    ]);
    expect(pickReseedTerms(candidates, [1, 2, 3, 4], 2)).toHaveLength(2);
  });

  it("mesmo termo em duas atividades entra uma vez, pela mais nova", () => {
    const candidates = buildReseedCandidates([
      evidence("a2", { diagnosis: { reviewTerms: [{ line: 1, contentItemId: "n1", term: "Booking" }] } }),
      evidence("a1", { diagnosis: { reviewTerms: [{ line: 1, contentItemId: "o1", term: "booking" }] } }),
    ]);
    expect(candidates).toEqual([
      expect.objectContaining({ index: 1, activityId: "a2", contentItemId: "n1" }),
    ]);
  });
});

describe("lista do que foi praticado e sequencias", () => {
  it("junta subtopicos por assunto, sem acento nem caixa, so no objetivo", () => {
    const practiced = buildPracticedTopics(
      [
        entry("a3", metadata({ subtopic: "Reserva" })),
        entry("a2", metadata({ topic: "check-in no Hotel", subtopic: "Recepção" })),
        entry("a1", metadata({ domainKey: "work", topic: "Entrevista" })),
        entry("a0", null),
      ],
      "travel",
    );
    expect(practiced).toEqual([
      { topic: "Check-in no hotel", subtopics: ["Reserva", "Recepção"] },
    ]);
  });

  it("subtopicos acabaram: troca de assunto", () => {
    const ctx = context([
      entry("a3", metadata({ subtopic: "Quarto" })),
      entry("a2", metadata({ topic: "Aeroporto", subtopic: "Reserva" })),
      entry("a1", metadata({ subtopic: "Reserva" })),
      entry("a0", metadata({ subtopic: "Recepção" })),
    ]);
    expect(ctx.remainingSubtopics).toEqual([]);
    expect(ctx.topicStreak).toBe(1);
    expect(ctx.isTopicChangeRequired).toBe(true);
  });

  it("duas seguidas no mesmo assunto: troca mesmo com subtopico sobrando", () => {
    const ctx = context([
      entry("a2", metadata({ subtopic: "Recepção" })),
      entry("a1", metadata({ subtopic: "Reserva" })),
    ]);
    expect(ctx.remainingSubtopics).toEqual(["Quarto"]);
    expect(ctx.topicStreak).toBe(2);
    expect(ctx.isTopicChangeRequired).toBe(true);
  });

  it("lista ou material quebra a sequencia", () => {
    const ctx = context([
      entry("a3", metadata({ subtopic: "Recepção" })),
      entry("a2", null),
      entry("a1", metadata({ subtopic: "Reserva" })),
    ]);
    expect(ctx.topicStreak).toBe(1);
    expect(ctx.isTopicChangeRequired).toBe(false);
  });

  it("foco em 2 seguidas fica bloqueado, menos vocabulario geral", () => {
    const history = [
      entry("a2", metadata({ focusKeys: ["vocabulary", "adjectives"] })),
      entry("a1", metadata({ focusKeys: ["adjectives", "vocabulary"] })),
    ];
    expect(findBlockedFocusKeys(history)).toEqual(["adjectives"]);
    expect(findBlockedFocusKeys(history.slice(0, 1))).toEqual([]);
  });
});

describe("travas da chamada 2", () => {
  const free = [entry("a1", metadata())];

  it("continue com troca obrigatoria e recusado", () => {
    const ctx = context([
      entry("a2", metadata()),
      entry("a1", metadata({ subtopic: "Reserva" })),
    ]);
    expect(resolveTopicSuggestion(result(), ctx)).toBe("continue_blocked");
  });

  it("assunto ja praticado e recusado, com outra caixa e acento", () => {
    const ctx = context(free);
    expect(
      resolveTopicSuggestion(
        result({ topicMode: "new_topic", topic: "CHECK-IN NO HOTÉL" }),
        ctx,
      ),
    ).toBe("topic_practiced");
    expect(resolveTopicSuggestion(result({ topicMode: "new_topic" }), ctx)).toBe(
      "missing_topic",
    );
  });

  it("foco bloqueado sai; sem nenhum, volta o padrao", () => {
    const ctx = context([
      entry("a2", metadata({ focusKeys: ["adjectives"] })),
      entry("a1", metadata({ topic: "Aeroporto", focusKeys: ["adjectives"] })),
    ]);
    const draft = resolveTopicSuggestion(
      result({ focusKeys: ["adjectives", "invalid"] }),
      ctx,
    );
    expect(typeof draft !== "string" && draft.focusKeys).toEqual(["vocabulary"]);
  });

  it("continue escolhe em codigo o primeiro subtopico que resta", () => {
    const ctx = context(free);
    const draft = resolveTopicSuggestion(result(), ctx);
    if (typeof draft === "string") throw new Error(draft);
    const suggestion = completeTopicSuggestion({
      draft,
      context: ctx,
      moderatedSubtopics: null,
      evidence: evidence("a1"),
      level: "basic",
      model: "m",
      generatedAt: NOW,
    });
    expect(suggestion).toMatchObject({
      kind: "topic",
      topicMode: "continue",
      topic: "Check-in no hotel",
      subtopic: "Reserva",
      domainKey: "travel",
    });
  });

  it("assunto novo reprovado na moderacao fica vazio", () => {
    const ctx = context(free);
    const draft = resolveTopicSuggestion(
      result({ topicMode: "new_topic", topic: "Aeroporto" }),
      ctx,
    );
    if (typeof draft === "string") throw new Error(draft);
    const params = { draft, context: ctx, evidence: evidence("a1"), level: "basic" as const, model: "m", generatedAt: NOW };
    expect(completeTopicSuggestion({ ...params, moderatedSubtopics: null })).toBe(
      "moderation_rejected",
    );
    expect(
      completeTopicSuggestion({ ...params, moderatedSubtopics: ["Embarque", "Bagagem"] }),
    ).toMatchObject({ topic: "Aeroporto", subtopic: "Embarque", subtopics: ["Embarque", "Bagagem"] });
  });

  it("termos re-semeados vao junto para o assunto novo", () => {
    const ctx = context(free, [
      evidence("a1", { diagnosis: { reviewTerms: reviewTerms(["c1", "c2", "c3", "c4"]) } }),
    ]);
    const draft = resolveTopicSuggestion(
      result({ topicMode: "new_topic", topic: "Aeroporto", reseedIndexes: [2] }),
      ctx,
    );
    expect(typeof draft !== "string" && draft.reseedTerms.map((t) => t.contentItemId)).toEqual([
      "c2",
      "c1",
      "c3",
    ]);
  });
});

describe("eixos", () => {
  it("atividade que nao exercitou o eixo sai como nao praticada", () => {
    const axes = buildAxes([
      evidence("a1", {
        aggregates: { format: [{ format: "audio_transcription", right: 2, partial: 0, wrong: 3 }] },
        diagnosis: { gaps: [{ errorClass: "homophone", terms: [] }] },
      }),
      evidence("a2", { aggregates: { format: [{ format: "word_order", right: 5, partial: 0, wrong: 0 }] } }),
    ]);
    const listening = axes.find((a) => a.axis === "skill" && a.skill === "listening");
    expect(listening?.byActivity.map((c) => c.practiced)).toEqual([true, false]);
    const homophone = axes.find((a) => a.axis === "error_class" && a.errorClass === "homophone");
    expect(homophone?.byActivity.map((c) => c.practiced)).toEqual([true, false]);
    expect(axes.some((a) => a.axis === "skill" && a.skill === "production")).toBe(false);
  });
});

describe("nao revistos", () => {
  it("entram depois dos que falharam, sem repetir termo, com os formatos que ja tiveram", () => {
    const candidates = buildReseedCandidates(
      [evidence("a1", { diagnosis: { reviewTerms: [{ line: 1, contentItemId: "c1", term: "Booking" }] } })],
      [
        { contentItemId: "c9", term: "booking", formats: ["choice"] },
        { contentItemId: "c2", term: "Lobby", formats: ["recall"] },
      ],
    );
    expect(candidates.map((c) => [c.contentItemId, c.avoidFormats])).toEqual([
      ["c1", []],
      ["c2", ["recall"]],
    ]);
  });

  it("agrupa as perguntas por item e le o termo do conteudo", () => {
    const items = [
      { id: "c1", order: 0, term: "lobby", meaning: "saguão", termVariants: [], meaningVariants: [], hint: null, raw: null },
    ];
    expect(
      toUnreviewedItems(
        [
          { contentItemId: "c1", questionFormat: "choice" },
          { contentItemId: "c1", questionFormat: "recall" },
          { contentItemId: null, questionFormat: "choice" },
        ],
        items,
      ),
    ).toEqual([{ contentItemId: "c1", term: "lobby", formats: ["choice", "recall"] }]);
  });
});

describe("reforco no mesmo assunto", () => {
  const failing = evidence("a1", { diagnosis: { reviewTerms: reviewTerms(["c1", "c2"]) } });

  it("mesmo assunto e proximo subtopico, sem modelo, mesmo com a trava de assunto", () => {
    const history = [
      entry("a1", metadata({ subtopic: "Recepção" })),
      entry("a0", metadata({ subtopic: "Reserva" })),
    ];
    const ctx = context(history, [failing]);
    expect(ctx.isTopicChangeRequired).toBe(true);
    const suggestion = buildReinforceSuggestion({ context: ctx, evidence: failing, level: "basic", generatedAt: NOW });
    expect(suggestion).toEqual(
      expect.objectContaining({
        purpose: "reinforce",
        topicMode: "continue",
        topic: "Check-in no hotel",
        subtopic: "Quarto",
        model: null,
      }),
    );
    expect(typeof suggestion !== "string" && suggestion.reseedTerms).toHaveLength(2);
  });

  it("sem subtopico novo repete o atual; sem termo recusa", () => {
    const history = [entry("a1", metadata({ subtopics: ["Recepção"], subtopic: "Recepção" }))];
    const suggestion = buildReinforceSuggestion({
      context: context(history, [failing]),
      evidence: failing,
      level: "basic",
      generatedAt: NOW,
    });
    expect(typeof suggestion !== "string" && suggestion.subtopic).toBe("Recepção");
    expect(
      buildReinforceSuggestion({ context: context(history), evidence: evidence("a1"), level: "basic", generatedAt: NOW }),
    ).toBe("no_reseed_terms");
  });

  it("teto de 2 reforcos seguidos no assunto", () => {
    const reinforced = metadata({ suggestionPurpose: "reinforce" });
    expect(countReinforceStreak([entry("a2", reinforced), entry("a1", reinforced), entry("a0", metadata())], reinforced)).toBe(2);
    expect(isReinforceAllowed([entry("a2", reinforced), entry("a1", reinforced)], reinforced)).toBe(false);
    expect(isReinforceAllowed([entry("a2", reinforced), entry("a1", metadata())], reinforced)).toBe(true);
    expect(countReinforceStreak([entry("a2", metadata({ topic: "Aeroporto", suggestionPurpose: "reinforce" }))], reinforced)).toBe(0);
  });
});

describe("revalidacao no uso", () => {
  function stored(overrides: Partial<TopicSuggestion> = {}): TopicSuggestion {
    return {
      kind: "topic",
      version: ACTIVITY_SUGGESTION_VERSION,
      purpose: "advance",
      generatedAt: NOW.toISOString(),
      diagnosisGeneratedAt: NOW.toISOString(),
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

  it("assunto praticado a mao depois da sugestao invalida", () => {
    const history = [
      entry("a2", metadata({ topic: "Aeroporto", subtopic: "Embarque" })),
      entry("a1", metadata()),
    ];
    const ctx = context([history[1], history[0]]);
    expect(revalidateTopicSuggestion(stored(), ctx)).toBe("topic_practiced");
    expect(revalidateTopicSuggestion(stored(), context([entry("a1", metadata())]))).toBeNull();
  });

  it("continuar com subtopico ja praticado ou foco bloqueado invalida", () => {
    const continued = stored({ topicMode: "continue", topic: "Check-in no hotel", subtopic: "Reserva" });
    const practiced = context([entry("a2", metadata({ subtopic: "Reserva" })), entry("a1", metadata())]);
    expect(revalidateTopicSuggestion(continued, practiced)).toBe("continue_blocked");
    const once = context([entry("a2", metadata({ topic: "Outro", subtopic: "X" })), entry("a1", metadata({ subtopic: "Reserva" }))]);
    expect(revalidateTopicSuggestion(stored({ topicMode: "new_topic", topic: "Outro novo", subtopic: "Y", focusKeys: ["phrasal_verbs"] }), {
      ...once,
      blockedFocusKeys: ["phrasal_verbs"],
    })).toBe("focus_blocked");
  });

  it("reforco nao e revalidado", () => {
    expect(revalidateTopicSuggestion(stored({ purpose: "reinforce", topic: "Check-in no hotel" }), context([entry("a1", metadata())]))).toBeNull();
  });
});
