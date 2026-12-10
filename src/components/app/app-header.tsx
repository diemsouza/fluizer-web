"use client";

import { useTranslations } from "next-intl";
import { SidebarTrigger } from "@/src/components/ui/sidebar";
import { PracticePill } from "./practice-pill";

export function AppHeader() {
  const t = useTranslations("common");
  return (
    <header
      className="absolute inset-x-0 top-0 z-30 flex h-[var(--app-header-h)] items-center gap-2 border-b border-border/40 bg-background/70 px-3 backdrop-blur-xl backdrop-saturate-150 md:hidden"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <SidebarTrigger className="h-control-mini w-control-mini" />
      <span className="truncate text-sm font-medium">{t("brand")}</span>
      <PracticePill size="mini" className="ml-auto mr-1" />
    </header>
  );
}
