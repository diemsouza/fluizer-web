import { describe, expect, it } from "vitest";
import {
  ACTIVITY_AGGREGATES_VERSION,
  ERROR_SAMPLE_MAX_CHARS,
  ERROR_SAMPLES_MAX,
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
    answer: null,
    answerKeys: [],
    feedbackText: null,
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

  it("entregues, tentativas validas e perguntas validas lado a lado", () => {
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
      validAttempts: 2,
      validQuestions: 1,
    });
  });

  it("tentativa repetida nao soma pergunta valida", () => {
    const result = aggregate({
      questions: ["q1", "q2", "q3", "q4", "q5"].map((id) =>
        question({ id, attemptCount: 2, snapshots: [snapshot()] }),
      ),
    });
    expect(result.coverage).toMatchObject({
      validAttempts: 10,
      validQuestions: 5,
    });
  });

  it("pergunta com uma tentativa excluida e outra valida conta uma vez", () => {
    const result = aggregate({
      questions: [
        question({
          attemptCount: 2,
          snapshots: [snapshot({}, { metadata: { imageMismatch: true } })],
        }),
      ],
    });
    expect(result.coverage).toMatchObject({
      attemptsFound: 2,
      validAttempts: 1,
      validQuestions: 1,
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
      expect(result.coverage).toMatchObject({
        validAttempts: 0,
        validQuestions: 0,
      });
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

  it.each([
    ["question_mismatch", {}, { metadata: { questionMismatch: true } }],
    ["image_mismatch", {}, { metadata: { imageMismatch: true } }],
    ["negative_rating", { rating: false }, { ratingKind: "confusing_question" }],
  ] as [string, Partial<Snapshot>, Record<string, unknown>][])(
    "%s em qualquer tentativa marca a duvida, com a tentativa dela",
    (reason, overrides, data) => {
      const result = aggregate({
        questions: [
          question({
            snapshots: [
              snapshot({ answeredAt: day(3) }),
              snapshot(overrides, data),
            ],
          }),
        ],
        doubts: [4, 6, 11].map((createdDay) => ({
          questionId: "q1",
          content: " Por que?  ",
          createdAt: day(createdDay),
        })),
      });
      expect(result.doubts).toEqual(
        [
          [4, 3],
          [6, 5],
          [11, 10],
        ].map(([createdDay, answeredDay]) => ({
          questionId: "q1",
          text: " Por que?  ",
          createdAt: day(createdDay).toISOString(),
          answeredAt: day(answeredDay).toISOString(),
          isExcluded: true,
          exclusionReasons: [reason],
        })),
      );
    },
  );

  it("alternative_right nao marca duvida nem entra nos motivos dela", () => {
    const alternative = { status: "right", evalTipClass: "alternative" } as const;
    const result = aggregate({
      questions: [
        question(alternative),
        question({
          ...alternative,
          id: "q2",
          metadata: { imageMismatch: true },
        }),
      ],
      doubts: ["q1", "q2"].map((questionId) => ({
        questionId,
        content: "a",
        createdAt: day(11),
      })),
    });
    expect(
      result.doubts.map((d) => [d.isExcluded, d.exclusionReasons]),
    ).toEqual([
      [false, []],
      [true, ["image_mismatch"]],
    ]);
  });

  it("motivo repetido em duas tentativas aparece uma vez", () => {
    const metadata = { imageMismatch: true };
    const result = aggregate({
      questions: [
        question({ metadata, snapshots: [snapshot({}, { metadata })] }),
      ],
      doubts: [{ questionId: "q1", content: "a", createdAt: day(11) }],
    });
    expect(result.doubts[0].exclusionReasons).toEqual(["image_mismatch"]);
  });

  it("duvida sem tentativa anterior no historico fica sem answeredAt", () => {
    const result = aggregate({
      questions: [question()],
      doubts: [{ questionId: "q1", content: "a", createdAt: day(2) }],
    });
    expect(result.doubts[0].answeredAt).toBeNull();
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

describe("exemplos de erro", () => {
  const miss = (id: string, overrides: Partial<AggregateQuestion> = {}): AggregateQuestion =>
    question({
      id,
      contentItemId: id,
      term: `term ${id}`,
      answer: "in the bus",
      feedbackText: "I'm *on the bus*.",
      ...overrides,
    });

  it("leva resposta e correcao, sem marcacao, e cai na answerKey sem feedback", () => {
    const samples = aggregate({
      questions: [miss("a"), miss("b", { feedbackText: null, answerKeys: ["at work"] })],
    }).errorSamples;
    expect(samples?.map((s) => s.correction).sort()).toEqual(["I'm on the bus.", "at work"]);
  });

  it("le a tentativa antiga do snapshot, uma por termo", () => {
    const samples = aggregate({
      questions: [
        miss("a", {
          status: "right",
          snapshots: [
            snapshot({}, { answer: "in work", answerKeys: ["at work"], evalTipClass: "calque" }),
            snapshot({ answeredAt: day(4) }, { answer: "on work", answerKeys: ["at work"] }),
          ],
        }),
      ],
    }).errorSamples;
    expect(samples).toEqual([
      { term: "term a", errorClass: "calque", answer: "in work", correction: "at work" },
    ]);
  });

  it("fica de fora resposta em portugues, nao sei e pergunta com defeito", () => {
    const samples = aggregate({
      questions: [
        miss("a", { questionFormat: "recall_inverted" }),
        miss("b", { questionFormat: "audio_choice" }),
        miss("c", { answer: "não sei" }),
        miss("d", { metadata: { questionMismatch: true } }),
      ],
    }).errorSamples;
    expect(samples).toEqual([]);
  });

  it("respeita os tetos de quantidade e tamanho, com classe primeiro", () => {
    const many = Array.from({ length: 14 }, (_, i) => miss(`q${i}`, { answer: "x".repeat(200) }));
    const samples = aggregate({
      questions: [...many, miss("z", { evalTipClass: "structure", answeredAt: day(1) })],
    }).errorSamples;
    expect(samples).toHaveLength(ERROR_SAMPLES_MAX);
    expect(samples?.[0].term).toBe("term z");
    expect(samples?.[1].answer).toHaveLength(ERROR_SAMPLE_MAX_CHARS);
  });
});
