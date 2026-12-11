import { Level, QuestionFormat } from "../lib/prisma";
import {
  AUDIO_QUESTION_FORMATS,
  EXCLUDED_FORMATS_BY_LEVEL,
  IMAGE_QUESTION_FORMATS,
  WORD_ORDER_FORMATS,
} from "../lib/constants";

// image_recognition fica longe de choice no array: os dois sao de escolha e
// nao saem em sequencia. Os formatos de audio vao no fim, fora da familia de
// escolha. image_transcription e resposta livre, sem familia.
const VOCABULARY_FORMATS: QuestionFormat[] = [
  QuestionFormat.gap_fill,
  QuestionFormat.recall,
  QuestionFormat.image_recognition,
  QuestionFormat.recall_inverted,
  // scenario desativado no sorteio desde 03/12/2026 e sera removido no futuro,
  // ver item 11 do docs/Product-Backlog.md.
  // QuestionFormat.scenario,
  QuestionFormat.image_transcription,
  QuestionFormat.choice,
  QuestionFormat.audio_choice,
  QuestionFormat.audio_transcription,
  QuestionFormat.audio_translation,
  QuestionFormat.word_order,
  QuestionFormat.audio_word_order,
];

const CHOICE_FAMILY: QuestionFormat[] = [
  QuestionFormat.choice,
  QuestionFormat.image_recognition,
];

// Formatos de audio formam uma familia: nunca dois em sequencia. O
// audio_word_order e de audio no sorteio (rollout e sequencia), mas fora de
// AUDIO_QUESTION_FORMATS: a geracao e a avaliacao sao as do montar a frase.
const AUDIO_FAMILY: QuestionFormat[] = [
  ...AUDIO_QUESTION_FORMATS,
  QuestionFormat.audio_word_order,
];

export type FormatCounts = Partial<Record<QuestionFormat, number>>;

type PickOptions = {
  level: Level;
  // Formatos que o termo ja teve: a volta do termo depois do acerto troca de formato.
  termFormats: QuestionFormat[];
  canUseImage: boolean;
  canUseAudio: boolean;
  // Desligado depois que o montar a frase caiu em fallback no mesmo item.
  canUseWordOrder: boolean;
  formatCounts: FormatCounts;
};

function getExcludedFormats(lastFormat: QuestionFormat): QuestionFormat[] {
  const family = [CHOICE_FAMILY, AUDIO_FAMILY].find((f) =>
    f.includes(lastFormat),
  );
  return family ? [...family] : [lastFormat];
}

function getLevelFormats(
  options: Omit<PickOptions, "termFormats" | "formatCounts">,
): QuestionFormat[] {
  const excludedByLevel = EXCLUDED_FORMATS_BY_LEVEL[options.level];
  return VOCABULARY_FORMATS.filter(
    (f) =>
      !excludedByLevel.includes(f) &&
      (options.canUseImage || !IMAGE_QUESTION_FORMATS.includes(f)) &&
      (options.canUseAudio || !AUDIO_FAMILY.includes(f)) &&
      (options.canUseWordOrder || !WORD_ORDER_FORMATS.includes(f)),
  );
}

// Restricao que esvaziaria o grupo deixa de valer, em vez de travar a pergunta.
function withoutUnlessEmpty(
  formats: QuestionFormat[],
  excluded: QuestionFormat[],
): QuestionFormat[] {
  const remaining = formats.filter((f) => !excluded.includes(f));
  return remaining.length > 0 ? remaining : formats;
}

// Rotacao balanceada: sorteia so entre os formatos menos usados na atividade.
// A contagem soma as perguntas criadas e as tentativas de midia que cairam em
// fallback (mergeFormatCounts), para o formato que nao gera nao ser empurrado
// de novo a cada pergunta.
function pickLeastUsed(
  formats: QuestionFormat[],
  counts: FormatCounts,
): QuestionFormat {
  const minCount = Math.min(...formats.map((f) => counts[f] ?? 0));
  const leastUsed = formats.filter((f) => (counts[f] ?? 0) === minCount);
  return leastUsed[Math.floor(Math.random() * leastUsed.length)];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Tentativas de midia que cairam em fallback ficam em Activity.metadata.formatFallbacks.
export function parseFormatFallbacks(activityMetadata: unknown): FormatCounts {
  if (!isRecord(activityMetadata)) return {};
  const fallbacks = activityMetadata.formatFallbacks;
  if (!isRecord(fallbacks)) return {};
  const counts: FormatCounts = {};
  for (const [format, count] of Object.entries(fallbacks)) {
    if (typeof count === "number") counts[format as QuestionFormat] = count;
  }
  return counts;
}

export function mergeFormatCounts(
  questionCounts: FormatCounts,
  fallbackAttempts: FormatCounts,
): FormatCounts {
  const merged: FormatCounts = { ...questionCounts };
  for (const [format, count] of Object.entries(fallbackAttempts)) {
    const key = format as QuestionFormat;
    merged[key] = (merged[key] ?? 0) + (count ?? 0);
  }
  return merged;
}

// O termo evita os formatos que ja teve, depois a familia do formato anterior,
// e sorteia entre os menos usados. Com midia e montar a frase desligados o
// grupo ainda tem choice, recall, recall_inverted e gap_fill.
export function pickNextFormat(
  lastFormat: QuestionFormat | null,
  options: PickOptions,
): QuestionFormat {
  const levelFormats = getLevelFormats(options);
  const termFiltered = withoutUnlessEmpty(levelFormats, options.termFormats);
  const sequenceFiltered = withoutUnlessEmpty(
    termFiltered,
    lastFormat ? getExcludedFormats(lastFormat) : [],
  );
  return pickLeastUsed(sequenceFiltered, options.formatCounts);
}
