import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));
vi.mock("../repo/questions.repo", () => ({
  countAnsweredQuestions: vi.fn(),
  countReviewedQuestions: vi.fn(),
}));

import {
  countAnsweredQuestions,
  countReviewedQuestions,
} from "../repo/questions.repo";
import { resolveAnswerMilestone } from "./activity-progress-service";

const activity = { id: "activity_1", userId: "user_1", questionLimit: 25 };

describe("resolveAnswerMilestone", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(countAnsweredQuestions).mockResolvedValue(13);
    vi.mocked(countReviewedQuestions).mockResolvedValue(13);
  });

  it("primeira rodada conta respondidas", async () => {
    const message = await resolveAnswerMilestone({
      activity,
      round: "first_round",
    });
    expect(message?.progressMilestone).toBe("first_round_half");
    expect(message?.text).toContain("13 de 25");
    expect(countReviewedQuestions).not.toHaveBeenCalled();
  });

  it("revisao conta revisadas", async () => {
    const message = await resolveAnswerMilestone({ activity, round: "review" });
    expect(message?.progressMilestone).toBe("review_half");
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
