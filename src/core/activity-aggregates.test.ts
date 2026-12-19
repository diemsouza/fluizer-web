import { describe, expect, it } from "vitest";
import {
  ACTIVITY_AGGREGATES_VERSION,
  aggregateActivity,
  type ActivityAggregates,
  type ActivityAggregatesInput,
  type AggregateQuestion,
} from "./activity-aggregates";

type Snapshot = AggregateQuestion["snapshots"][number];

const day = (value: number): Date => new Date(Date.UTC(2026, 11, value));

function question(overrides: Partial<AggregateQuestion> = {}): AggregateQuestion {
  return {
    id: "q1",
    contentItemId: "item_1",
    term: "full name",
    meaning: "nome completo",
    attemptCount: 1,
    answeredAt: day(10),
    questionFormat: "gap_fill",
    status: "wrong",
    evalTipClass: null,
    rating: null,
    ratingKind: null,
    metadata: null,
    snapshots: [],
    ...overrides,
  };
}

function snapshot(
  overrides: Partial<Snapshot> = {},
  data: Record<string, unknown> = {},
): Snapshot {
  return {
    answeredAt: day(5),
    questionFormat: "recall",
    status: "wrong",
    rating: null,
    snapshotData: data,
    ...overrides,
  };
}

function aggregate(
  overrides: Partial<ActivityAggregatesInput>,
): ActivityAggregates {
  return aggregateActivity({
    generatedAt: day(20),
    score: 4.2,
    level: "basic",
    isPartial: false,
    questionsDelivered: 0,
    docMetadata: null,
    questions: [],
    doubts: [],
    ...overrides,
  });
}

