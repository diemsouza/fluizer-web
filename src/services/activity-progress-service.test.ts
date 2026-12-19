import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));
vi.mock("../repo/questions.repo", () => ({
  countAnsweredQuestions: vi.fn(),
  countReviewedQuestions: vi.fn(),
}));

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("./message-sender-service", () => ({ sendAndSaveMessage: vi.fn() }));
vi.mock("./activity-summary-service", () => ({
  trySaveMilestoneAggregates: vi.fn(),
}));

import { after } from "next/server";
import type { MessageChannel } from "../types/message-channel";
import { trySaveMilestoneAggregates } from "./activity-summary-service";
import { sendAndSaveMessage } from "./message-sender-service";
import {
  countAnsweredQuestions,
  countReviewedQuestions,
} from "../repo/questions.repo";
import {
  handleAnswerMilestone,
  resolveAnswerMilestone,
} from "./activity-progress-service";

const activity = { id: "activity_1", userId: "user_1", questionLimit: 25 };

describe("resolveAnswerMilestone", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(countAnsweredQuestions).mockResolvedValue(13);
    vi.mocked(countReviewedQuestions).mockResolvedValue(13);
  });

  it("primeira rodada conta respondidas", async () => {
    const reached = await resolveAnswerMilestone({
      activity,
      round: "first_round",
    });
    expect(reached).toEqual({
      milestone: "first_round_half",
      answered: 13,
      total: 25,
    });
    expect(countReviewedQuestions).not.toHaveBeenCalled();
  });

  it("revisao conta revisadas", async () => {
    const reached = await resolveAnswerMilestone({ activity, round: "review" });
    expect(reached?.milestone).toBe("review_half");
    expect(countAnsweredQuestions).not.toHaveBeenCalled();
  });

  it("antes ou depois da metade nao avisa", async () => {
    for (const answered of [12, 14]) {
      vi.mocked(countAnsweredQuestions).mockResolvedValue(answered);
      expect(
        await resolveAnswerMilestone({ activity, round: "first_round" }),
      ).toBeNull();
    }
  });

  it("lista curta ou resposta repetida nem consulta o banco", async () => {
    expect(
      await resolveAnswerMilestone({
        activity: { ...activity, questionLimit: 10 },
        round: "first_round",
      }),
    ).toBeNull();
    expect(await resolveAnswerMilestone({ activity, round: null })).toBeNull();
    expect(countAnsweredQuestions).not.toHaveBeenCalled();
  });
});

describe("handleAnswerMilestone", () => {
  const reached = {
    milestone: "first_round_half" as const,
    answered: 13,
    total: 25,
  };
  const params = {
    channel: {} as MessageChannel,
    userId: "user_1",
    activityId: "activity_1",
    today: new Date(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("envia a mensagem e so depois agenda a agregacao", async () => {
    await handleAnswerMilestone(reached, params);
    expect(sendAndSaveMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        intent: "progress_milestone",
        message: expect.objectContaining({
          text: expect.stringContaining("13 de 25"),
          progressMilestone: "first_round_half",
        }),
      }),
    );
    expect(
      vi.mocked(sendAndSaveMessage).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(after).mock.invocationCallOrder[0]);
    expect(trySaveMilestoneAggregates).not.toHaveBeenCalled();
    const task = vi.mocked(after).mock.calls[0][0] as () => Promise<void>;
    await task();
    expect(trySaveMilestoneAggregates).toHaveBeenCalledWith(
      "activity_1",
      "user_1",
    );
  });

  it("falha ao agendar nao interrompe a pratica", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(after).mockImplementationOnce(() => {
      throw new Error("fora de request");
    });
    await handleAnswerMilestone(reached, params);
    expect(log).toHaveBeenCalledOnce();
  });
});
