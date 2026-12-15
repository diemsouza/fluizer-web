import { describe, expect, it } from "vitest";
import {
  computeElapsedDays,
  countActiveDays,
  toPentagonSeries,
  type ActivityChartStatsInput,
} from "./activity-chart-stats";

const TIME_ZONE = "America/Sao_Paulo";

const baseInput: ActivityChartStatsInput = {
  responses: 20,
  right: 15,
  reviews: 5,
  audiosSent: 10,
  audiosPlayed: 4,
  activeDays: 3,
  elapsedDays: 4,
  questionLimit: 25,
  score: 6.5,
};

describe("toPentagonSeries", () => {
  it("normaliza cada eixo pelo seu teto", () => {
    expect(toPentagonSeries(baseInput)).toEqual({
      score: 6.5,
      points: {
        respondidas: { fraction: 0.8, display: "20" },
        acerto: { fraction: 0.75, display: "75%" },
        revisadas: { fraction: 0.25, display: "25%" },
        escuta: { fraction: 0.4, display: "40%" },
        consistencia: { fraction: 0.75, display: "75%" },
      },
    });
  });

  it("sem resposta, audio ou limite, o eixo vale 0 em vez de quebrar", () => {
    const { points } = toPentagonSeries({
      ...baseInput,
      responses: 0,
      right: 0,
      reviews: 0,
      audiosSent: 0,
      audiosPlayed: 0,
      questionLimit: 0,
    });
    expect(points.respondidas.fraction).toBe(0);
    expect(points.acerto.display).toBe("0%");
    expect(points.revisadas.display).toBe("0%");
    expect(points.escuta.display).toBe("0%");
  });
});

describe("dias ativos e dias do periodo", () => {
  function countDays(createdAt: string, messages: string[]) {
    const messageDates = messages.map((iso) => new Date(iso));
    return {
      active: countActiveDays(messageDates, TIME_ZONE),
      elapsed: computeElapsedDays({
        createdAt: new Date(createdAt),
        lastInteractionAt: null,
        messageDates,
        timeZone: TIME_ZONE,
      }),
    };
  }

  it("20h e 22h do mesmo dia no Brasil e 1 dia de 1", () => {
    expect(
      countDays("2026-12-01T22:50:00Z", [
        "2026-12-01T23:00:00Z",
        "2026-12-02T01:00:00Z",
      ]),
    ).toEqual({ active: 1, elapsed: 1 });
  });

  it("23h30 e 0h30 sao 2 dias de 2, mesmo com 1 hora de diferenca", () => {
    expect(
      countDays("2026-12-02T02:30:00Z", [
        "2026-12-02T02:30:00Z",
        "2026-12-02T03:30:00Z",
      ]),
    ).toEqual({ active: 2, elapsed: 2 });
  });

  it("dia sem pratica conta so no periodo", () => {
    expect(
      countDays("2026-12-01T15:00:00Z", [
        "2026-12-01T15:00:00Z",
        "2026-12-04T15:00:00Z",
      ]),
    ).toEqual({ active: 2, elapsed: 4 });
  });

  it("periodo vai ate a ultima interacao quando ela e a mais recente", () => {
    expect(
      computeElapsedDays({
        createdAt: new Date("2026-12-01T15:00:00Z"),
        lastInteractionAt: new Date("2026-12-03T15:00:00Z"),
        messageDates: [new Date("2026-12-02T15:00:00Z")],
        timeZone: TIME_ZONE,
      }),
    ).toBe(3);
  });

  it("sem interacao nenhuma, o periodo tem piso de 1 dia", () => {
    expect(countDays("2026-12-01T15:00:00Z", [])).toEqual({
      active: 0,
      elapsed: 1,
    });
  });
});
