import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = vi.hoisted(() => ({
  activity: { findFirst: vi.fn(), updateMany: vi.fn() },
}));

vi.mock("../repo/activities.repo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../repo/activities.repo")>()),
  findActivityAggregateContext: vi.fn(),
  updateActivityScore: vi.fn(),
}));
vi.mock("../repo/serializable", () => ({
  runSerializable: (fn: (client: typeof tx) => unknown) => fn(tx),
}));
vi.mock("../repo/questions.repo", () => ({
  findQuestionScoresByActivity: vi.fn(),
  findQuestionsForAggregates: vi.fn(),
}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../vendors/llm.vendor", () => ({ generateActivitySummary: vi.fn() }));
vi.mock("../repo/messages.repo", () => ({
  findUserMessagesByActivityIntent: vi.fn(),
}));

import { after } from "next/server";
import { MIN_VALID_QUESTIONS_FOR_MILESTONE } from "../core/activity-aggregates";
import {
  findActivityAggregateContext,
  updateActivityScore,
} from "../repo/activities.repo";
import { findUserMessagesByActivityIntent } from "../repo/messages.repo";
import {
  findQuestionScoresByActivity,
  findQuestionsForAggregates,
} from "../repo/questions.repo";
import { generateActivitySummary } from "../vendors/llm.vendor";
import {
  buildActivityAggregates,
  closeActivityAggregates,
  closeActivitySummary,
  previewActivitySummary,
  tryCloseActivityAggregates,
  trySaveMilestoneAggregates,
} from "./activity-summary-service";

type AggregateRow = Awaited<
  ReturnType<typeof findQuestionsForAggregates>
>[number];

const CONTEXT = {
  docId: "doc_1",
  userLevel: "basic" as const,
  questionCount: 13,
  roundCompleted: false,
  completedAt: null,
  doc: { metadata: null },
};

function answeredRows(count: number): AggregateRow[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `q${index}`,
    contentItemId: null,
    term: null,
    meaning: null,
    attemptCount: 1,
    answeredAt: new Date(),
    questionFormat: "recall",
    status: "right",
    evalTipClass: null,
    answer: null,
    answerKeys: [],
    feedbackText: null,
    rating: null,
    ratingKind: null,
    metadata: null,
    snapshots: [],
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(findQuestionScoresByActivity).mockResolvedValue([
    { score: 5, reviewedAt: null },
    { score: 2, reviewedAt: null },
  ]);
  vi.mocked(findActivityAggregateContext).mockResolvedValue(CONTEXT);
  vi.mocked(findQuestionsForAggregates).mockResolvedValue([]);
  vi.mocked(findUserMessagesByActivityIntent).mockResolvedValue([]);
  tx.activity.findFirst.mockResolvedValue({ learningData: null });
});

describe("closeActivityAggregates", () => {
  it("grava a nota recalculada antes de ler a evidencia", async () => {
    const aggregates = await closeActivityAggregates("activity_1", "user_1");
    expect(updateActivityScore).toHaveBeenCalledWith("activity_1", 3.5);
    expect(aggregates?.score).toBe(3.5);
    expect(
      vi.mocked(updateActivityScore).mock.invocationCallOrder[0],
    ).toBeLessThan(
      vi.mocked(findQuestionsForAggregates).mock.invocationCallOrder[0],
    );
  });

  it("grava sem minimo de respostas validas", async () => {
    await closeActivityAggregates("activity_1", "user_1");
    expect(tx.activity.updateMany).toHaveBeenCalledOnce();
  });

  it.each([
    [true, { roundCompleted: false, completedAt: null }],
    [false, { roundCompleted: true, completedAt: new Date() }],
    [false, { roundCompleted: false, completedAt: new Date() }],
    [false, { roundCompleted: true, completedAt: null }],
  ])("isPartial %s com %o", async (isPartial, state) => {
    vi.mocked(findActivityAggregateContext).mockResolvedValue({
      ...CONTEXT,
      ...state,
    });
    const aggregates = await closeActivityAggregates("activity_1", "user_1");
    expect(aggregates?.isPartial).toBe(isPartial);
  });

  it("preserva a chave diagnosis", async () => {
    tx.activity.findFirst.mockResolvedValue({
      learningData: { diagnosis: { text: "x" }, aggregates: { version: 0 } },
    });
    const aggregates = await closeActivityAggregates("activity_1", "user_1");
    expect(tx.activity.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { learningData: { diagnosis: { text: "x" }, aggregates } },
      }),
    );
  });
});

describe("buildActivityAggregates", () => {
  it("nao grava nada", async () => {
    await buildActivityAggregates("activity_1", "user_1");
    expect(updateActivityScore).not.toHaveBeenCalled();
    expect(tx.activity.updateMany).not.toHaveBeenCalled();
  });
});

describe("tryCloseActivityAggregates", () => {
  it("falha e logada, sem propagar", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(findQuestionsForAggregates).mockRejectedValue(new Error("db"));
    await tryCloseActivityAggregates("activity_1", "user_1");
    expect(log).toHaveBeenCalledOnce();
  });
});

const GENERATION = {
  result: { strengths: [], gaps: [], reviewLines: [1], formatReadings: [] },
  rawOutput: "{}",
  model: "cheap-model",
  error: null,
};

