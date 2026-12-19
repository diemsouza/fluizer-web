import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Activity, Doc, Question } from "../lib/prisma";
import type { ContentItem } from "../types/content-item";
import type { MessageChannel } from "../types/message-channel";

vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));
vi.mock("../repo/activities.repo", () => ({
  findCurrentActivityByUser: vi.fn(),
  findEligibleActivities: vi.fn(),
  incrementActivityFormatFallback: vi.fn(),
  incrementActivityQuestionCount: vi.fn(),
  updateActivity: vi.fn(),
}));
vi.mock("../repo/docs.repo", () => ({
  findDocById: vi.fn(),
  findPendingDocByUser: vi.fn(),
  findStalePendingDocs: vi.fn(),
  updateDoc: vi.fn(),
}));
vi.mock("../repo/questions.repo", () => ({
  countQuestionFormatsByActivity: vi.fn(),
  createQuestions: vi.fn(),
  findLatestUnansweredQuestion: vi.fn(),
  findNextGeneralQuestion: vi.fn(),
  findNextUnansweredQuestion: vi.fn(),
  findQuestionById: vi.fn(),
  findQuestionSnapshotFormats: vi.fn(),
  findSm2EligibleQuestion: vi.fn(),
  findUsedContentItemIds: vi.fn(),
  reopenQuestion: vi.fn(),
}));
vi.mock("../repo/users.repo", () => ({ findUserById: vi.fn() }));
vi.mock("../vendors/llm.vendor", () => ({ generateNextQuestion: vi.fn() }));
vi.mock("./question-image-service", () => ({ storeQuestionImage: vi.fn() }));
vi.mock("./question-audio-service", () => ({ storeQuestionAudio: vi.fn() }));
vi.mock("./activity-service", () => ({ buildRoundCompletedSummary: vi.fn() }));
vi.mock("./activity-summary-service", () => ({
  tryCloseActivityAggregates: vi.fn(),
}));
vi.mock("./message-sender-service", () => ({
  sendAndSaveMessage: vi.fn(),
  waitBeforeSend: vi.fn(),
}));

import { updateActivity } from "../repo/activities.repo";
import { findDocById } from "../repo/docs.repo";
import {
  findNextGeneralQuestion,
  findNextUnansweredQuestion,
  findSm2EligibleQuestion,
  findUsedContentItemIds,
  reopenQuestion,
} from "../repo/questions.repo";
import { generateNextQuestion } from "../vendors/llm.vendor";
import {
  completeRoundZero,
  isRoundPoolExhausted,
  reopenForSending,
} from "./activity-cron.service";
import { buildRoundCompletedSummary } from "./activity-service";
import { tryCloseActivityAggregates } from "./activity-summary-service";
import { sendAndSaveMessage } from "./message-sender-service";

const activity = {
  id: "activity_1",
  userId: "user_1",
  docId: "doc_1",
  lastQuestionId: null,
  questionCount: 2,
  questionLimit: 5,
  intervalMinutes: 60,
  completedAt: null,
} as Activity;

const channel = { notifyTyping: vi.fn() } as unknown as MessageChannel;

