import { beforeEach, describe, expect, it, vi } from "vitest";
import { Activity } from "../lib/prisma";
import { MessageChannel } from "../types/message-channel";

vi.mock("../repo/activities.repo", () => ({
  findActivityForSummary: vi.fn(),
  findCurrentActivityByUser: vi.fn(),
  findLatestArchivedActivityForSummary: vi.fn(),
  updateActivity: vi.fn(),
  updateActivityScore: vi.fn(),
}));
vi.mock("../repo/questions.repo", () => ({
  findQuestionScoresByActivity: vi.fn(),
  updateQuestionMetadata: vi.fn(),
}));
vi.mock("./message-sender-service", () => ({
  sendAndSaveMessage: vi.fn(),
  waitBeforeSend: vi.fn(),
}));

vi.mock("./activity-summary-service", () => ({
  tryCloseActivityAggregates: vi.fn(),
}));
vi.mock("./activity-suggestion-service", () => ({
  resolveFeedbackOffer: vi.fn(),
}));

import { updateActivity, updateActivityScore } from "../repo/activities.repo";
import {
  findQuestionScoresByActivity,
  updateQuestionMetadata,
} from "../repo/questions.repo";
import { sendAndSaveMessage } from "./message-sender-service";
import { tryCloseActivityAggregates } from "./activity-summary-service";
import { resolveFeedbackOffer } from "./activity-suggestion-service";
import {
  archiveOrCancelActivity,
  isActivitySuggestionEligible,
  maybeSendActivitySuggestion,
  recordQuestionAudioPlayed,
} from "./activity-service";

function buildActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: "activity_1",
    userId: "user_1",
    docId: "doc_1",
    date: new Date("2026-01-01"),
    nextMessageAt: null,
    intervalMinutes: 60,
    executionCount: 0,
    waitingUser: false,
    interactionCount: 10,
    lastInteractionAt: null,
    status: "active",
    statusUpdatedAt: new Date("2026-01-01"),
    pausedAt: null,
    completedAt: null,
    intensiveUntil: null,
    questionCount: 25,
    questionLimit: 25,
    roundCompleted: true,
    activitySuggestedAt: null,
    lastQuestionId: null,
    summary: null,
    userLevel: "basic",
    title: "Atividade",
    metadata: null,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    deletedAt: null,
    ...overrides,
  } as Activity;
}

const fakeChannel = {} as MessageChannel;

function mockScores(...scores: number[]): void {
  vi.mocked(findQuestionScoresByActivity).mockResolvedValue(
    scores.map((score) => ({ score, reviewedAt: new Date("2026-01-02") })),
  );
}

function mockScoresWithPendingReview(...scores: number[]): void {
  vi.mocked(findQuestionScoresByActivity).mockResolvedValue(
    scores.map((score, index) => ({
      score,
      reviewedAt: index === 0 ? null : new Date("2026-01-02"),
    })),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.mocked(resolveFeedbackOffer).mockResolvedValue(null);
});

describe("archiveOrCancelActivity", () => {
  it("atividade praticada arquiva e gera o agregado", async () => {
    await archiveOrCancelActivity(buildActivity(), "user_1");
    expect(tryCloseActivityAggregates).toHaveBeenCalledWith(
      "activity_1",
      "user_1",
    );
  });

  it("atividade sem interacao e cancelada, sem agregado", async () => {
    await archiveOrCancelActivity(
      buildActivity({ interactionCount: 0 }),
      "user_1",
    );
    expect(updateActivity).toHaveBeenCalledWith(
      "activity_1",
      "user_1",
      expect.objectContaining({ status: "cancelled" }),
    );
    expect(tryCloseActivityAggregates).not.toHaveBeenCalled();
  });
});

describe("isActivitySuggestionEligible", () => {
  it("sem perguntas, nao elegivel e sem gravar nota", async () => {
    mockScores();
    expect(await isActivitySuggestionEligible("activity_1")).toBe(false);
    expect(updateActivityScore).not.toHaveBeenCalled();
  });

  it("media abaixo de 7, nao elegivel, mas grava a nota", async () => {
    mockScores(7, 7, 7, 6);
    expect(await isActivitySuggestionEligible("activity_1")).toBe(false);
    expect(updateActivityScore).toHaveBeenCalledWith("activity_1", 6.7);
  });

  it("media 7 com pergunta ainda nao revisada, nao elegivel, mas grava a nota", async () => {
    mockScoresWithPendingReview(6, 8, 7);
    expect(await isActivitySuggestionEligible("activity_1")).toBe(false);
    expect(updateActivityScore).toHaveBeenCalledWith("activity_1", 7);
  });

  it("media 7 com todas revisadas, elegivel", async () => {
    mockScores(6, 8, 7);
    expect(await isActivitySuggestionEligible("activity_1")).toBe(true);
    expect(updateActivityScore).toHaveBeenCalledWith("activity_1", 7);
  });

  it("pergunta sem resposta entra na media com 0", async () => {
    mockScores(10, 10, 0, 0);
    expect(await isActivitySuggestionEligible("activity_1")).toBe(false);
  });
});

