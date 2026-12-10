"use client";

import { useTranslations } from "next-intl";
import type { Level } from "@/src/lib/prisma";
import { LEVEL_OPTIONS } from "@/src/lib/constants";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/src/components/ui/select";

export function NewActivityLevelSelect({
  value,
  onChange,
  disabled,
}: {
  value: Level;
  onChange: (level: Level) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("app.new_activity");
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as Level)}
      disabled={disabled}
    >
      <SelectTrigger
        className="h-control w-auto shrink-0 gap-2 rounded-control max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:content-center max-sm:gap-x-3 max-sm:gap-y-0 max-sm:py-1 sm:min-w-[10rem] max-sm:[&>svg]:col-start-2 max-sm:[&>svg]:row-span-2 max-sm:[&>svg]:row-start-1"
        aria-label={t("level_label")}
      >
        <span className="text-left text-muted-foreground max-sm:col-start-1 max-sm:text-caption max-sm:leading-tight">
          {t("level_label")}
        </span>
        <span className="flex-1 text-left font-semibold max-sm:col-start-1 max-sm:leading-tight">
          {t(`levels.${value}`)}
        </span>
      </SelectTrigger>
      <SelectContent>
        {LEVEL_OPTIONS.map((option) => (
          <SelectItem key={option.level} value={option.level}>
            {t(`levels.${option.level}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