async function runAfterCallback(): Promise<void> {
  const [callback] = vi.mocked(after).mock.calls[0];
  if (typeof callback === "function") await callback();
}

describe("resumo da atividade", () => {
  beforeEach(() => {
    vi.mocked(findQuestionsForAggregates).mockResolvedValue(answeredRows(2));
    vi.mocked(generateActivitySummary).mockResolvedValue(GENERATION);
  });

  it("no fechamento sai em after, preservando aggregates", async () => {
    await tryCloseActivityAggregates("activity_1", "user_1");
    expect(generateActivitySummary).not.toHaveBeenCalled();
    tx.activity.findFirst.mockResolvedValue({
      learningData: { aggregates: { version: 3 } },
    });
    await runAfterCallback();
    const { data } = tx.activity.updateMany.mock.calls[1][0];
    expect(data.learningData).toMatchObject({
      aggregates: { version: 3 },
      diagnosis: { model: "cheap-model", confidence: "low" },
    });
  });

  it("falha do modelo mantem o resumo anterior", async () => {
    vi.mocked(generateActivitySummary).mockResolvedValue({
      ...GENERATION,
      result: null,
      error: "timeout",
    });
    await tryCloseActivityAggregates("activity_1", "user_1");
    await runAfterCallback();
    expect(tx.activity.updateMany).toHaveBeenCalledOnce();
  });

  it("excecao no modelo e logada, sem propagar", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    log.mockClear();
    vi.mocked(generateActivitySummary).mockRejectedValue(new Error("llm"));
    await tryCloseActivityAggregates("activity_1", "user_1");
    await runAfterCallback();
    expect(log).toHaveBeenCalledOnce();
  });

  it("sem pergunta valida nao chama o modelo", async () => {
    vi.mocked(findQuestionsForAggregates).mockResolvedValue([]);
    const closed = await closeActivitySummary("activity_1", "user_1");
    expect(generateActivitySummary).not.toHaveBeenCalled();
    expect(closed?.summary).toBeNull();
  });

  it("closeActivitySummary grava agregado e resumo e devolve o resultado", async () => {
    const closed = await closeActivitySummary("activity_1", "user_1");
    const saved = tx.activity.updateMany.mock.calls.map(
      ([{ data }]) => data.learningData,
    );
    expect(closed?.summary?.reviewTerms).toHaveLength(1);
    expect(saved).toEqual([
      { aggregates: closed?.aggregates },
      { diagnosis: closed?.summary },
    ]);
  });

  it("preview chama o modelo e nao grava nada", async () => {
    const preview = await previewActivitySummary("activity_1", "user_1");
    expect(preview?.summary).not.toBeNull();
    expect(updateActivityScore).not.toHaveBeenCalled();
    expect(tx.activity.updateMany).not.toHaveBeenCalled();
  });

  it("a metade da rodada nunca chama o modelo", async () => {
    await trySaveMilestoneAggregates("activity_1", "user_1");
    expect(after).not.toHaveBeenCalled();
    expect(generateActivitySummary).not.toHaveBeenCalled();
  });
});

describe("trySaveMilestoneAggregates", () => {
  it("abaixo do minimo grava so a nota", async () => {
    vi.mocked(findQuestionsForAggregates).mockResolvedValue(
      answeredRows(MIN_VALID_QUESTIONS_FOR_MILESTONE - 1),
    );
    await trySaveMilestoneAggregates("activity_1", "user_1");
    expect(updateActivityScore).toHaveBeenCalledWith("activity_1", 3.5);
    expect(tx.activity.updateMany).not.toHaveBeenCalled();
  });

  it("tentativa repetida nao conta para o minimo", async () => {
    const rows = answeredRows(MIN_VALID_QUESTIONS_FOR_MILESTONE / 2);
    vi.mocked(findQuestionsForAggregates).mockResolvedValue(
      rows.map((row) => ({
        ...row,
        attemptCount: 2,
        snapshots: [
          {
            answeredAt: new Date(),
            questionFormat: "gap_fill",
            status: "right",
            rating: null,
            snapshotData: {},
          },
        ],
      })),
    );
    await trySaveMilestoneAggregates("activity_1", "user_1");
    expect(tx.activity.updateMany).not.toHaveBeenCalled();
  });

  it("no minimo grava parcial com as respostas cobertas", async () => {
    vi.mocked(findQuestionsForAggregates).mockResolvedValue(
      answeredRows(MIN_VALID_QUESTIONS_FOR_MILESTONE),
    );
    await trySaveMilestoneAggregates("activity_1", "user_1");
    const { data } = tx.activity.updateMany.mock.calls[0][0];
    expect(data.learningData.aggregates).toMatchObject({
      isPartial: true,
      coverage: {
        questionsDelivered: 13,
        validQuestions: MIN_VALID_QUESTIONS_FOR_MILESTONE,
      },
    });
  });

  it("falha e logada, sem propagar", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    log.mockClear();
    vi.mocked(findQuestionsForAggregates).mockRejectedValue(new Error("db"));
    await trySaveMilestoneAggregates("activity_1", "user_1");
    expect(log).toHaveBeenCalledOnce();
  });
});
