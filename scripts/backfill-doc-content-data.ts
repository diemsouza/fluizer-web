import "dotenv/config";
import { ulid } from "ulid";
import { prisma, Prisma } from "@/src/lib/prisma";
import { sanitizeText } from "@/src/lib/utils";
import { calculatePoolSize } from "@/src/core/pool-size";
import type { ContentItem } from "@/src/types/content-item";

// Converte Doc.content (texto, um item por bloco) em Doc.contentData, liga as
// perguntas ao item por sourceContent e ajusta o questionLimit das atividades
// em andamento. Idempotente: so toca doc com contentData null.
//   npx tsx scripts/backfill-doc-content-data.ts            (dry-run)
//   npx tsx scripts/backfill-doc-content-data.ts --confirm  (grava)
//   --verbose lista item a item os casos nao decididos e os splits de virgula

const PT_WORDS = new Set([
  "de", "da", "das", "dos", "o", "os", "as", "um", "uma", "eu", "você",
  "voce", "não", "nao", "é", "para", "pra", "com", "que", "em", "na", "nas",
  "nos", "meu", "minha", "ele", "ela", "nós", "estou", "está", "esta", "ser",
  "ter", "isso", "seu", "sua", "muito", "mais", "por", "se",
]);
const EN_WORDS = new Set([
  "the", "an", "to", "of", "i", "you", "is", "are", "am", "it", "my", "your",
  "he", "she", "we", "they", "for", "with", "does", "can", "will", "be",
  "have", "has", "this", "that", "at", "up", "out", "get", "go", "what",
]);
const PT_PATTERN = /[ãõçáéíóúâêôà]|ção|ções|nh|lh|[ao]s?\b/gi;
const EN_PATTERN = /n't|'s\b|'re\b|'m\b|'ll\b|'ve\b|th|wh|ck|ing\b|ed\b|ness\b|ful\b|\bw|k|y/gi;
// Trocar o lado sem motivo e pior que deixar como veio: inverter pede
// evidencia mais forte que confirmar a ordem usual (ingles - portugues).
const INVERT_THRESHOLD = -2;

type ParsedItem = {
  item: ContentItem;
  status: "ok" | "inverted" | "undecided" | "no_separator";
  hasCommaSplit: boolean;
};

type DocReport = {
  docId: string;
  blocks: number;
  inverted: number;
  undecided: string[];
  commaSplits: string[];
  linkedQuestions: number;
  unmatchedQuestions: string[];
  limitChanges: string[];
  orderIssues: string[];
};

function splitIntoBlocks(content: string): string[] {
  return content.split(/\n\s*\n/).filter((b) => b.trim().length > 0);
}

