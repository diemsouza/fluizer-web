import { describe, expect, it } from "vitest";
import type { ActivitySummaryResult } from "../lib/llm-schemas";
import {
  aggregateActivity,
  type AggregateDoubt,
  type AggregateQuestion,
} from "./activity-aggregates";
import {
  ACTIVITY_SUMMARY_VERSION,
  buildActivitySummaryInput,
  resolveActivitySummary,
  SUMMARY_MAX_REVIEW_TERMS,
  type ActivityEvidence,
  type ActivitySummary,
  type ActivitySummaryResolution,
} from "./activity-summary";

const day = (value: number): Date => new Date(Date.UTC(2026, 11, value));

function question(overrides: Partial<AggregateQuestion> = {}): AggregateQuestion {
  return {
    id: "q1",
    contentItemId: null,
    term: "boring",
    meaning: "chato",
    attemptCount: 1,
    answeredAt: day(10),
    questionFormat: "scenario",
    status: "right",
    evalTipClass: null,
    answer: "boring",
    answerKeys: ["boring"],
    feedbackText: null,
    rating: null,
    ratingKind: null,
    metadata: null,
    snapshots: [],
    ...overrides,
  };
}

function many(count: number): AggregateQuestion[] {
  return Array.from({ length: count }, (_, index) =>
    question({ id: `q${index}`, term: `term ${index}`, answeredAt: day(index + 1) }),
  );
}

function evidence(
  questions: AggregateQuestion[],
  doubts: AggregateDoubt[] = [],
): ActivityEvidence {
  const aggregates = aggregateActivity({
    generatedAt: day(20),
    score: 5,
    level: "basic",
    isPartial: false,
    questionsDelivered: questions.length,
    docMetadata: null,
    questions,
    doubts,
  });
  return { aggregates, questions };
}

function resolveWithDivergences(
  questions: AggregateQuestion[],
  result: Partial<ActivitySummaryResult> = {},
): ActivitySummaryResolution {
  return resolveActivitySummary({
    result: {
      strengths: [],
      gaps: [],
      reviewLines: [],
      formatReadings: [],
      ...result,
    },
    evidence: evidence(questions),
    model: "cheap-model",
    generatedAt: day(21),
  });
}

function resolve(
  questions: AggregateQuestion[],
  result: Partial<ActivitySummaryResult> = {},
): ActivitySummary {
  return resolveWithDivergences(questions, result).summary;
}

function snapshot(
  format: AggregateQuestion["questionFormat"],
  status: "wrong" | "partial",
  evalTipClass: string | null = null,
): AggregateQuestion["snapshots"][number] {
  return {
    answeredAt: day(5),
    questionFormat: format,
    status,
    rating: null,
    snapshotData: { evalTipClass, answer: "x" },
  };
}

describe("buildActivitySummaryInput", () => {
  it("errou e depois acertou: uma linha com as duas tentativas em ordem", () => {
    const input = buildActivitySummaryInput(
      evidence([
        question({
          attemptCount: 2,
          snapshots: [
            {
              answeredAt: day(5),
              questionFormat: "gap_fill",
              status: "wrong",
              rating: null,
              snapshotData: { evalTipClass: "word_form", answer: "bored" },
            },
          ],
        }),
      ]),
    );
    expect(input.questions).toEqual([
      {
        line: 1,
        term: "boring",
        attemptCount: 2,
        attempts: [
          { format: "gap_fill", skill: "production", status: "wrong", errorClass: "word_form", answer: "bored" },
          { format: "scenario", skill: "production", status: "right", errorClass: null, answer: "boring" },
        ],
      },
    ]);
  });

  it("resposta sai literal", () => {
    const answer = '  I "to" go\nwant  $& ';
    const input = buildActivitySummaryInput(evidence([question({ answer })]));
    expect(JSON.parse(JSON.stringify(input)).questions[0].attempts[0].answer).toBe(
      answer,
    );
  });

  it("pergunta excluida sai das linhas e a duvida dela fica marcada", () => {
    const input = buildActivitySummaryInput(
      evidence(
        [question({ metadata: { questionMismatch: true } })],
        [{ questionId: "q1", content: "por que?", createdAt: day(11) }],
      ),
    );
    expect(input.questions).toEqual([]);
    expect(input.doubts).toEqual([
      {
        line: null,
        term: "boring",
        text: "por que?",
        isExcluded: true,
        exclusionReasons: ["question_mismatch"],
      },
    ]);
  });

  it("nao envia traducao", () => {
    const input = buildActivitySummaryInput(
      evidence([question({ status: "wrong" })]),
    );
    expect(JSON.stringify(input)).not.toContain("chato");
  });
});

