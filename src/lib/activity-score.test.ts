import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACTIVITY_ELIGIBLE_SCORE,
  applyImageMismatch,
  applyQuestionMismatch,
  clearContentMetadata,
  computeActivityScore,
  computeQuestionScore,
  DEFAULT_SCORE_WEIGHTS,
  parseScoreWeights,
  type ScoreMetadata,
  updateScoreMetadata,
} from "./activity-score";

// lib/prisma instancia o PrismaClient no import; os testes so precisam dos enums
vi.mock("./prisma", async () => import("../../prisma/generated/enums"));

const baseQuestion = {
  attemptCount: 0,
  wrongCount: 0,
  revisionCount: 0,
  metadata: null,
};

describe("applyImageMismatch", () => {
  it("liga a flag com a razão", () => {
    const metadata = applyImageMismatch({}, true, "A imagem mostra um teatro.");
    expect(metadata).toEqual({
      imageMismatch: true,
      imageMismatchReason: "A imagem mostra um teatro.",
    });
  });

  it("sem mismatch, não mexe no metadata", () => {
    expect(applyImageMismatch({ rightCount: 1 }, false, null)).toEqual({
      rightCount: 1,
    });
  });

  it("flag nunca volta a false numa nova avaliação", () => {
    const first = applyImageMismatch(
      updateScoreMetadata(baseQuestion, "wrong", "text", false),
      true,
      "A imagem mostra um teatro.",
    );
    const second = applyImageMismatch(
      updateScoreMetadata(
        { ...baseQuestion, attemptCount: 1, metadata: first },
        "right",
        "text",
        true,
      ),
      false,
      null,
    );
    expect(second.imageMismatch).toBe(true);
    expect(second.imageMismatchReason).toBe("A imagem mostra um teatro.");
    expect(second.rightCount).toBe(1);
  });
});

describe("applyQuestionMismatch", () => {
  it("liga a flag com a razão", () => {
    expect(
      applyQuestionMismatch({}, true, "O enunciado pede só desenhar."),
    ).toEqual({
      questionMismatch: true,
      questionMismatchReason: "O enunciado pede só desenhar.",
    });
  });

  it("flag nunca volta a false numa nova avaliação", () => {
    const first = applyQuestionMismatch({}, true, "O enunciado pede só desenhar.");
    const second = applyQuestionMismatch(first, false, null);
    expect(second.questionMismatch).toBe(true);
  });
});

describe("clearContentMetadata", () => {
  it("remove os avisos e a escuta da versao antiga", () => {
    expect(
      clearContentMetadata({
        rightCount: 1,
        imageMismatch: true,
        imageMismatchReason: "a",
        questionMismatch: true,
        questionMismatchReason: "b",
        audioPlayedCount: 1,
      }),
    ).toEqual({ rightCount: 1 });
  });
});

type Attempt = {
  status: "right" | "partial" | "wrong";
  answerType?: "text" | "audio";
  isRevision?: boolean;
};

function scoreAfter(
  attempts: Attempt[],
  options: { hasAudio?: boolean; audioPlayedCount?: number } = {},
): number {
  const initial: ScoreMetadata = {
    audioPlayedCount: options.audioPlayedCount,
  };
  const metadata = attempts.reduce<ScoreMetadata>(
    (current, { status, answerType = "text", isRevision = false }) =>
      updateScoreMetadata(
        { ...baseQuestion, metadata: current },
        status,
        answerType,
        isRevision,
      ),
    initial,
  );
  const last = attempts[attempts.length - 1];
  return computeQuestionScore(
    {
      status: last.status,
      answerType: last.answerType ?? "text",
      metadata,
      hasAudio: options.hasAudio ?? false,
    },
    DEFAULT_SCORE_WEIGHTS,
  );
}

const revision = (status: Attempt["status"]): Attempt => ({
  status,
  isRevision: true,
});

