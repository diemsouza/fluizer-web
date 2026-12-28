import { z } from "zod";
import { QuestionFormat } from "../lib/prisma";
import { ANSWER_SIDE_BY_FORMAT } from "../lib/constants";
import type {
  ContentItem,
  GeneratedContentItem,
} from "../types/content-item";
import { isTermInAnswer, toComparable } from "./eval-tip";

const contentItemSchema = z.object({
  id: z.string().min(1),
  order: z.number().int(),
  term: z.string(),
  meaning: z.string(),
  termVariants: z.array(z.string()),
  meaningVariants: z.array(z.string()),
  hint: z.string().nullable(),
  raw: z.string().nullable(),
  isActive: z.boolean().optional(),
  avoidFormats: z.array(z.nativeEnum(QuestionFormat)).optional(),
  reseedFrom: z
    .object({ activityId: z.string(), contentItemId: z.string() })
    .optional(),
});

const contentDataSchema = z.array(contentItemSchema);

// null quando o JSON nao bate com o formato: quem chama decide como logar.
export function parseContentData(value: unknown): ContentItem[] | null {
  const parsed = contentDataSchema.safeParse(value);
  if (!parsed.success) return null;
  return parsed.data
    .map(splitMeaningNote)
    .sort((a, b) => a.order - b.order);
}

const TRAILING_NOTE_PATTERN = /^(.*?)(\s*)[([]([^()[\]]+)[)\]][\s.]*$/;

// O complemento "se (entre duas opções)" e distincao, nao traducao: no meaning
// ele sairia dentro do parentese da pergunta. Marca colada na palavra
// ("cansado(a)") so sai. Nota com o proprio termo nao vira hint, porque
// entregaria a resposta e a validacao recusaria toda pergunta do item.
function splitMeaningNote<
  T extends Pick<ContentItem, "term" | "meaning" | "hint">,
>(item: T): T {
  const match = TRAILING_NOTE_PATTERN.exec(item.meaning.trim());
  if (!match) return item;
  const [, head, gap, rawNote] = match;
  const note = rawNote.trim();
  if (note === "") return item;
  if (head === "") return { ...item, meaning: note };
  const isHint = gap !== "" && !isTermInAnswer(item.term, note);
  return splitMeaningNote({
    ...item,
    meaning: head,
    hint: item.hint ?? (isHint ? note : null),
  });
}

function cleanList(values: string[]): string[] {
  return values.map((v) => v.trim()).filter((v) => v.length > 0);
}

