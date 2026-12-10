"use client";

import { useTranslations } from "next-intl";
import { type DomainId, getDomainLabel } from "@/src/lib/constants";
import { cn } from "@/src/lib/utils";
import { NewActivityBackHeader } from "./new-activity-back-header";

export function NewActivitySituationList({
  domain,
  situations,
  selected,
  onSelect,
  onBack,
}: {
  domain: DomainId;
  situations: string[];
  selected: string | null;
  onSelect: (situation: string) => void;
  onBack: () => void;
}) {
  const t = useTranslations("app.new_activity");
  return (
    <>
      <NewActivityBackHeader label={getDomainLabel(domain)} onBack={onBack} />
      <div
        role="radiogroup"
        aria-label={t("situations_label")}
        className="min-h-0 flex-1 overflow-y-auto px-3 pb-2 sm:px-4"
      >
        {situations.map((label) => {
          const isSelected = selected === label;
          return (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onSelect(label)}
              className={cn(
                "flex w-full items-center gap-3 rounded-control px-2 py-2.5 text-left text-base transition-colors",
                isSelected
                  ? "bg-primary/10 font-medium text-primary"
                  : "hover:bg-accent",
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
                  isSelected ? "border-primary" : "border-muted-foreground/60",
                )}
              >
                {isSelected && (
                  <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                )}
              </span>
              {label}
            </button>
          );
        })}
      </div>
    </>
  );
}
