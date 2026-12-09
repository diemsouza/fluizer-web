-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "current_tier" INTEGER NOT NULL DEFAULT 1;

-- Backfill: cada pergunta recebe o tier do formato que tem hoje (FORMAT_TIER,
-- src/core/question-tier.ts), nao o piso do nivel, para ninguem regredir.
-- Sem formato, recebe o piso do nivel da atividade (TIER_RANGE_BY_LEVEL).
UPDATE "questions" q
SET "current_tier" = CASE q."question_format"
  WHEN 'choice' THEN 1
  WHEN 'image_recognition' THEN 1
  WHEN 'recall_inverted' THEN 2
  WHEN 'audio_translation' THEN 2
  WHEN 'gap_fill' THEN 3
  WHEN 'recall' THEN 3
  WHEN 'scenario' THEN 3
  WHEN 'open_question' THEN 3
  WHEN 'image_transcription' THEN 4
  WHEN 'audio_transcription' THEN 4
  WHEN 'open_text' THEN 4
  ELSE CASE a."user_level"
    WHEN 'intermediate' THEN 2
    WHEN 'advanced' THEN 3
    ELSE 1
  END
END
FROM "activities" a
WHERE a."id" = q."activity_id";
