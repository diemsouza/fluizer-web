import {
  LIST_ADD_MAX_ITEMS,
  LIST_MAX_ITEMS,
  LIST_MIN_ITEMS,
} from "../lib/constants";

export type ListLine = {
  term: string;
  meaning: string | null;
  raw: string;
};

export type ListLimits = {
  min: number;
  max: number;
};

export type ListCountStatus = "ok" | "too_few" | "too_many" | "full";

// So o hifen (ou travessao) cercado de espacos separa termo e significado, para
// nao quebrar termos como "check-in". Marcador de lista colado ao colar de
// notas ou chat (bullet, numeracao) nao faz parte do termo.
const MEANING_SEPARATOR = " - ";
const LIST_MARKER_PATTERN = /^(?:[•·▪●*]|\d+[.)])\s+/;
const DASH_SEPARATOR_PATTERN = /\s[–—]\s/;

function cleanLine(rawLine: string): string {
  return rawLine
    .trim()
    .replace(LIST_MARKER_PATTERN, "")
    .replace(DASH_SEPARATOR_PATTERN, MEANING_SEPARATOR);
}

function parseLine(raw: string): ListLine {
  const index = raw.indexOf(MEANING_SEPARATOR);
  if (index < 0) return { term: raw, meaning: null, raw };
  const term = raw.slice(0, index).trim();
  const meaning = raw.slice(index + MEANING_SEPARATOR.length).trim();
  if (term === "") return { term: raw, meaning: null, raw };
  return { term, meaning: meaning === "" ? null : meaning, raw };
}

export function parseListLines(text: string): ListLine[] {
  const seen = new Set<string>();
  const lines: ListLine[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const raw = cleanLine(rawLine);
    const key = raw.toLowerCase();
    if (raw === "" || seen.has(key)) continue;
    seen.add(key);
    lines.push(parseLine(raw));
  }
  return lines;
}

const TITLE_PREFIX = "Minha lista";
const TITLE_TERM_COUNT = 3;
const TITLE_MAX_CHARS = 60;

export function buildListTitle(terms: string[]): string {
  const head = terms.slice(0, TITLE_TERM_COUNT).join(", ");
  const title = head === "" ? TITLE_PREFIX : `${TITLE_PREFIX}: ${head}`;
  return title.length > TITLE_MAX_CHARS
    ? `${title.slice(0, TITLE_MAX_CHARS - 1).trimEnd()}…`
    : title;
}

export function countListLines(text: string): number {
  return parseListLines(text).length;
}

// existingCount ausente = lista nova (minimo e teto total); presente = adicao
// a uma atividade existente (sem minimo, teto de uma adicao e do total).
export function resolveListLimits(existingCount?: number): ListLimits {
  if (existingCount === undefined) {
    return { min: LIST_MIN_ITEMS, max: LIST_MAX_ITEMS };
  }
  const remaining = Math.max(0, LIST_MAX_ITEMS - existingCount);
  return { min: 1, max: Math.min(LIST_ADD_MAX_ITEMS, remaining) };
}

export function checkListCount(
  count: number,
  limits: ListLimits,
): ListCountStatus {
  if (limits.max === 0) return "full";
  if (count > limits.max) return "too_many";
  if (count < limits.min) return "too_few";
  return "ok";
}
