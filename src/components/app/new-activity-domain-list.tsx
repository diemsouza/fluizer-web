"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { type DomainId, getDomainLabel } from "@/src/lib/constants";

function DomainCard({
  title,
  subtitle,
  onClick,
}: {
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 rounded-panel border border-border px-4 py-4 text-left transition-colors hover:bg-accent"
    >
      <span className="min-w-0">
        <span className="block text-base font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">
          {subtitle}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
    </button>
  );
}

// Rola quando nao cabe: a opcao Recomendado entra acima dos cinco cards.
export function NewActivityDomainList({
  domains,
  recommendation,
  onSelectDomain,
  onSelectOther,
}: {
  domains: DomainId[];
  recommendation?: ReactNode;
  onSelectDomain: (domain: DomainId) => void;
  onSelectOther: () => void;
}) {
  const t = useTranslations("app.new_activity");
  return (
    <nav
      aria-label={t("domains_label")}
      className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pt-4 pb-4 sm:px-6"
    >
      {recommendation}
      {domains.map((domain) => (
        <DomainCard
          key={domain}
          title={getDomainLabel(domain)}
          subtitle={t(`domain_subtitles.${domain}`)}
          onClick={() => onSelectDomain(domain)}
        />
      ))}
      <DomainCard
        title={t("other_subjects")}
        subtitle={t("domain_subtitles.other")}
        onClick={onSelectOther}
      />
    </nav>
  );
}
