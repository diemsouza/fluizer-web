import type { ActivitySuggestion } from "./activity-suggestion";
import type { ActivitySummary } from "./activity-summary";

// Linha que descreve o que tem dentro da proxima atividade, nunca um veredito
// sobre a pessoa. Texto em app.suggestion_reason (pt.json e en.json).
export const SUGGESTION_REASON_KEYS = [
  "reinforce_same_topic",
  "new_topic_with_terms",
  "new_topic",
  "source_terms",
  "format_writing",
] as const;

export type SuggestionReasonKey = (typeof SUGGESTION_REASON_KEYS)[number];

export function isSuggestionReasonKey(value: unknown): value is SuggestionReasonKey {
  return SUGGESTION_REASON_KEYS.some((key) => key === value);
}

function hasWritingGap(diagnosis: ActivitySummary | null): boolean {
  return !!diagnosis?.formatReadings.some(
    ({ meaning, signal }) =>
      signal === "real_gap" && meaning === "recognizes_not_produces",
  );
}

// Continuar sem termo para reforcar nao cabe em nenhuma linha: sai sem.
export function resolveSuggestionReason(
  suggestion: ActivitySuggestion,
  diagnosis: ActivitySummary | null,
): SuggestionReasonKey | null {
  if (suggestion.kind === "source") return "source_terms";
  if (suggestion.purpose === "reinforce") return "reinforce_same_topic";
  if (hasWritingGap(diagnosis)) return "format_writing";
  const hasTerms = suggestion.reseedTerms.length > 0;
  if (suggestion.topicMode === "new_topic") {
    return hasTerms ? "new_topic_with_terms" : "new_topic";
  }
  return hasTerms ? "reinforce_same_topic" : null;
}

// Antes do modelo: so o que o codigo ja sabe. Sem troca obrigatoria e sem termo,
// o modelo pode continuar ou trocar, e qualquer linha poderia ser desmentida.
export function resolveGenericReason(params: {
  kind: ActivitySuggestion["kind"];
  hasCandidates: boolean;
  mustChangeTopic: boolean;
}): SuggestionReasonKey | null {
  const { kind, hasCandidates, mustChangeTopic } = params;
  if (kind === "source") return hasCandidates ? "source_terms" : null;
  if (mustChangeTopic) return hasCandidates ? "new_topic_with_terms" : "new_topic";
  return hasCandidates ? "reinforce_same_topic" : null;
}
