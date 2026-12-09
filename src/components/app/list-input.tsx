"use client";

import { useTranslations } from "next-intl";
import { countListLines, type ListLimits } from "@/src/core/list-input";
import { LIST_TEXT_MAX_CHARS } from "@/src/lib/constants";
import { cn } from "@/src/lib/utils";

// Campo de termos, um por linha. Compartilhado pela entrada "Minha lista" e
// por "Adicionar termos". showMin so na lista nova: na adicao nao ha minimo.
export function ListInput({
  value,
  onChange,
  limits,
  showMin,
  placeholder,
  disabled,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  limits: ListLimits;
  showMin: boolean;
  placeholder: string;
  disabled?: boolean;
  className?: string;
}) {
  const t = useTranslations("app.new_activity.list");
  const count = countListLines(value);
  const isOver = count > limits.max;
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={LIST_TEXT_MAX_CHARS}
        disabled={disabled}
        aria-label={t("field_label")}
        placeholder={placeholder}
        autoCapitalize="none"
        spellCheck={false}
        className="min-h-[160px] w-full flex-1 resize-none rounded-panel border border-input bg-muted/40 px-4 py-3 text-base placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-60"
      />
      <p
        className={cn(
          "mt-2 text-sm text-muted-foreground",
          isOver && "text-destructive",
        )}
      >
        {t("counter", { count, max: limits.max })}
        {showMin && count < limits.min && ` ${t("counter_min", { min: limits.min })}`}
      </p>
    </div>
  );
}
