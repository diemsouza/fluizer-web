import { startOfUserDay } from "../lib/datetime-utils";
import { PentagonSeries } from "./pentagon-chart";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Converte os sinais brutos de uma atividade nos 5 eixos normalizados do
 * pentágono (Product-Rules Seção 1). Função pura: mesma entrada, mesma saída.
 *
 * Os eixos são os componentes que alimentam o cálculo de score (Seção 6.3),
 * não o score em si. O score entra só como número na legenda.
 */

export interface ActivityChartStatsInput {
  /** right + partial + wrong das perguntas da atividade. */
  responses: number;
  /** perguntas com status "right". */
  right: number;
  /** perguntas respondidas mais de uma vez (attemptCount > 1). */
  reviews: number;
  /** mensagens de áudio enviadas nesse ciclo. */
  audiosSent: number;
  /** dessas, quantas o usuário reproduziu (playedAt != null). */
  audiosPlayed: number;
  /** dias distintos com interação do usuário no período. */
  activeDays: number;
  /** dias de calendário do período, com o primeiro e o último (piso 1). */
  elapsedDays: number;
  /** teto do eixo "Respondidas": Activity.questionLimit. */
  questionLimit: number;
  /** média das notas das perguntas, escala 0-10. */
  score: number;
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function ratio(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0;
}

export function toPentagonSeries(input: ActivityChartStatsInput): PentagonSeries {
  const elapsed = Math.max(input.elapsedDays, 1);
  const respondidas = ratio(input.responses, input.questionLimit);
  const acerto = ratio(input.right, input.responses);
  const revisadas = ratio(input.reviews, input.responses);
  const escuta = ratio(input.audiosPlayed, input.audiosSent);
  const consistencia = ratio(input.activeDays, elapsed);

  return {
    score: input.score,
    points: {
      respondidas: { fraction: respondidas, display: String(input.responses) },
      acerto: { fraction: acerto, display: pct(acerto) },
      revisadas: { fraction: revisadas, display: pct(revisadas) },
      escuta: { fraction: escuta, display: pct(escuta) },
      consistencia: { fraction: consistencia, display: pct(consistencia) },
    },
  };
}

export function countActiveDays(dates: Date[], timeZone: string): number {
  return new Set(dates.map((d) => startOfUserDay(d, timeZone).getTime())).size;
}

// Dias de calendario no fuso do usuario, contando o primeiro e o ultimo. A
// ultima mensagem pode ser posterior a lastInteractionAt: sem ela no periodo,
// os dias ativos passariam do total.
export function computeElapsedDays(params: {
  createdAt: Date;
  lastInteractionAt: Date | null;
  messageDates: Date[];
  timeZone: string;
}): number {
  const { createdAt, lastInteractionAt, messageDates, timeZone } = params;
  const end = [lastInteractionAt, ...messageDates].reduce<Date>(
    (latest, date) => (date && date > latest ? date : latest),
    createdAt,
  );
  const diffMs =
    startOfUserDay(end, timeZone).getTime() -
    startOfUserDay(createdAt, timeZone).getTime();
  return diffMs / DAY_MS + 1;
}