describe("aggregateActivity", () => {
  it("grava versao, momento e nota", () => {
    expect(aggregate({})).toMatchObject({
      version: ACTIVITY_AGGREGATES_VERSION,
      generatedAt: day(20).toISOString(),
      score: 4.2,
    });
  });

  it("entregues e validas lado a lado, contando cada tentativa", () => {
    const result = aggregate({
      questionsDelivered: 3,
      questions: [
        question({ snapshots: [snapshot()] }),
        question({ id: "q2", metadata: { questionMismatch: true } }),
        question({ id: "q3", status: "pending", answeredAt: null }),
      ],
    });
    expect(result.coverage).toMatchObject({
      questionsDelivered: 3,
      validAnswers: 2,
    });
  });

  it.each([true, false])("repassa a marca de parcial: %s", (isPartial) => {
    expect(aggregate({ isPartial }).isPartial).toBe(isPartial);
  });

  it("parcial conta separado de errado em todos os eixos", () => {
    const result = aggregate({
      questions: [
        question({ evalTipClass: "structure" }),
        question({
          id: "q2",
          contentItemId: "item_2",
          status: "partial",
          evalTipClass: "structure",
        }),
      ],
    });
    expect(result.form).toEqual([
      { evalTipClass: "structure", wrong: 1, partial: 1 },
    ]);
    expect(result.format).toEqual([
      { format: "gap_fill", right: 0, partial: 1, wrong: 1 },
    ]);
    expect(result.lexical.map(({ wrong, partial }) => [wrong, partial])).toEqual(
      [
        [1, 0],
        [0, 1],
      ],
    );
  });

  it("junta tentativas do mesmo termo e lista os formatos distintos", () => {
    const result = aggregate({
      questions: [
        question({
          attemptCount: 3,
          snapshots: [
            snapshot({}, { evalTipClass: "calque" }),
            snapshot({ answeredAt: day(6), status: "partial" }),
          ],
        }),
      ],
    });
    expect(result.lexical).toEqual([
      {
        contentItemId: "item_1",
        term: "full name",
        meaning: "nome completo",
        wrong: 2,
        partial: 1,
        formats: ["recall", "gap_fill"],
      },
    ]);
    expect(result.form).toContainEqual({
      evalTipClass: "calque",
      wrong: 1,
      partial: 0,
    });
  });

  it("pergunta reaberta conta so a tentativa do snapshot", () => {
    const result = aggregate({
      questions: [
        question({
          status: "pending",
          answeredAt: null,
          snapshots: [snapshot()],
        }),
      ],
    });
    expect(result.coverage).toMatchObject({
      attemptsFound: 1,
      attemptsCounted: 1,
    });
    expect(result.format).toEqual([
      { format: "recall", right: 0, partial: 0, wrong: 1 },
    ]);
  });

  it.each([
    ["question_mismatch", { metadata: { questionMismatch: true } }],
    ["image_mismatch", { metadata: { imageMismatch: true } }],
    ["negative_rating", { rating: false, ratingKind: "confusing_question" }],
    ["alternative_right", { status: "right", evalTipClass: "alternative" }],
  ] as [string, Partial<AggregateQuestion>][])(
    "exclui %s do diagnostico e registra o motivo",
    (reason, overrides) => {
      const result = aggregate({ questions: [question(overrides)] });
      expect([result.lexical, result.form, result.format]).toEqual([[], [], []]);
      expect(result.excluded).toEqual([
        {
          questionId: "q1",
          answeredAt: day(10).toISOString(),
          reasons: [reason],
        },
      ]);
      expect(result.coverage.validAnswers).toBe(0);
    },
  );

  it.each([
    { rating: false, ratingKind: "too_hard" },
    { rating: false, ratingKind: "too_easy" },
    { rating: true },
  ] as Partial<AggregateQuestion>[])(
    "voto que nao aponta problema nao exclui: %o",
    (overrides) => {
      const result = aggregate({ questions: [question(overrides)] });
      expect(result.excluded).toEqual([]);
      expect(result.lexical).toHaveLength(1);
    },
  );

  it("exclui so a tentativa marcada, nao a pergunta que a substituiu", () => {
    const result = aggregate({
      questions: [
        question({
          attemptCount: 2,
          snapshots: [snapshot({}, { metadata: { questionMismatch: true } })],
        }),
      ],
    });
    expect(result.excluded).toHaveLength(1);
    expect(result.format).toEqual([
      { format: "gap_fill", right: 0, partial: 0, wrong: 1 },
    ]);
  });

  it("le o motivo do voto no snapshotData", () => {
    const result = aggregate({
      questions: [
        question({
          snapshots: [
            snapshot({ rating: false }, { ratingKind: "image_mismatch" }),
          ],
        }),
      ],
    });
    expect(result.excluded[0].reasons).toEqual(["negative_rating"]);
  });

  it("duvida usa a tentativa respondida antes dela", () => {
    const result = aggregate({
      questions: [
        question({
          snapshots: [snapshot({}, { metadata: { questionMismatch: true } })],
        }),
      ],
      doubts: [
        { questionId: "q1", content: " Por que?  ", createdAt: day(6) },
        { questionId: "q1", content: "E agora?", createdAt: day(11) },
      ],
    });
    expect(result.doubts).toEqual([
      {
        questionId: "q1",
        text: " Por que?  ",
        createdAt: day(6).toISOString(),
        isExcluded: true,
        exclusionReasons: ["question_mismatch"],
      },
      {
        questionId: "q1",
        text: "E agora?",
        createdAt: day(11).toISOString(),
        isExcluded: false,
        exclusionReasons: [],
      },
    ]);
  });

  it("duvida sem pergunta da atividade fica de fora e e contada", () => {
    const result = aggregate({
      questions: [question()],
      doubts: [
        { questionId: null, content: "a", createdAt: day(11) },
        { questionId: "q_outra", content: "b", createdAt: day(11) },
      ],
    });
    expect(result.doubts).toEqual([]);
    expect(result.coverage.orphanDoubts).toBe(2);
  });

  it("historico perdido aparece na cobertura", () => {
    const result = aggregate({ questions: [question({ attemptCount: 4 })] });
    expect(result.coverage).toMatchObject({
      attemptsFound: 1,
      attemptsCounted: 4,
    });
  });

  it("contexto vem do doc gerado; lista e material so tem nivel", () => {
    const docMetadata = {
      domain: "Viagem",
      topic: "Hotel",
      subtopic: "Check-in",
      focus: ["Verbos"],
    };
    expect(aggregate({ docMetadata }).context).toEqual({
      ...docMetadata,
      level: "basic",
    });
    expect(aggregate({}).context).toEqual({
      domain: null,
      topic: null,
      subtopic: null,
      focus: [],
      level: "basic",
    });
  });
});
