"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/src/components/ui/button";
import { cn } from "@/src/lib/utils";
import type { FormattedMessage } from "@/src/types/out-message";

type Interactive = NonNullable<FormattedMessage["interactive"]>;

const PIECE_CLASS =
  "touch-target inline-flex h-chat-word-piece items-center rounded-control border px-2.5 text-chat transition-[transform,background-color] duration-100";

// Pecas embaralhadas em baixo, frase montada no campo. A peca usada deixa um
// bloco liso do mesmo tamanho, para as outras nao mudarem de lugar.
// minPieces: com distratoras sobram pecas, entao o Responder nao pode esperar
// todas no campo.
export function WordOrderBoard({
  interactive,
  time,
  minPieces,
  onSubmit,
}: {
  interactive: Interactive;
  time: ReactNode;
  minPieces: number;
  onSubmit?: (orderedIds: string[]) => void;
}) {
  const t = useTranslations("app.chat.question_format.word_order");
  const [placedIds, setPlacedIds] = useState<string[]>([]);
  const isLocked = Boolean(interactive.disabled);
  const shownIds = isLocked ? (interactive.orderedIds ?? []) : placedIds;
  const labelById = new Map(interactive.buttons.map((b) => [b.id, b.label]));
  const canSubmit = placedIds.length >= Math.max(minPieces, 1);

  function place(id: string): void {
    setPlacedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }

  function remove(id: string): void {
    setPlacedIds((prev) => prev.filter((placed) => placed !== id));
  }

  if (isLocked && shownIds.length === 0) {
    return <div className="mt-1 flex justify-end">{time}</div>;
  }

  return (
    <div className="mt-2 flex flex-col gap-2.5">
      <div
        role="group"
        aria-label={t("field_label")}
        className="flex h-chat-word-field flex-wrap content-start gap-1.5 overflow-y-auto rounded-panel border border-foreground/10 bg-foreground/[0.07] p-2"
      >
        {shownIds.map((id) => (
          <button
            key={id}
            type="button"
            disabled={isLocked}
            onClick={() => remove(id)}
            className={cn(
              PIECE_CLASS,
              "border-transparent bg-foreground text-background",
              !isLocked && "active:scale-95",
              isLocked && "cursor-default",
            )}
          >
            {labelById.get(id)}
          </button>
        ))}
        {!isLocked && placedIds.length < interactive.buttons.length && (
          <span
            aria-hidden
            className={cn(
              PIECE_CLASS,
              "w-14 border-dashed border-foreground/30 bg-transparent",
            )}
          />
        )}
      </div>
      {!isLocked && (
        <div
          role="group"
          aria-label={t("pieces_label")}
          className="flex flex-wrap gap-1.5"
        >
          {interactive.buttons.map((button) => {
            const isUsed = placedIds.includes(button.id);
            return (
              <button
                key={button.id}
                type="button"
                disabled={isUsed}
                aria-hidden={isUsed || undefined}
                tabIndex={isUsed ? -1 : undefined}
                onClick={() => place(button.id)}
                className={cn(
                  PIECE_CLASS,
                  isUsed
                    ? "cursor-default border-transparent bg-foreground/[0.08]"
                    : "border-foreground/10 bg-background hover:border-primary active:scale-95",
                )}
              >
                <span className={cn(isUsed && "invisible")}>
                  {button.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div
        className={cn(
          "flex items-center gap-3",
          isLocked ? "justify-end" : "justify-between",
        )}
      >
        {!isLocked && (
          <Button
            type="button"
            size="compact"
            disabled={!canSubmit}
            onClick={() => onSubmit?.(placedIds)}
            className="mb-2"
          >
            {t("answer")}
          </Button>
        )}
        {time}
      </div>
    </div>
  );
}
