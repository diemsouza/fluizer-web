import { QuestionFormat } from "../lib/prisma";
import {
  AUDIO_QUESTION_FORMATS,
  IMAGE_QUESTION_FORMATS,
  WORD_ORDER_FORMATS,
} from "../lib/constants";
import { FORMAT_TIER, MIN_TIER } from "./question-tier";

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
  currentTier: number;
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

function getTierFormats(
  tier: number,
  options: Omit<PickOptions, "currentTier" | "formatCounts">,
): QuestionFormat[] {
  return VOCABULARY_FORMATS.filter(
    (f) =>
      FORMAT_TIER[f] === tier &&
      (options.canUseImage || !IMAGE_QUESTION_FORMATS.includes(f)) &&
      (options.canUseAudio || !AUDIO_FAMILY.includes(f)) &&
      (options.canUseWordOrder || !WORD_ORDER_FORMATS.includes(f)),
  );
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

function pickInTier(
  tier: number,
  lastFormat: QuestionFormat | null,
  options: PickOptions,
): QuestionFormat | null {
  const tierFormats = getTierFormats(tier, options);
  if (tierFormats.length === 0) return null;
  const excluded = lastFormat ? getExcludedFormats(lastFormat) : [];
  const remaining = tierFormats.filter((f) => !excluded.includes(f));
  // Sem outro formato possivel no tier, repete dentro dele em vez de sair.
  return pickLeastUsed(
    remaining.length > 0 ? remaining : tierFormats,
    options.formatCounts,
  );
}

// Filtra pelo tier do termo antes da rotacao. Tier sem formato possivel
// (ex: so midia, com midia desligada) desce um tier, nunca sobe.
export function pickNextFormat(
  lastFormat: QuestionFormat | null,
  options: PickOptions,
): QuestionFormat {
  for (let tier = options.currentTier; tier >= MIN_TIER; tier--) {
    const format = pickInTier(tier, lastFormat, options);
    if (format) return format;
  }
  // choice e tier 1 sem midia: o laco sempre termina antes daqui.
  return QuestionFormat.choice;
}