describe("computeQuestionScore", () => {
  it("certa de primeira", () => {
    expect(scoreAfter([{ status: "right" }])).toBe(6);
  });

  it("errada ou parcial e depois certa valem o mesmo: so o status atual conta", () => {
    expect(scoreAfter([{ status: "wrong" }, revision("right")])).toBe(7);
    expect(scoreAfter([{ status: "partial" }, revision("right")])).toBe(7);
    expect(scoreAfter([{ status: "right" }, revision("right")])).toBe(7);
  });

  it("repetir sem ser revisao em outro dia nao soma nada", () => {
    expect(scoreAfter([{ status: "partial" }, { status: "right" }])).toBe(6);
    expect(scoreAfter([{ status: "right" }, { status: "right" }])).toBe(6);
  });

  it("acertar antes e errar depois penaliza", () => {
    expect(scoreAfter([{ status: "right" }, revision("wrong")])).toBe(2);
    expect(scoreAfter([{ status: "right" }, revision("partial")])).toBe(4);
  });

  it("chega a 10 com acerto por voz, escuta e tres revisoes", () => {
    expect(
      scoreAfter(
        [
          { status: "right" },
          revision("right"),
          revision("right"),
          { status: "right", answerType: "audio", isRevision: true },
        ],
        { hasAudio: true, audioPlayedCount: 1 },
      ),
    ).toBe(10);
  });

  it("bonus passivo tem teto e sozinho nunca aprova", () => {
    const many = Array.from({ length: 8 }, () => revision("wrong"));
    expect(scoreAfter(many)).toBe(4);
    expect(scoreAfter(many, { hasAudio: true })).toBe(3);
  });

  it("voz so conta na resposta atual e certa", () => {
    expect(scoreAfter([{ status: "right", answerType: "audio" }])).toBe(7);
    expect(
      scoreAfter([{ status: "right", answerType: "audio" }, { status: "right" }]),
    ).toBe(6);
    expect(scoreAfter([{ status: "wrong", answerType: "audio" }])).toBe(1);
  });

  it("ponto de escuta: concedido sem audio, senao depende de ouvir", () => {
    const right: Attempt[] = [{ status: "right" }];
    expect(scoreAfter(right, { hasAudio: false })).toBe(6);
    expect(scoreAfter(right, { hasAudio: true })).toBe(5);
    expect(scoreAfter(right, { hasAudio: true, audioPlayedCount: 1 })).toBe(6);
    expect(scoreAfter(right, { hasAudio: true, audioPlayedCount: 3 })).toBe(6);
  });

  it("pergunta sem resposta vale 0", () => {
    for (const status of [null, "pending"] as const) {
      expect(
        computeQuestionScore({
          status,
          answerType: null,
          metadata: {},
          hasAudio: false,
        }),
      ).toBe(0);
    }
  });
});

describe("computeActivityScore", () => {
  it("sem perguntas vale 0", () => {
    expect(computeActivityScore([])).toBe(0);
  });

  it("media de todas, inclusive as sem resposta", () => {
    expect(computeActivityScore([6, 7, 8])).toBe(7);
    expect(computeActivityScore([10, 0])).toBe(5);
  });

  it("trunca em 1 casa: quase 7 nunca vira 7", () => {
    const almost = [...Array.from({ length: 99 }, () => 7), 6];
    expect(computeActivityScore(almost)).toBe(6.9);
  });

  it("passada unica por texto nao aprova; com revisao em outro dia, aprova", () => {
    const single = scoreAfter([{ status: "right" }]);
    const reviewed = scoreAfter([{ status: "right" }, revision("right")]);
    expect(computeActivityScore(Array(25).fill(single))).toBeLessThan(
      ACTIVITY_ELIGIBLE_SCORE,
    );
    expect(
      computeActivityScore(Array(25).fill(reviewed)),
    ).toBeGreaterThanOrEqual(ACTIVITY_ELIGIBLE_SCORE);
  });
});

describe("updateScoreMetadata", () => {
  it("primeira resposta grava so os contadores que sairam do zero", () => {
    expect(updateScoreMetadata(baseQuestion, "right", "text", false)).toEqual({
      attemptCount: 1,
      rightCount: 1,
    });
    expect(updateScoreMetadata(baseQuestion, "partial", "audio", false)).toEqual(
      { attemptCount: 1, wrongCount: 1, partialCount: 1, audioPartialCount: 1 },
    );
    expect(updateScoreMetadata(baseQuestion, "wrong", "audio", false)).toEqual({
      attemptCount: 1,
      wrongCount: 1,
      audioWrongCount: 1,
    });
  });

  it("sem metadata, parte dos contadores da propria pergunta", () => {
    const question = {
      attemptCount: 3,
      wrongCount: 2,
      revisionCount: 1,
      metadata: null,
    };
    expect(updateScoreMetadata(question, "right", "audio", true)).toEqual({
      attemptCount: 4,
      wrongCount: 2,
      revisionCount: 2,
      rightCount: 1,
      audioRightCount: 1,
    });
  });
});

describe("parseScoreWeights", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sem configuracao usa o padrao", () => {
    expect(parseScoreWeights(undefined)).toEqual(DEFAULT_SCORE_WEIGHTS);
  });

  it("aceita configuracao parcial", () => {
    expect(parseScoreWeights('{"right":6}')).toEqual({
      ...DEFAULT_SCORE_WEIGHTS,
      right: 6,
    });
  });

  it("configuracao invalida cai no padrao com aviso no log", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const raw of ["{", '{"right":"6"}', '{"rigth":6}', '{"right":-1}']) {
      expect(parseScoreWeights(raw)).toEqual(DEFAULT_SCORE_WEIGHTS);
    }
    expect(log).toHaveBeenCalledTimes(4);
  });
});
