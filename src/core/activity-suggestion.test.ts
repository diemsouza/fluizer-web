import { describe, expect, it } from "vitest";
import type { ActivitySuggestionResult } from "../lib/llm-schemas";
import type { GeneratedDocMetadata } from "../types/domain";
import type { ActivityAggregates, ErrorSample } from "./activity-aggregates";
import type { ActivitySummary } from "./activity-summary";
import {
  ACTIVITY_SUGGESTION_VERSION,
  buildAxes,
  buildReseedCandidates,
  buildSuggestionContext,
  buildSuggestionInput,
  completeSuggestion,
  findBlockedFocusKeys,
  hasSuggestionErrors,
  hasSuggestionEvidence,
  isSuggestionCurrent,
  listPracticedTopics,
  resolveSuggestionDraft,
  revalidateSuggestion,
  type ActivitySuggestion,
  type SuggestionContext,
  type SuggestionDraft,
  type SuggestionEvidence,
  type SuggestionHistoryEntry,
  type SuggestionSource,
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
    domainKey: null,
    topic: "Pedir informação na rua",
    focusKeys: ["vocabulary"],
    reseedIndexes: [],
    errorPattern: null,
    ...overrides,
  };
}

function lexical(...ids: string[]): ActivityAggregates["lexical"] {
  return ids.map((id) => ({
    contentItemId: id,
    term: `term ${id}`,
    meaning: "x",
    wrong: 1,
    partial: 0,
    formats: ["recall"],
  }));
}

function sample(term: string, answer = "in the bus", correction = "on the bus"): ErrorSample {
  return { term, errorClass: null, answer, correction };
}

function source(overrides: Partial<SuggestionSource> = {}): SuggestionSource {
  return { metadata: metadata(), title: "Check-in no hotel", terms: [], ...overrides };
}

function context(
  overrides: Partial<Parameters<typeof buildSuggestionContext>[0]> = {},
): SuggestionContext {
  return buildSuggestionContext({
    source: source(),
    history: [entry("a1", metadata())],
    newestFirst: [evidence("a1")],
    nextItemCount: 25,
    ...overrides,
  });
}

function draftOf(res: ActivitySuggestionResult, ctx: SuggestionContext): SuggestionDraft {
  const draft = resolveSuggestionDraft(res, ctx);
  if (typeof draft === "string") throw new Error(draft);
  return draft;
}

function stored(overrides: Partial<ActivitySuggestion> = {}): ActivitySuggestion {
  return {
    version: ACTIVITY_SUGGESTION_VERSION,
    generatedAt: NOW.toISOString(),
    diagnosisGeneratedAt: diagnosis().generatedAt,
    level: "basic",
    model: "m",
    domainKey: "travel",
    topic: "Aeroporto",
    subtopics: ["Embarque"],
    focusKeys: ["vocabulary"],
    reseedTerms: [],
    errorPattern: null,
    ...overrides,
  };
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

  it("antes do card, vale so no mesmo diagnostico; depois fica fixa", () => {
    const redone = { diagnosis: diagnosis({ generatedAt: "2026-12-22T00:00:00.000Z" }), suggestion: stored() };
    expect(isSuggestionCurrent({ diagnosis: diagnosis(), suggestion: stored() }, false)).toBe(true);
    expect(isSuggestionCurrent(redone, false)).toBe(false);
    expect(isSuggestionCurrent(redone, true)).toBe(true);
  });

  it("de outra versao nunca vale", () => {
    const suggestion = stored({ version: ACTIVITY_SUGGESTION_VERSION - 1 });
    expect(isSuggestionCurrent({ diagnosis: diagnosis(), suggestion }, true)).toBe(false);
  });
});

describe("termos errados", () => {
  it("vem dos erros do agregado, com os formatos a evitar", () => {
    const candidates = buildReseedCandidates(
      [evidence("a1", { aggregates: { lexical: lexical("c1") } })],
      ["term c1"],
    );
    expect(candidates).toEqual([
      { index: 1, activityId: "a1", contentItemId: "c1", term: "term c1", avoidFormats: ["recall"] },
    ]);
  });

  it("de atividade anterior, o que ja voltou na atual nao volta de novo", () => {
    const candidates = buildReseedCandidates(
      [evidence("a2"), evidence("a1", { aggregates: { lexical: lexical("c1", "c2") } })],
      ["Term C1"],
    );
    expect(candidates.map((c) => c.contentItemId)).toEqual(["c2"]);
  });

  it("indicados primeiro e no maximo 7 de 25", () => {
    const ids = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8", "c9"];
    const ctx = context({ newestFirst: [evidence("a1", { aggregates: { lexical: lexical(...ids) } })] });
    const { reseedTerms } = draftOf(result({ reseedIndexes: [9, 99, 9] }), ctx);
    expect(reseedTerms.map((t) => t.contentItemId)).toEqual(["c9", "c1", "c2", "c3", "c4", "c5", "c6"]);
  });
});