describe("maybeSendActivitySuggestion", () => {
  it("nao dispara quando a ultima resposta nao foi correta", async () => {
    await maybeSendActivitySuggestion({
      activity: buildActivity(),
      userId: "user_1",
      isLastAnswerCorrect: false,
      isIntensiveMode: false,
      channel: fakeChannel,
      today: new Date(),
    });
    expect(sendAndSaveMessage).not.toHaveBeenCalled();
  });

  it("nao dispara com roundCompleted falso", async () => {
    await maybeSendActivitySuggestion({
      activity: buildActivity({ roundCompleted: false }),
      userId: "user_1",
      isLastAnswerCorrect: true,
      isIntensiveMode: false,
      channel: fakeChannel,
      today: new Date(),
    });
    expect(sendAndSaveMessage).not.toHaveBeenCalled();
  });

  it("nao dispara com activitySuggestedAt ja setado", async () => {
    await maybeSendActivitySuggestion({
      activity: buildActivity({ activitySuggestedAt: new Date() }),
      userId: "user_1",
      isLastAnswerCorrect: true,
      isIntensiveMode: false,
      channel: fakeChannel,
      today: new Date(),
    });
    expect(sendAndSaveMessage).not.toHaveBeenCalled();
  });

  it("nao dispara quando nao elegivel", async () => {
    mockScores(6);
    await maybeSendActivitySuggestion({
      activity: buildActivity(),
      userId: "user_1",
      isLastAnswerCorrect: true,
      isIntensiveMode: false,
      channel: fakeChannel,
      today: new Date(),
    });
    expect(sendAndSaveMessage).not.toHaveBeenCalled();
    expect(updateActivity).not.toHaveBeenCalled();
  });

  it("nao dispara com a segunda rodada incompleta", async () => {
    mockScoresWithPendingReview(7, 8);
    await maybeSendActivitySuggestion({
      activity: buildActivity(),
      userId: "user_1",
      isLastAnswerCorrect: true,
      isIntensiveMode: false,
      channel: fakeChannel,
      today: new Date(),
    });
    expect(sendAndSaveMessage).not.toHaveBeenCalled();
    expect(updateActivity).not.toHaveBeenCalled();
  });

  it("dispara e marca activitySuggestedAt quando elegivel", async () => {
    mockScores(7, 8);
    const activity = buildActivity();
    await maybeSendActivitySuggestion({
      activity,
      userId: "user_1",
      isLastAnswerCorrect: true,
      isIntensiveMode: false,
      channel: fakeChannel,
      today: new Date(),
    });
    expect(sendAndSaveMessage).toHaveBeenCalledTimes(1);
    expect(sendAndSaveMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        intent: "activity_suggestion",
        message: expect.objectContaining({
          interactive: expect.objectContaining({
            buttons: [
              { id: "new_activity_suggestion", label: "Nova atividade" },
              { id: "practice_now", label: "Continuar", type: "reply" },
            ],
          }),
        }),
      }),
    );
    expect(updateActivity).toHaveBeenCalledWith(
      activity.id,
      "user_1",
      expect.objectContaining({ activitySuggestedAt: expect.any(Date) }),
    );
  });

  async function sendEligible(...scores: number[]): Promise<void> {
    mockScores(...scores);
    await maybeSendActivitySuggestion({
      activity: buildActivity(),
      userId: "user_1",
      isLastAnswerCorrect: true,
      isIntensiveMode: false,
      channel: fakeChannel,
      today: new Date(),
    });
  }

  function sentButtonIds(): string[] {
    const { message } = vi.mocked(sendAndSaveMessage).mock.calls[0][0];
    return (message.interactive?.buttons ?? []).map((button) => button.id);
  }

  it("oferta de avanco poe o botao da sugestao antes dos de sempre", async () => {
    vi.mocked(resolveFeedbackOffer).mockResolvedValue({
      purpose: "advance",
      reasonKey: null,
    });
    await sendEligible(7, 8);
    expect(resolveFeedbackOffer).toHaveBeenCalledWith("activity_1", "user_1", 7.5);
    expect(sentButtonIds()).toEqual([
      "suggestion_advance:activity_1",
      "new_activity_suggestion",
      "practice_now",
    ]);
  });

  it("abaixo do corte com reforco oferecido manda o card de reforco", async () => {
    vi.mocked(resolveFeedbackOffer).mockResolvedValue({
      purpose: "reinforce",
      reasonKey: "reinforce_same_topic",
    });
    await sendEligible(6);
    expect(sentButtonIds()).toEqual([
      "suggestion_reinforce:activity_1",
      "new_activity_suggestion",
      "practice_now",
    ]);
  });
});

describe("recordQuestionAudioPlayed", () => {
  type Change = Parameters<typeof updateQuestionMetadata>[1];
  type State = Parameters<Change>[0];

  async function play(
    mediaId: string,
    state: Partial<State>,
  ): Promise<ReturnType<Change>> {
    await recordQuestionAudioPlayed("question_1", mediaId);
    const change = vi.mocked(updateQuestionMetadata).mock.calls[0][1];
    return change({
      metadata: null,
      status: "right",
      answerType: "text",
      questionAudioMediaId: null,
      feedbackAudioMediaId: "feedback_1",
      ...state,
    });
  }

  it("ouvir o audio de feedback soma o ponto de escuta", async () => {
    expect(await play("feedback_1", {})).toEqual({
      metadata: { audioPlayedCount: 1 },
      score: 6,
    });
  });

  it("ouvir de novo conta, mas nao soma outro ponto", async () => {
    expect(
      await play("feedback_1", { metadata: { audioPlayedCount: 1 } }),
    ).toEqual({ metadata: { audioPlayedCount: 2 }, score: 6 });
  });

  it("com audio na pergunta, so ele pontua", async () => {
    const state = { questionAudioMediaId: "question_audio" };
    expect(await play("feedback_1", state)).toBeNull();
    vi.clearAllMocks();
    expect((await play("question_audio", state))?.score).toBe(6);
  });

  it("audio de versao antiga nao muda nada", async () => {
    expect(await play("feedback_old", {})).toBeNull();
  });

  it("pergunta reaberta so conta, sem mexer na nota", async () => {
    expect(await play("feedback_1", { status: "pending" })).toEqual({
      metadata: { audioPlayedCount: 1 },
    });
  });
});