function ptScore(text: string): number {
  const words = text.toLowerCase().split(/[^a-zà-ÿ']+/).filter(Boolean);
  const pt = words.filter((w) => PT_WORDS.has(w)).length +
    (text.match(PT_PATTERN)?.length ?? 0);
  const en = words.filter((w) => EN_WORDS.has(w)).length +
    (text.match(EN_PATTERN)?.length ?? 0);
  return pt - en;
}

function extractHint(text: string): { text: string; hint: string | null } {
  const match = text.match(/\s*\(([^()]*)\)\s*$/);
  if (!match || match.index === undefined) return { text: text.trim(), hint: null };
  const hint = match[1].trim();
  return { text: text.slice(0, match.index).trim(), hint: hint || null };
}

function splitMeaning(meaning: string): { meaning: string; variants: string[] } {
  const parts = meaning.split(",").map((p) => p.trim()).filter(Boolean);
  return { meaning: parts[0] ?? "", variants: parts.slice(1) };
}

function parseBlock(block: string, order: number): ParsedItem {
  const raw = block.trim();
  const flat = raw.replace(/\s*\n\s*/g, " ");
  const separator = flat.indexOf(" - ");
  const base = { id: ulid(), order, termVariants: [], raw };
  if (separator < 0) {
    return {
      item: { ...base, term: flat, meaning: "", meaningVariants: [], hint: null },
      status: "no_separator",
      hasCommaSplit: false,
    };
  }
  const right = extractHint(flat.slice(separator + 3));
  const left = extractHint(flat.slice(0, separator));
  const hint = right.hint ?? left.hint;
  const diff = ptScore(right.text) - ptScore(left.text);
  const isInverted = diff <= INVERT_THRESHOLD;
  const en = isInverted ? right.text : left.text;
  const pt = splitMeaning(isInverted ? left.text : right.text);
  return {
    item: {
      ...base,
      term: en,
      meaning: pt.meaning,
      meaningVariants: pt.variants,
      hint,
    },
    status: isInverted ? "inverted" : diff <= 0 ? "undecided" : "ok",
    hasCommaSplit: pt.variants.length > 0,
  };
}

function resolveLimit(
  activity: { questionCount: number; questionLimit: number },
  itemCount: number,
): number {
  const limit = calculatePoolSize(itemCount);
  return activity.questionCount <= limit ? limit : activity.questionCount;
}

type BackfillDoc = { id: string; userId: string; content: string | null };

async function backfillDoc(doc: BackfillDoc, isConfirmed: boolean): Promise<DocReport> {
  const blocks = splitIntoBlocks(doc.content ?? "");
  const parsed = blocks.map((block, order) => parseBlock(block, order));
  const items = parsed.map((p) => p.item);
  const report: DocReport = {
    docId: doc.id,
    blocks: blocks.length,
    inverted: parsed.filter((p) => p.status === "inverted").length,
    undecided: parsed
      .filter((p) => p.status === "undecided" || p.status === "no_separator")
      .map((p) => `${p.status}: ${p.item.raw}`),
    commaSplits: parsed
      .filter((p) => p.hasCommaSplit)
      .map((p) => `${p.item.raw} => ${p.item.meaning} | ${p.item.meaningVariants.join(" | ")}`),
    linkedQuestions: 0,
    unmatchedQuestions: [],
    limitChanges: [],
    orderIssues: [],
  };

  const idByBlock = new Map<string, string>();
  blocks.forEach((block, i) => {
    const key = sanitizeText(block).trim();
    if (!idByBlock.has(key)) idByBlock.set(key, items[i].id);
  });

  const activities = await prisma.activity.findMany({
    where: { docId: doc.id, userId: doc.userId },
    select: {
      id: true,
      status: true,
      roundCompleted: true,
      questionCount: true,
      questionLimit: true,
      questions: {
        where: { contentItemId: null },
        select: { id: true, sourceContent: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const questionUpdates: { id: string; contentItemId: string }[] = [];
  const activityUpdates: { id: string; questionLimit: number }[] = [];

  for (const activity of activities) {
    const usedIds = new Set<string>();
    for (const question of activity.questions) {
      const itemId = idByBlock.get((question.sourceContent ?? "").trim());
      if (!itemId) {
        report.unmatchedQuestions.push(`${question.id}: ${question.sourceContent ?? "(sem sourceContent)"}`);
        continue;
      }
      usedIds.add(itemId);
      questionUpdates.push({ id: question.id, contentItemId: itemId });
    }

    const isInProgress = activity.status === "active" && !activity.roundCompleted;
    if (!isInProgress) continue;

    const newLimit = resolveLimit(activity, items.length);
    if (newLimit !== activity.questionLimit) {
      activityUpdates.push({ id: activity.id, questionLimit: newLimit });
      report.limitChanges.push(
        `${activity.id}: questionCount=${activity.questionCount} questionLimit ${activity.questionLimit} -> ${newLimit}`,
      );
    }

    // O seletor novo pega o primeiro item nao usado; o antigo pegaria
    // blocks[questionCount]. Sem volta na lista, os dois tem que coincidir.
    if (activity.questionCount < items.length) {
      const nextNew = items.find((item) => !usedIds.has(item.id));
      const nextOld = items[activity.questionCount];
      if (nextNew?.id !== nextOld.id) {
        report.orderIssues.push(
          `${activity.id}: antigo=${nextOld.raw} novo=${nextNew?.raw ?? "(nenhum)"}`,
        );
      }
    }
  }
  report.linkedQuestions = questionUpdates.length;

  if (isConfirmed) {
    await prisma.$transaction([
      prisma.doc.updateMany({
        where: { id: doc.id, userId: doc.userId, contentData: { equals: Prisma.DbNull } },
        data: { contentData: items as unknown as Prisma.InputJsonValue },
      }),
      ...questionUpdates.map((q) =>
        prisma.question.updateMany({
          where: { id: q.id, userId: doc.userId, contentItemId: null },
          data: { contentItemId: q.contentItemId },
        }),
      ),
      ...activityUpdates.map((a) =>
        prisma.activity.updateMany({
          where: { id: a.id, userId: doc.userId },
          data: { questionLimit: a.questionLimit },
        }),
      ),
    ]);
  }
  return report;
}

function printReport(report: DocReport, isVerbose: boolean): void {
  const hasProblem =
    report.undecided.length > 0 ||
    report.unmatchedQuestions.length > 0 ||
    report.orderIssues.length > 0 ||
    report.limitChanges.length > 0 ||
    report.inverted > 0;
  if (!hasProblem && !isVerbose) return;
  console.log(
    `doc ${report.docId}: itens=${report.blocks} invertidos=${report.inverted} nao_decididos=${report.undecided.length} splits_virgula=${report.commaSplits.length} perguntas_ligadas=${report.linkedQuestions} sem_match=${report.unmatchedQuestions.length}`,
  );
  for (const line of report.limitChanges) console.log(`  limite ${line}`);
  for (const line of report.orderIssues) console.log(`  ORDEM ${line}`);
  for (const line of report.unmatchedQuestions) console.log(`  sem_match ${line}`);
  if (isVerbose) {
    for (const line of report.undecided) console.log(`  ${line}`);
    for (const line of report.commaSplits) console.log(`  virgula ${line}`);
  }
}

async function main(): Promise<void> {
  const isConfirmed = process.argv.includes("--confirm");
  const isVerbose = process.argv.includes("--verbose");

  const docs = await prisma.doc.findMany({
    where: { contentData: { equals: Prisma.DbNull }, content: { not: null } },
    select: { id: true, userId: true, content: true },
    orderBy: { createdAt: "asc" },
  });

  const totals = { docs: 0, items: 0, inverted: 0, undecided: 0, commaSplits: 0, linked: 0, unmatched: 0, limits: 0, orderIssues: 0 };
  for (const doc of docs) {
    const report = await backfillDoc(doc, isConfirmed);
    printReport(report, isVerbose);
    totals.docs++;
    totals.items += report.blocks;
    totals.inverted += report.inverted;
    totals.undecided += report.undecided.length;
    totals.commaSplits += report.commaSplits.length;
    totals.linked += report.linkedQuestions;
    totals.unmatched += report.unmatchedQuestions.length;
    totals.limits += report.limitChanges.length;
    totals.orderIssues += report.orderIssues.length;
  }

  console.log(`${isConfirmed ? "[confirm]" : "[dry-run]"} ${JSON.stringify(totals)}`);
  if (!isConfirmed) console.log("Rode com --confirm para gravar.");
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
