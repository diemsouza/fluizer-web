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
        className="grid h-control w-auto shrink-0 grid-cols-[1fr_auto] content-center gap-x-3 gap-y-0 rounded-control py-1 [&>svg]:col-start-2 [&>svg]:row-span-2 [&>svg]:row-start-1"
        aria-label={t("level_label")}
      >
        <span className="col-start-1 text-left text-caption leading-tight text-muted-foreground">
          {t("level_label")}
        </span>
        <span className="col-start-1 text-left font-semibold leading-tight">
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
