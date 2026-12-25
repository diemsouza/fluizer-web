"use client";

import { useLayoutEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/src/components/ui/button";
import { usePracticePill } from "./practice-pill-provider";
import { QuestionRatingControls } from "./question-rating-controls";

// A linha fica no fim do chat, fora do card: mede o card de feedback para o
// "Tirar duvida" alinhar com a borda direita dele.
function useCardWidth(messageId: string | undefined): number | undefined {
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => {
    const card = messageId
      ? document.querySelector<HTMLElement>(
          `[data-message-id="${CSS.escape(messageId)}"]`,
        )
      : null;
    if (!card) {
      setWidth(undefined);
      return;
    }
    const observer = new ResizeObserver(() => setWidth(card.offsetWidth));
    observer.observe(card);
    setWidth(card.offsetWidth);
    return () => observer.disconnect();
  }, [messageId]);
  return width;
}

export function PracticeActionsRow({
  onContinue,
  onOpenDoubt,
  isRatingVisible,
  isContinueSecondary,
}: {
  onContinue: () => void;
  onOpenDoubt: () => void;
  isRatingVisible: boolean;
  isContinueSecondary: boolean;
}) {
  const t = useTranslations("app.practice_actions");
  const tErrors = useTranslations("app.errors");
  const { hasContinueFailed, continuePractice, openDoubt, practiceActions } =
    usePracticePill();
  const canOpenDoubt = practiceActions?.isDoubtOpen === false;
  const cardWidth = useCardWidth(practiceActions?.messageId);

  function handleContinue(): void {
    onContinue();
    void continuePractice();
  }

  function handleOpenDoubt(): void {
    onOpenDoubt();
    void openDoubt();
  }

  return (
    <div className="flex flex-col gap-1">
      <div
        className="flex min-w-fit max-w-full items-center gap-2"
        style={{ width: cardWidth }}
      >
        <Button
          size="compact"
          variant={isContinueSecondary ? "secondary" : "default"}
          onClick={handleContinue}
        >
          {t("continue")}
        </Button>
        {isRatingVisible && <QuestionRatingControls />}
        {canOpenDoubt && (
          <Button
            variant="ghost"
            size="compact"
            className="ml-auto px-2 font-normal text-muted-foreground"
            onClick={handleOpenDoubt}
          >
            {t("ask_doubt")}
          </Button>
        )}
      </div>
      {hasContinueFailed && (
        <p role="alert" className="px-1 text-sm text-muted-foreground">
          {tErrors("message_failed")}
        </p>
      )}
    </div>
  );
}
