import { ExternalLink } from "lucide-react";
import { Button } from "@/src/components/ui/button";
import { cn, isAppUrl } from "@/src/lib/utils";
import type { FormattedMessage } from "@/src/types/out-message";
import type { FormattedMessageButton } from "./types";

type Interactive = NonNullable<FormattedMessage["interactive"]>;

export function InteractiveButtonList({
  interactive,
  onButtonClick,
}: {
  interactive: Interactive;
  onButtonClick?: (button: FormattedMessageButton) => void;
}) {
  if (interactive.isOptionList) {
    return (
      <OptionList interactive={interactive} onButtonClick={onButtonClick} />
    );
  }
  if (interactive.isCallToAction) {
    return (
      <CallToAction interactive={interactive} onButtonClick={onButtonClick} />
    );
  }

  return (
    <div className="-mx-3 mt-2 border-t border-black/10 dark:border-white/10">
      {interactive.buttons.map((button, i) => {
        const rowClassName = cn(
          "flex w-full items-center justify-center gap-1.5 px-3 py-2.5 text-chat font-medium text-primary transition-colors hover:bg-black/5 dark:hover:bg-white/5 min-h-11",
          i > 0 && "border-t border-black/10 dark:border-white/10",
        );
        if (button.type === "link" && button.url) {
          const isInternal = isAppUrl(button.url);
          return (
            <a
              key={button.id}
              href={button.url}
              target={isInternal ? undefined : "_blank"}
              rel={isInternal ? undefined : "noopener noreferrer"}
              className={rowClassName}
            >
              {!isInternal && <ExternalLink className="w-3.5 h-3.5 shrink-0" />}
              {button.label}
            </a>
          );
        }
        return (
          <button
            key={button.id}
            type="button"
            onClick={() => onButtonClick?.(button)}
            className={rowClassName}
          >
            {button.label}
          </button>
        );
      })}
    </div>
  );
}

// Uma acao principal e as alternativas como link discreto embaixo.
function CallToAction({
  interactive,
  onButtonClick,
}: {
  interactive: Interactive;
  onButtonClick?: (button: FormattedMessageButton) => void;
}) {
  const [primary, ...others] = interactive.buttons;
  if (!primary) return null;
  return (
    <div className="mt-3 flex flex-col items-center gap-1 pb-1">
      <Button className="w-full" onClick={() => onButtonClick?.(primary)}>
        {primary.label}
      </Button>
      {others.map((button) => (
        <Button
          key={button.id}
          variant="link"
          size="compact"
          className="font-normal text-muted-foreground"
          onClick={() => onButtonClick?.(button)}
        >
          {button.label}
        </Button>
      ))}
    </div>
  );
}

function OptionList({
  interactive,
  onButtonClick,
}: {
  interactive: Interactive;
  onButtonClick?: (button: FormattedMessageButton) => void;
}) {
  const isDisabled = Boolean(interactive.disabled);

  return (
    <div
      role="radiogroup"
      aria-label={interactive.body}
      aria-disabled={isDisabled || undefined}
      className="-mx-3 mt-2 flex flex-col gap-1.5 px-[10px] pb-1"
    >
      {interactive.buttons.map((button, index) => {
        const isSelected = button.id === interactive.selectedId;
        return (
          <button
            key={button.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={isDisabled}
            onClick={() => onButtonClick?.(button)}
            className={cn(
              "flex min-h-11 w-full items-center gap-2.5 rounded-lg border bg-transparent px-3 py-2 text-left text-chat transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              !isDisabled &&
                "border-foreground/10 hover:border-primary dark:hover:border-primary",
              isDisabled &&
                !isSelected &&
                "cursor-default border-foreground/10 text-muted-foreground opacity-50",
              isSelected &&
                "cursor-default border-foreground/25 text-foreground",
            )}
          >
            {/* Numero a partir de 1, a mesma ordem que o WhatsApp numera e que
                a resposta digitada aceita. */}
            <span
              aria-hidden
              className={cn(
                "flex h-chat-option-number w-chat-option-number shrink-0 items-center justify-center rounded-full border text-chat-hint tabular-nums",
                isSelected
                  ? "border-foreground bg-foreground font-semibold text-background"
                  : "border-foreground/30 text-muted-foreground",
              )}
            >
              {index + 1}
            </span>
            <span className="min-w-0 break-words">{button.label}</span>
          </button>
        );
      })}
    </div>
  );
}
