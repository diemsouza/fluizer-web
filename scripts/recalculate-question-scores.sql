-- Recalcula a nota das perguntas respondidas e das atividades pela regua atual
-- (Product-Rules 6.3). Rodar depois do deploy, no banco de producao.
-- Pode ser repetido: o resultado depende so do estado gravado.
-- Os pesos espelham DEFAULT_SCORE_WEIGHTS (src/lib/activity-score.ts). Se
-- QUESTION_SCORE_WEIGHTS estiver definida, ajustar os valores em "weights".
-- Termina em ROLLBACK de proposito: conferir os dois SELECT e trocar por COMMIT.

BEGIN;

CREATE TEMP TABLE recalculated_scores ON COMMIT DROP AS
WITH weights AS (
  SELECT 5 AS w_right, 2 AS w_partial, 0 AS w_wrong, 1 AS w_voice,
         1 AS w_revision, 3 AS w_revision_max, 1 AS w_listening,
         4 AS w_passive_cap, 10 AS w_question_cap
),
answered AS (
  -- Pergunta reaberta: a ultima tentativa esta no snapshot mais recente.
  SELECT q.id, q.activity_id, q.score AS old_score,
         CASE WHEN q.status = 'pending' THEN s.status::text ELSE q.status::text END AS status,
         CASE WHEN q.status = 'pending' THEN s.snapshot_data->>'answerType' ELSE q.answer_type::text END AS answer_type,
         coalesce((q.metadata->>'revisionCount')::int, q.revision_count) AS revisions,
         coalesce(q.question_audio_media_id, q.feedback_audio_media_id) AS audio_id
  FROM questions q
  LEFT JOIN LATERAL (
    SELECT qs.status, qs.snapshot_data FROM question_snapshots qs
    WHERE qs.question_id = q.id
    ORDER BY qs.answered_at DESC, qs.id DESC LIMIT 1
  ) s ON true
),
listened AS (
  SELECT a.*, EXISTS (
    SELECT 1 FROM messages m
    WHERE m.question_id = a.id AND m.media_id = a.audio_id AND m.played_at IS NOT NULL
  ) AS has_played
  FROM answered a
  WHERE a.status IN ('right', 'partial', 'wrong')
)
SELECT l.id, l.activity_id, l.status, l.old_score, l.has_played,
       least(w_question_cap,
         CASE l.status WHEN 'right' THEN w_right WHEN 'partial' THEN w_partial ELSE w_wrong END
         + CASE WHEN l.status = 'right' AND l.answer_type = 'audio' THEN w_voice ELSE 0 END
         + least(w_passive_cap,
             least(w_revision_max, l.revisions * w_revision)
             + CASE WHEN l.audio_id IS NULL OR l.has_played THEN w_listening ELSE 0 END)
       ) AS new_score
FROM listened l CROSS JOIN weights;

-- Conferencia 1: o que muda, por status e nota.
SELECT status, old_score, new_score, count(*) AS questions
FROM recalculated_scores GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

UPDATE questions q
SET score = r.new_score,
    metadata = CASE
      WHEN r.has_played THEN jsonb_set(coalesce(q.metadata, '{}'::jsonb), '{audioPlayedCount}', '1'::jsonb)
      ELSE q.metadata - 'audioPlayedCount'
    END
FROM recalculated_scores r
WHERE q.id = r.id;

-- Mesma conta de computeActivityScore: media de todas as perguntas, truncada em 1 casa.
UPDATE activities a
SET score = m.mean
FROM (
  SELECT activity_id, trunc(avg(score)::numeric, 1) AS mean
  FROM questions GROUP BY activity_id
) m
WHERE m.activity_id = a.id AND a.score > 0;

-- Conferencia 2: atividades com nota e quantas passam do corte 7.
SELECT count(*) AS activities, round(avg(score)::numeric, 2) AS mean_score,
       count(*) FILTER (WHERE score >= 7) AS above_threshold
FROM activities WHERE score > 0;

ROLLBACK; -- trocar por COMMIT depois de conferir