function buildQuestion(overrides: Partial<Question>): Question {
  return {
    id: "question_1",
    contentItemId: "item_1",
    status: "wrong",
    regenerate: false,
    ...overrides,
  } as Question;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("reopenForSending", () => {
  const typing = { channel };

  it("erro e parcial reenviam a mesma pergunta, sem gerar de novo", async () => {
    for (const status of ["wrong", "partial"] as const) {
      await reopenForSending(buildQuestion({ status }), activity, typing);
    }
    expect(vi.mocked(reopenQuestion).mock.calls).toEqual(
      Array(2).fill([
        { id: "question_1", userId: "user_1", activityId: "activity_1" },
      ]),
    );
    expect(findDocById).not.toHaveBeenCalled();
    expect(generateNextQuestion).not.toHaveBeenCalled();
  });

  it("geracao que falha segue com outra pergunta, sem sobrescrever", async () => {
    vi.mocked(findDocById).mockRejectedValue(new Error("falhou"));
    vi.mocked(findNextGeneralQuestion).mockResolvedValue(
      buildQuestion({ id: "question_2" }),
    );
    await reopenForSending(
      buildQuestion({ regenerate: true }),
      activity,
      typing,
    );
    expect(reopenQuestion).toHaveBeenCalledTimes(1);
    expect(reopenQuestion).toHaveBeenCalledWith({
      id: "question_2",
      userId: "user_1",
      activityId: "activity_1",
    });
  });

  it("geracao que falha sem outra elegivel reenvia a mesma", async () => {
    vi.mocked(findDocById).mockResolvedValue(null);
    vi.mocked(findNextGeneralQuestion).mockResolvedValue(null);
    await reopenForSending(buildQuestion({ status: "right" }), activity, typing);
    expect(findDocById).toHaveBeenCalled();
    expect(reopenQuestion).toHaveBeenCalledWith({
      id: "question_1",
      userId: "user_1",
      activityId: "activity_1",
    });
  });
});

describe("isRoundPoolExhausted", () => {
  const items: ContentItem[] = ["item_1", "item_2"].map((id, order) => ({
    id,
    order,
    term: `term ${id}`,
    meaning: "sentido",
    termVariants: [],
    meaningVariants: [],
    hint: null,
    raw: null,
  }));

  beforeEach(() => {
    vi.mocked(findSm2EligibleQuestion).mockResolvedValue(null);
    vi.mocked(findNextUnansweredQuestion).mockResolvedValue(null);
    vi.mocked(findDocById).mockResolvedValue({
      id: "doc_1",
      contentData: items,
    } as unknown as Doc);
  });

  it("revisao vencida ou pergunta sem resposta mantem a rodada aberta", async () => {
    const full = { ...activity, questionCount: 5 };
    vi.mocked(findSm2EligibleQuestion).mockResolvedValue(buildQuestion({}));
    expect(await isRoundPoolExhausted(full)).toBe(false);
    vi.mocked(findSm2EligibleQuestion).mockResolvedValue(null);
    vi.mocked(findNextUnansweredQuestion).mockResolvedValue(buildQuestion({}));
    expect(await isRoundPoolExhausted(full)).toBe(false);
  });

  it("limite de perguntas atingido fecha a rodada", async () => {
    expect(await isRoundPoolExhausted({ ...activity, questionCount: 5 })).toBe(
      true,
    );
  });

  it("abaixo do limite, depende de sobrar item sem pergunta", async () => {
    vi.mocked(findUsedContentItemIds).mockResolvedValue(["item_1"]);
    expect(await isRoundPoolExhausted(activity)).toBe(false);
    vi.mocked(findUsedContentItemIds).mockResolvedValue(["item_1", "item_2"]);
    expect(await isRoundPoolExhausted(activity)).toBe(true);
  });
});

describe("completeRoundZero", () => {
  const listSentIntents = (): unknown[] =>
    vi.mocked(sendAndSaveMessage).mock.calls.map(([params]) => params.intent);

  beforeEach(() => {
    vi.mocked(buildRoundCompletedSummary).mockResolvedValue({ text: "resumo" });
  });

  it("primeiro fechamento grava a data e manda resumo e aviso de fim", async () => {
    await completeRoundZero(activity, new Date(), channel);
    expect(updateActivity).toHaveBeenCalledWith(
      "activity_1",
      "user_1",
      expect.objectContaining({
        roundCompleted: true,
        completedAt: expect.any(Date),
      }),
    );
    expect(tryCloseActivityAggregates).toHaveBeenCalledWith(
      "activity_1",
      "user_1",
    );
    expect(listSentIntents()).toEqual([
      "practice_complete",
      "progress_milestone",
    ]);
  });

  it("lista que reabriu fecha de novo so com o resumo", async () => {
    await completeRoundZero(
      { ...activity, completedAt: new Date("2026-11-01") },
      new Date(),
      channel,
    );
    const [, , data] = vi.mocked(updateActivity).mock.calls[0];
    expect(data).not.toHaveProperty("completedAt");
    expect(listSentIntents()).toEqual(["practice_complete"]);
  });
});