function cleanOptional(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

export function buildContentData(
  items: GeneratedContentItem[],
  createId: () => string,
): ContentItem[] {
  return items
    .map((item) => ({
      term: item.term.trim(),
      meaning: item.meaning.trim(),
      termVariants: cleanList(item.termVariants),
      meaningVariants: cleanList(item.meaningVariants),
      hint: cleanOptional(item.hint),
      raw: cleanOptional(item.raw),
    }))
    .filter((item) => item.term.length > 0 && item.meaning.length > 0)
    .map(splitMeaningNote)
    .map((item, order) => ({
      id: createId(),
      order,
      ...item,
    }));
}

export function isContentItemActive(item: ContentItem): boolean {
  return item.isActive !== false;
}

export function countActiveContentItems(items: ContentItem[]): number {
  return items.filter(isContentItemActive).length;
}

export function findNextUnusedContentItem(
  items: ContentItem[],
  usedIds: string[],
): ContentItem | null {
  const used = new Set(usedIds);
  return (
    items.find((item) => isContentItemActive(item) && !used.has(item.id)) ??
    null
  );
}

// Itens novos entram no fim, com ids e order que continuam os existentes.
export function appendContentData(
  existing: ContentItem[],
  items: GeneratedContentItem[],
  createId: () => string,
): ContentItem[] {
  const nextOrder =
    existing.reduce((max, item) => Math.max(max, item.order), -1) + 1;
  const added = buildContentData(items, createId).map((item) => ({
    ...item,
    order: item.order + nextOrder,
  }));
  return [...existing, ...added];
}

export function findContentItem(
  items: ContentItem[],
  id: string,
): ContentItem | null {
  return items.find((item) => item.id === id) ?? null;
}

// Termos dos outros itens do material: fonte das distratoras do
// audio_word_order.
export function listOtherItemTerms(
  items: ContentItem[],
  itemId: string,
): string[] {
  return items
    .filter((item) => item.id !== itemId && isContentItemActive(item))
    .map((item) => item.term);
}

export function formatContentItemForPrompt(item: ContentItem): string {
  const lines = [
    `Termo (inglês): ${item.term}`,
    `Significado (português): ${item.meaning}`,
  ];
  if (item.hint) lines.push(`Distinção: ${item.hint}`);
  if (item.termVariants.length > 0) {
    lines.push(`Outras formas aceitas do termo: ${item.termVariants.join("; ")}`);
  }
  if (item.meaningVariants.length > 0) {
    lines.push(`Outras traduções aceitas: ${item.meaningVariants.join("; ")}`);
  }
  return lines.join("\n");
}

// As variantes vem do conteudo, geradas uma vez: o mesmo item aceita o mesmo
// conjunto de respostas em toda rodada.
export function mergeContentVariants(
  answerKeys: string[],
  item: ContentItem,
  format: QuestionFormat,
): string[] {
  const side = ANSWER_SIDE_BY_FORMAT[format];
  if (!side) return answerKeys;
  const variants = side === "term" ? item.termVariants : item.meaningVariants;
  const seen = new Set(answerKeys.map(toComparable));
  const merged = [...answerKeys];
  for (const variant of variants) {
    const key = toComparable(variant);
    if (key === "" || seen.has(key)) continue;
    seen.add(key);
    merged.push(variant);
  }
  return merged;
}

export type ReseedSource = {
  activityId: string;
  contentItemId: string;
  avoidFormats: QuestionFormat[];
  item: ContentItem;
};

function toReseedItem(source: ReseedSource, id: string): ContentItem {
  const { activityId, contentItemId, avoidFormats, item } = source;
  return {
    ...item,
    id,
    isActive: true,
    avoidFormats,
    reseedFrom: { activityId, contentItemId },
  };
}

// De cada 10 itens seguidos, no maximo 3 vem dos erros.
const ERROR_ITEMS_PER_WINDOW = 3;
const ERROR_ITEMS_WINDOW = 10;

export function resolveErrorItemCap(itemCount: number): number {
  return Math.floor((itemCount * ERROR_ITEMS_PER_WINDOW) / ERROR_ITEMS_WINDOW);
}

// Espalha pela rodada toda, porque os itens saem em ordem. O passo minimo e o
// que garante a janela de 10.
function spreadErrorItems(items: ContentItem[], added: ContentItem[]): ContentItem[] {
  const total = items.length + added.length;
  const step = Math.max(
    ERROR_ITEMS_WINDOW / ERROR_ITEMS_PER_WINDOW,
    total / (added.length + 1),
  );
  const result = [...items];
  added.forEach((item, index) => {
    result.splice(Math.floor(step * (index + 1)) - 1, 0, item);
  });
  return result;
}

function alternate<T>(first: T[], second: T[]): T[] {
  const length = Math.max(first.length, second.length);
  return Array.from({ length }, (_, i) => [first[i], second[i]])
    .flat()
    .filter((item) => item !== undefined);
}

function uniqueByTerm(items: ContentItem[]): ContentItem[] {
  const seen = new Set<string>();
  return items.filter(({ term }) => {
    const key = toComparable(term);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Termos errados voltam com id novo, junto dos itens do padrao de erro. O que o
// conteudo gerado repetir deles sai do gerado: erro so entra pela cota.
export function mixErrorItems(params: {
  items: ContentItem[];
  reseed: ReseedSource[];
  patternItems: ContentItem[];
  maxItems: number;
  createId: () => string;
}): ContentItem[] {
  const { items, reseed, patternItems, maxItems, createId } = params;
  const candidates = uniqueByTerm(
    alternate(
      patternItems,
      reseed.map((source) => toReseedItem(source, createId())),
    ),
  );
  const errorTerms = new Set(candidates.map(({ term }) => toComparable(term)));
  const fresh = items.filter(({ term }) => !errorTerms.has(toComparable(term)));
  const total = Math.min(maxItems, fresh.length + candidates.length);
  const added = candidates.slice(0, resolveErrorItemCap(total));
  if (added.length === 0) return items;
  const kept = fresh.slice(0, maxItems - added.length);
  return spreadErrorItems(kept, added).map((item, order) => ({ ...item, order }));
}
