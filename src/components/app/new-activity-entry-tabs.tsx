"use client";

import { useTranslations } from "next-intl";
import {
  NEW_ACTIVITY_MODES,
  type NewActivityMode,
} from "@/src/core/domain-param";
import { cn } from "@/src/lib/utils";

export function NewActivityEntryTabs({
  value,
  onChange,
}: {
  value: NewActivityMode;
  onChange: (mode: NewActivityMode) => void;
}) {
  const t = useTranslations("app.new_activity");
  return (
    <div
      role="tablist"
      aria-label={t("entries_label")}
      className="grid shrink-0 grid-cols-3 gap-2 px-5 pt-3 sm:px-6"
    >
      {NEW_ACTIVITY_MODES.map((mode) => {
        const isActive = mode === value;
        return (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(mode)}
            className={cn(
              "touch-target h-9 min-w-0 truncate rounded-full border px-3 text-sm font-semibold transition-colors",
              isActive
                ? "border-transparent bg-foreground text-background"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {t(`entries.${mode}.label`)}
          </button>
        );
      })}
    </div>
  );
}
