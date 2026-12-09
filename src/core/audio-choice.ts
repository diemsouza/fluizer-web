import type { FormattedMessageButton } from "../types/out-message";
import { toComparable } from "./eval-tip";
import { resolveSelectedButtonId } from "./parser";
import type { DeterministicEvaluation } from "./word-order";

export const AUDIO_CHOICE_OPTION_COUNT = 4;

export function hasAudioChoiceOptions(
  options: string[],
  correct: string | undefined,
): boolean {
  if (!correct || options.length !== AUDIO_CHOICE_OPTION_COUNT) return false;
  const keys = options.map(toComparable);
  const isDistinct = new Set(keys).size === keys.length;
  return isDistinct && keys.includes(toComparable(correct));
}

// Sem LLM: a resposta vira opcao pelo botao, numero ou texto, como na trava do
// card. Texto que nao e opcao e erro. O feedback e a frase do audio, com o
// sentido certo como traducao.
export function evaluateAudioChoice(params: {
  buttons: FormattedMessageButton[];
  buttonId: string | undefined;
  answer: string;
  correct: string;
  sentence: string;
  isUserUnknown: boolean;
}): DeterministicEvaluation {
  const selectedId = resolveSelectedButtonId(
    params.buttons,
    params.buttonId,
    params.answer,
  );
  const selected = params.buttons.find((b) => b.id === selectedId);
  const isRight =
    !params.isUserUnknown &&
    !!selected &&
    toComparable(selected.label) === toComparable(params.correct);
  return {
    status: isRight ? "right" : "wrong",
    feedback_text: params.sentence,
    feedback_translation: params.correct,
    right_answer: params.correct,
    user_unknown: params.isUserUnknown,
    answer_language: "pt",
    eval_tip_class: "none",
    eval_tip: null,
    provider: null,
    model: null,
  };
}