describe("padrao de erro", () => {
  const samples = [
    sample("on the bus"),
    sample("at work", "in work", "at work"),
    sample("On the Bus", "in bus", "on the bus"),
  ];
  const ctx = context({
    newestFirst: [
      evidence("a1", { aggregates: { errorSamples: samples, lexical: lexical("c1", "c2", "c3", "c4", "c5") } }),
    ],
  });
  const pattern = (exampleIndexes: number[]) =>
    draftOf(result({ errorPattern: { description: "troca in, on e at", exampleIndexes } }), ctx);

  it("um exemplo, exemplo inexistente ou o mesmo termo duas vezes nao e padrao", () => {
    expect(pattern([1]).errorPattern).toBeNull();
    expect(pattern([1, 40]).errorPattern).toBeNull();
    expect(pattern([1, 3]).errorPattern).toBeNull();
  });

  it("dois termos diferentes viram padrao e tomam 3 das 7 vagas", () => {
    const draft = pattern([1, 2]);
    expect(draft.errorPattern).toEqual({
      description: "troca in, on e at",
      examples: [
        { answer: "in the bus", correction: "on the bus" },
        { answer: "in work", correction: "at work" },
      ],
    });
    expect(draft.reseedTerms).toHaveLength(4);
  });

  it("com ou sem erros", () => {
    expect(hasSuggestionErrors(stored())).toBe(false);
    expect(hasSuggestionErrors(stored({ errorPattern: { description: "x", examples: [] } }))).toBe(true);
  });
});

describe("entrada de tamanho estavel", () => {
  it("corta exemplos, candidatos e assuntos", () => {
    const big = {
      errorSamples: Array.from({ length: 10 }, (_, i) => sample(`t${i}`)),
      lexical: lexical(...Array.from({ length: 25 }, (_, i) => `c${i}`)),
    };
    const newestFirst = [
      evidence("a3", { aggregates: big }),
      evidence("a2", { aggregates: big }),
      evidence("a1", { aggregates: big }),
    ];
    const history = Array.from({ length: 80 }, (_, i) => entry(`h${i}`, metadata({ topic: `Assunto ${i}` })));
    const input = buildSuggestionInput(context({ newestFirst, history }), newestFirst);
    expect(input.errorSamples).toHaveLength(15);
    expect(input.reseedCandidates).toHaveLength(15);
    expect(input.practicedTopics).toHaveLength(30);
    expect(input.domainOptions).toEqual([]);
  });

  it("lista ou material manda titulo, ate 15 termos e os objetivos", () => {
    const terms = Array.from({ length: 40 }, (_, i) => `t${i}`);
    const ctx = context({ source: source({ metadata: null, title: "Aula 3", terms }) });
    const input = buildSuggestionInput(ctx, [evidence("a1")]);
    expect(input.current).toMatchObject({ topic: null, title: "Aula 3" });
    expect(input.current.terms).toHaveLength(15);
    expect(input.domainOptions).toHaveLength(4);
  });
});

describe("travas", () => {
  it("lista os assuntos praticados uma vez, sem acento nem caixa", () => {
    expect(
      listPracticedTopics([
        entry("a3", metadata({ topic: "Aeroporto" })),
        entry("a2", metadata({ topic: "AEROPÓRTO" })),
        entry("a1", null),
      ]),
    ).toEqual(["Aeroporto"]);
  });

  it("assunto praticado, vazio ou com mais de 6 palavras e recusado", () => {
    const reject = (topic: string) => resolveSuggestionDraft(result({ topic }), context());
    expect(reject("CHECK-IN NO HOTÉL.")).toBe("topic_practiced");
    expect(reject(" ")).toBe("missing_topic");
    expect(reject("um dois tres quatro cinco seis sete")).toBe("title_too_long");
    expect(typeof reject("um dois tres quatro cinco seis")).toBe("object");
  });

  it("objetivo e o da atividade; em lista vem do modelo e precisa existir", () => {
    expect(draftOf(result({ domainKey: "work" }), context()).domainKey).toBe("travel");
    const list = context({ source: source({ metadata: null }) });
    expect(draftOf(result({ domainKey: "work" }), list).domainKey).toBe("work");
    expect(resolveSuggestionDraft(result({ domainKey: "invalid" }), list)).toBe("no_domain");
    expect(resolveSuggestionDraft(result(), list)).toBe("no_domain");
  });

  it("foco bloqueado sai; sem nenhum, volta o padrao", () => {
    const history = [
      entry("a2", metadata({ focusKeys: ["adjectives"] })),
      entry("a1", metadata({ focusKeys: ["adjectives"] })),
    ];
    const draft = draftOf(result({ focusKeys: ["adjectives", "invalid"] }), context({ history }));
    expect(draft.focusKeys).toEqual(["vocabulary"]);
  });

  it("reprovado na moderacao fica vazio", () => {
    const params = {
      draft: draftOf(result(), context()),
      evidence: evidence("a1"),
      level: "basic" as const,
      model: "m",
      generatedAt: NOW,
    };
    expect(completeSuggestion({ ...params, subtopics: null })).toBe("moderation_rejected");
    expect(completeSuggestion({ ...params, subtopics: ["Mapa"] })).toMatchObject({
      topic: "Pedir informação na rua",
      subtopics: ["Mapa"],
      version: ACTIVITY_SUGGESTION_VERSION,
    });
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

describe("revalidacao no uso", () => {
  it("assunto praticado a mao ou foco bloqueado depois da sugestao invalida", () => {
    expect(revalidateSuggestion(stored(), [entry("a1", metadata())])).toBeNull();
    expect(revalidateSuggestion(stored(), [entry("a2", metadata({ topic: "aeroporto" }))])).toBe(
      "topic_practiced",
    );
    const focused = metadata({ focusKeys: ["adjectives"] });
    expect(
      revalidateSuggestion(stored({ focusKeys: ["adjectives"] }), [entry("a2", focused), entry("a1", focused)]),
    ).toBe("focus_blocked");
  });
});
