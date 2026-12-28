// O botao carrega a atividade de origem: o toque pode chegar depois de outra
// atividade ja estar ativa.
const SUGGESTION_BUTTON_PREFIX = "suggestion_advance:";
// Cards antigos do historico, de quando o reforco era outro tipo de sugestao.
const LEGACY_REINFORCE_PREFIX = "suggestion_reinforce:";

export function buildSuggestionButtonId(activityId: string): string {
  return `${SUGGESTION_BUTTON_PREFIX}${activityId}`;
}

// Id da atividade de origem, ou null quando nao e botao de sugestao.
export function parseSuggestionButtonId(buttonId: string | undefined): string | null {
  const prefix = [SUGGESTION_BUTTON_PREFIX, LEGACY_REINFORCE_PREFIX].find((p) =>
    buttonId?.startsWith(p),
  );
  return (prefix && buttonId?.slice(prefix.length)) || null;
}

export function isSuggestionButtonId(buttonId: string): boolean {
  return parseSuggestionButtonId(buttonId) !== null;
}
