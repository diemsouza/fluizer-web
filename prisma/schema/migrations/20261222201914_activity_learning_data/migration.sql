-- Rename, nao drop + add: os dados da coluna seguem nas linhas existentes.
ALTER TABLE "activities" RENAME COLUMN "summary_data" TO "learning_data";

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "suggestion_ready_at" TIMESTAMP(3),
ADD COLUMN     "suggestion_used_at" TIMESTAMP(3);

-- Chave summary passa a ser diagnosis.
UPDATE "activities"
SET "learning_data" = ("learning_data" - 'summary') || jsonb_build_object('diagnosis', "learning_data"->'summary')
WHERE "learning_data" ? 'summary';

-- Referencia da sugestao ao diagnostico de onde saiu.
UPDATE "activities"
SET "learning_data" = jsonb_set(
  "learning_data" #- '{suggestion,summaryGeneratedAt}',
  '{suggestion,diagnosisGeneratedAt}',
  "learning_data"->'suggestion'->'summaryGeneratedAt'
)
WHERE "learning_data"->'suggestion' ? 'summaryGeneratedAt';

-- Sugestao ja gravada ganha a data dela.
UPDATE "activities"
SET "suggestion_ready_at" = (("learning_data"->'suggestion'->>'generatedAt')::timestamptz AT TIME ZONE 'UTC')
WHERE "learning_data" ? 'suggestion';
