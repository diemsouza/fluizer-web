import { Level, QuestionFormat } from "../lib/prisma";

export const MIN_TIER = 1;

// Exigencia fixa de cada formato. scenario, open_text e open_question estao
// fora do sorteio e entram so para perguntas antigas terem tier; saem daqui
// junto com o enum.
export const FORMAT_TIER: Record<QuestionFormat, number> = {
  [QuestionFormat.choice]: 1,
  [QuestionFormat.image_recognition]: 1,
  [QuestionFormat.audio_choice]: 1,
  [QuestionFormat.recall_inverted]: 2,
  [QuestionFormat.audio_translation]: 2,
  [QuestionFormat.word_order]: 2,
  [QuestionFormat.gap_fill]: 3,
  [QuestionFormat.audio_word_order]: 3,
  [QuestionFormat.recall]: 3,
  [QuestionFormat.scenario]: 3,
  [QuestionFormat.open_question]: 3,
  [QuestionFormat.image_transcription]: 4,
  [QuestionFormat.audio_transcription]: 4,
  [QuestionFormat.open_text]: 4,
};

type TierRange = { floor: number; ceiling: number };

export const TIER_RANGE_BY_LEVEL: Record<Level, TierRange> = {
  [Level.basic]: { floor: 1, ceiling: 3 },
  [Level.intermediate]: { floor: 2, ceiling: 4 },
  [Level.advanced]: { floor: 3, ceiling: 4 },
};

export function getInitialTier(level: Level): number {
  return TIER_RANGE_BY_LEVEL[level].floor;
}

// So acerto sobe, ate o teto; erro e parcial mantem e o tier nunca desce.
// Tier acima do teto (backfill de formato antigo) fica como esta.
export function getNextTier(
  currentTier: number,
  status: "right" | "partial" | "wrong",
  level: Level,
): number {
  const { ceiling } = TIER_RANGE_BY_LEVEL[level];
  if (status !== "right" || currentTier >= ceiling) return currentTier;
  return currentTier + 1;
}
