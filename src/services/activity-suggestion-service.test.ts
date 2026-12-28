import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lateTasks = vi.hoisted((): (() => Promise<void>)[] => []);

vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => lateTasks.push(task),
}));
vi.mock("../repo/activities.repo", () => ({
  findActivitySuggestionContext: vi.fn(),
  findActivityTopicHistory: vi.fn(),
  findLatestActivityId: vi.fn(),
  findLatestUnusedSuggestionActivityId: vi.fn(),
  findPreviousActivityLearningData: vi.fn(),
  markActivitySuggestionUsed: vi.fn(),
  saveActivitySuggestion: vi.fn(),
}));
vi.mock("../repo/users.repo", () => ({ findUserById: vi.fn() }));
vi.mock("../vendors/llm.vendor", () => ({
  generateActivitySuggestion: vi.fn(),
  generateTopicValidation: vi.fn(),
}));
vi.mock("./activity-summary-service", () => ({
  buildActivityAggregates: vi.fn(),
  closeActivityAggregates: vi.fn(),
  closeActivitySummary: vi.fn(),
}));

import {
  ACTIVITY_SUGGESTION_VERSION,
  type ActivitySuggestion,
} from "../core/activity-suggestion";
import {
  findActivitySuggestionContext,
  findActivityTopicHistory,
  findLatestActivityId,
  findLatestUnusedSuggestionActivityId,
  findPreviousActivityLearningData,
  saveActivitySuggestion,
} from "../repo/activities.repo";
import {
  generateActivitySuggestion,
  generateTopicValidation,
} from "../vendors/llm.vendor";
import {
  getActivityRecommendation,
  resolveCardSuggestion,
  resolveSuggestionForUse,
} from "./activity-suggestion-service";
import { closeActivityAggregates } from "./activity-summary-service";

type Context = NonNullable<Awaited<ReturnType<typeof findActivitySuggestionContext>>>;
type Generation = Awaited<ReturnType<typeof generateActivitySuggestion>>;

const STORED: ActivitySuggestion = {
  version: ACTIVITY_SUGGESTION_VERSION,
  generatedAt: "2026-12-20T10:00:00.000Z",
  diagnosisGeneratedAt: "antigo",
  level: "basic",
  model: "m",
  domainKey: "travel",
  topic: "Pedir um táxi",
  subtopics: ["Endereço"],
  focusKeys: ["vocabulary"],
  reseedTerms: [],
  errorPattern: null,
};

const GENERATED: Generation = {
  result: {
    domainKey: null,
    topic: "Pedir informação na rua",
    focusKeys: ["vocabulary"],
    reseedIndexes: [],
    errorPattern: null,
  },
  rawOutput: null,
  model: "m",
  error: null,
};

let saved: ActivitySuggestion | undefined;

function mockContext(params: { validQuestions?: number; isCardSent?: boolean } = {}): void {
  const { validQuestions = 25, isCardSent = false } = params;
  vi.mocked(findActivitySuggestionContext).mockImplementation(
    async () =>
      ({
        id: "a1",
        docId: "d1",
        createdAt: new Date(),
        userLevel: "basic",
        activitySuggestedAt: isCardSent ? new Date() : null,
        learningData: {
          aggregates: {
            coverage: { validQuestions },
            context: {},
            lexical: [{ contentItemId: "c1", term: "lobby", formats: [], wrong: 1, partial: 0 }],
            format: [],
          },
          diagnosis: { generatedAt: "novo", strengths: [], gaps: [], formatReadings: [] },
          ...(saved ? { suggestion: saved } : {}),
        },
        doc: {
          source: "generated",
          title: "Hotel",
          contentData: [],
          metadata: { domainKey: "travel", topic: "Hotel", focusKeys: ["vocabulary"] },
        },
      }) as unknown as Context,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  saved = undefined;
  lateTasks.length = 0;
  mockContext();
  vi.mocked(findActivityTopicHistory).mockResolvedValue([]);
  vi.mocked(findPreviousActivityLearningData).mockResolvedValue([]);
  vi.mocked(findLatestActivityId).mockResolvedValue("a1");
  vi.mocked(findLatestUnusedSuggestionActivityId).mockResolvedValue("a1");
  vi.mocked(generateActivitySuggestion).mockResolvedValue(GENERATED);
  vi.mocked(generateTopicValidation).mockResolvedValue({
    status: "valid",
    subtopics: ["Mapa"],
  });
  vi.mocked(saveActivitySuggestion).mockImplementation(async (_id, _user, suggestion) => {
    saved = suggestion;
  });
});

afterEach(() => vi.useRealTimers());

describe("card e modal", () => {
  it("card refaz o agregado, gera e grava; a modal mostra o mesmo sem gerar de novo", async () => {
    const card = await resolveCardSuggestion("a1", "u1");
    expect(card).toEqual({ title: "Pedir informação na rua", hasErrors: true });
    expect(closeActivityAggregates).toHaveBeenCalledWith("a1", "u1");

    // Diagnostico refeito depois do card nao troca a sugestao.
    saved = saved && { ...saved, diagnosisGeneratedAt: "antigo" };
    mockContext({ isCardSent: true });
    expect(await getActivityRecommendation("u1")).toEqual({ activityId: "a1", ...card });
    expect((await resolveSuggestionForUse("a1", "u1"))?.topic).toBe(card?.title);
    expect(generateActivitySuggestion).toHaveBeenCalledTimes(1);
  });

  it("sem base para sugerir devolve null e nao chama o modelo", async () => {
    mockContext({ validQuestions: 7 });
    expect(await resolveCardSuggestion("a1", "u1")).toBeNull();
    expect(generateActivitySuggestion).not.toHaveBeenCalled();
  });

  it("geracao que falha sai sem titulo; com uma ja gravada, usa ela", async () => {
    vi.mocked(generateActivitySuggestion).mockResolvedValue({ ...GENERATED, result: null });
    expect(await resolveCardSuggestion("a1", "u1")).toEqual({ title: null, hasErrors: false });
    saved = STORED;
    expect((await resolveCardSuggestion("a1", "u1"))?.title).toBe("Pedir um táxi");
  });

  async function resolveSlowCard(): Promise<{
    card: Awaited<ReturnType<typeof resolveCardSuggestion>>;
    finish: () => void;
  }> {
    vi.useFakeTimers();
    let finish = (): void => {};
    vi.mocked(generateActivitySuggestion).mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(GENERATED);
      }),
    );
    const pending = resolveCardSuggestion("a1", "u1");
    await vi.advanceTimersByTimeAsync(15_000);
    return { card: await pending, finish };
  }

  it("demorou: sai sem titulo e grava depois", async () => {
    const { card, finish } = await resolveSlowCard();
    expect(card?.title).toBeNull();
    expect(saved).toBeUndefined();
    finish();
    await lateTasks[0]();
    expect(saved).toMatchObject({ topic: "Pedir informação na rua" });
  });

  it("demorou com uma ja gravada: mostra ela e nao troca depois", async () => {
    saved = STORED;
    const { card } = await resolveSlowCard();
    expect(card?.title).toBe("Pedir um táxi");
    expect(lateTasks).toHaveLength(0);
  });

  it("no toque usa a gravada, mesmo com o diagnostico refeito", async () => {
    saved = STORED;
    expect((await resolveSuggestionForUse("a1", "u1"))?.topic).toBe("Pedir um táxi");
    expect(generateActivitySuggestion).not.toHaveBeenCalled();
  });
});