describe("resolveActivitySummary", () => {
  it("troca linha por termo e descarta a inventada", () => {
    const summary = resolve(many(2), {
      reviewLines: [2, 99, 0, 2],
      gaps: [{ errorClass: "structure", lines: [42] }],
    });
    expect(summary.reviewTerms).toEqual([
      { line: 2, contentItemId: null, term: "term 1" },
    ]);
    expect(summary.gaps).toEqual([]);
  });

  it("mesmo item em duas linhas fica com a primeira apontada", () => {
    const questions = many(2).map((row) => ({ ...row, contentItemId: "item_1" }));
    expect(resolve(questions, { reviewLines: [2, 1] }).reviewTerms).toEqual([
      { line: 2, contentItemId: "item_1", term: "term 1" },
    ]);
  });

  it("carrega a versao e o momento da geracao", () => {
    expect(resolve(many(1))).toMatchObject({
      version: ACTIVITY_SUMMARY_VERSION,
      generatedAt: day(21).toISOString(),
      aggregatesGeneratedAt: day(20).toISOString(),
    });
  });

  it("ponto forte so fica com acerto na propria habilidade", () => {
    const questions = [
      question({ id: "q1", term: "son", questionFormat: "audio_choice" }),
      question({ id: "q2", term: "aunt", questionFormat: "recall", answeredAt: day(11) }),
    ];
    const summary = resolve(questions, {
      strengths: [
        { skill: "recognition", lines: [1] },
        { skill: "listening", lines: [1, 2] },
      ],
    });
    expect(summary.strengths).toEqual([
      { skill: "listening", terms: [{ line: 1, contentItemId: null, term: "son" }] },
    ]);
  });

  it("corta no teto", () => {
    const lines = Array.from({ length: 12 }, (_, index) => index + 1);
    expect(resolve(many(12), { reviewLines: lines }).reviewTerms).toHaveLength(
      SUMMARY_MAX_REVIEW_TERMS,
    );
  });

  it("descarta leitura de formato que nao foi praticado", () => {
    const summary = resolve(many(2), {
      formatReadings: [
        {
          strongerFormat: "scenario",
          weakerFormat: "audio_choice",
          meaning: "reads_not_hears",
          signal: "small_sample",
        },
      ],
    });
    expect(summary.formatReadings).toEqual([]);
  });

  it.each([
    [7, "low"],
    [8, "normal"],
  ])("%i perguntas validas: confianca %s", (count, confidence) => {
    expect(resolve(many(count)).confidence).toBe(confidence);
  });

  it("unknown_term tira a linha de strengths em qualquer habilidade", () => {
    const hobby = question({
      term: "hobby",
      questionFormat: "choice",
      snapshots: [snapshot("recall", "wrong")],
    });
    const { summary, divergences } = resolveWithDivergences([hobby], {
      strengths: [{ skill: "recognition", lines: [1] }],
      gaps: [{ errorClass: "unknown_term", lines: [1] }],
    });
    expect(summary.strengths).toEqual([]);
    expect(summary.gaps).toHaveLength(1);
    expect(divergences).toEqual([
      { line: 1, term: "hobby", skill: "recognition", reason: "unknown_term" },
    ]);
  });

  it("forca e lacuna em habilidades diferentes ficam nas duas", () => {
    const row = question({
      questionFormat: "choice",
      snapshots: [snapshot("gap_fill", "partial", "structure")],
    });
    const { summary, divergences } = resolveWithDivergences([row], {
      strengths: [{ skill: "recognition", lines: [1] }],
      gaps: [{ errorClass: "structure", lines: [1] }],
    });
    expect(summary.strengths).toHaveLength(1);
    expect(summary.gaps).toHaveLength(1);
    expect(divergences).toEqual([]);
  });

  it("parcial e acerto na mesma habilidade: sai de strengths, fica em gaps", () => {
    const row = question({
      questionFormat: "recall",
      snapshots: [snapshot("gap_fill", "partial", "word_form")],
    });
    const { summary, divergences } = resolveWithDivergences([row], {
      strengths: [{ skill: "production", lines: [1] }],
      gaps: [{ errorClass: "word_form", lines: [1] }],
    });
    expect(summary.strengths).toEqual([]);
    expect(summary.gaps).toHaveLength(1);
    expect(divergences).toEqual([
      { line: 1, term: "boring", skill: "production", reason: "same_skill_gap" },
    ]);
  });

  it("origem da classe: gravada, inferida ou indefinida", () => {
    const questions = [
      question({ id: "q1", term: "a", snapshots: [snapshot("recall", "partial", "word_form")] }),
      question({ id: "q2", term: "b", answeredAt: day(11), snapshots: [snapshot("recall", "wrong")] }),
      question({ id: "q3", term: "c", answeredAt: day(12), snapshots: [snapshot("recall", "wrong")] }),
    ];
    const summary = resolve(questions, {
      gaps: [
        { errorClass: "word_form", lines: [1, 2] },
        { errorClass: "undetermined", lines: [3] },
      ],
    });
    expect(summary.gaps).toEqual([
      {
        errorClass: "word_form",
        terms: [
          { line: 1, contentItemId: null, term: "a", classSource: "evaluation" },
          { line: 2, contentItemId: null, term: "b", classSource: "inferred" },
        ],
      },
      {
        errorClass: "undetermined",
        terms: [{ line: 3, contentItemId: null, term: "c", classSource: null }],
      },
    ]);
  });
});
