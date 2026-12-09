import { LEVEL_OPTIONS, type DomainId } from "../lib/constants";
import type { Level } from "../lib/prisma";
import { isDomainId } from "./activity-request";

export const DOMAIN_URL_PARAM = "domain";
export const MODE_URL_PARAM = "mode";
export const LEVEL_URL_PARAM = "level";

const APP_ENTRY_PATH = "/app";

export const NEW_ACTIVITY_MODES = ["domain", "list", "doc"] as const;
export type NewActivityMode = (typeof NEW_ACTIVITY_MODES)[number];

export type AppEntryOptions = {
  domain?: DomainId | null;
  mode?: NewActivityMode | null;
  level?: Level | null;
};

export function parseDomainParam(
  raw: string | null | undefined,
): DomainId | null {
  if (typeof raw !== "string") return null;
  return isDomainId(raw) ? raw : null;
}

export function parseModeParam(
  raw: string | null | undefined,
): NewActivityMode | null {
  return NEW_ACTIVITY_MODES.find((mode) => mode === raw) ?? null;
}

export function parseLevelParam(raw: string | null | undefined): Level | null {
  return LEVEL_OPTIONS.find((option) => option.level === raw)?.level ?? null;
}

export function buildAppEntryUrl(
  domain: DomainId | null,
  options: Omit<AppEntryOptions, "domain"> = {},
): string {
  const params = new URLSearchParams();
  if (options.mode) params.set(MODE_URL_PARAM, options.mode);
  if (domain) params.set(DOMAIN_URL_PARAM, domain);
  if (options.level) params.set(LEVEL_URL_PARAM, options.level);
  const query = params.toString();
  return query ? `${APP_ENTRY_PATH}?${query}` : APP_ENTRY_PATH;
}

// Remove so os params da modal e mantem os demais (pagamento, campanha).
export function stripEntryParams(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(DOMAIN_URL_PARAM);
  params.delete(MODE_URL_PARAM);
  params.delete(LEVEL_URL_PARAM);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}
