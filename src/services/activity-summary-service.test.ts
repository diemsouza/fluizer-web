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
vi.mock("../repo/messages.repo", () => ({
  findUserMessagesByActivityIntent: vi.fn(),
}));

import { MIN_VALID_ANSWERS_FOR_MILESTONE } from "../core/activity-aggregates";
import {
  findActivityAggregateContext,
  updateActivityScore,
} from "../repo/activities.repo";
import { findUserMessagesByActivityIntent } from "../repo/messages.repo";
import {
  findQuestionScoresByActivity,
  findQuestionsForAggregates,
} from "../repo/questions.repo";
import {
  buildActivityAggregates,
  closeActivityAggregates,
  tryCloseActivityAggregates,
  trySaveMilestoneAggregates,
} from "./activity-summary-service";

type AggregateRow = Awaited<
  ReturnType<typeof findQuestionsForAggregates>
>[number];

const CONTEXT = {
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
    rating: null,
    ratingKind: null,
    metadata: null,
    snapshots: [],
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(findQuestionScoresByActivity).mockResolvedValue([
    { score: 5 },
    { score: 2 },
  ]);
  vi.mocked(findActivityAggregateContext).mockResolvedValue(CONTEXT);
  vi.mocked(findQuestionsForAggregates).mockResolvedValue([]);
  vi.mocked(findUserMessagesByActivityIntent).mockResolvedValue([]);
  tx.activity.findFirst.mockResolvedValue({ summaryData: null });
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

  it("preserva a chave summary", async () => {
    tx.activity.findFirst.mockResolvedValue({
      summaryData: { summary: { text: "x" }, aggregates: { version: 0 } },
    });
    const aggregates = await closeActivityAggregates("activity_1", "user_1");
    expect(tx.activity.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { summaryData: { summary: { text: "x" }, aggregates } },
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

describe("trySaveMilestoneAggregates", () => {
  it("abaixo do minimo grava so a nota", async () => {
    vi.mocked(findQuestionsForAggregates).mockResolvedValue(
      answeredRows(MIN_VALID_ANSWERS_FOR_MILESTONE - 1),
    );
    await trySaveMilestoneAggregates("activity_1", "user_1");
    expect(updateActivityScore).toHaveBeenCalledWith("activity_1", 3.5);
    expect(tx.activity.updateMany).not.toHaveBeenCalled();
  });

  it("no minimo grava parcial com as respostas cobertas", async () => {
    vi.mocked(findQuestionsForAggregates).mockResolvedValue(
      answeredRows(MIN_VALID_ANSWERS_FOR_MILESTONE),
    );
    await trySaveMilestoneAggregates("activity_1", "user_1");
    const { data } = tx.activity.updateMany.mock.calls[0][0];
    expect(data.summaryData.aggregates).toMatchObject({
      isPartial: true,
      coverage: {
        questionsDelivered: 13,
        validAnswers: MIN_VALID_ANSWERS_FOR_MILESTONE,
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
