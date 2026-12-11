import { describe, expect, it, vi } from "vitest";
import { Level, QuestionFormat } from "../lib/prisma";
import {
  FormatCounts,
  mergeFormatCounts,
  pickNextFormat,
} from "./question-format-picker";

// lib/prisma instancia o PrismaClient no import; os testes so precisam dos enums
vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));

const RUNS = 500;

type ManyOptions = {
  level?: Level;
  termFormats?: QuestionFormat[];
  canUseImage?: boolean;
  canUseAudio?: boolean;
  canUseWordOrder?: boolean;
  formatCounts?: FormatCounts;
};

function pickMany(
  lastFormat: QuestionFormat | null,
  options: ManyOptions = {},
): Set<QuestionFormat> {
  const picked = new Set<QuestionFormat>();
  for (let i = 0; i < RUNS; i++) {
    picked.add(
      pickNextFormat(lastFormat, {
        level: options.level ?? Level.intermediate,
        termFormats: options.termFormats ?? [],
        canUseImage: options.canUseImage ?? true,
        canUseAudio: options.canUseAudio ?? true,
        canUseWordOrder: options.canUseWordOrder ?? true,
        formatCounts: options.formatCounts ?? {},
      }),
    );
  }
  return picked;
}

const ALL_FORMATS = new Set([
  QuestionFormat.gap_fill,
  QuestionFormat.recall,
  QuestionFormat.image_recognition,
  QuestionFormat.recall_inverted,
  QuestionFormat.image_transcription,
  QuestionFormat.choice,
  QuestionFormat.audio_choice,
  QuestionFormat.audio_transcription,
  QuestionFormat.audio_translation,
  QuestionFormat.word_order,
  QuestionFormat.audio_word_order,
]);

const NO_MEDIA = { canUseImage: false, canUseAudio: false };

describe("pickNextFormat", () => {
  it("intermediario e avancado sorteiam qualquer formato ja na primeira pergunta", () => {
    expect(pickMany(null, { level: Level.intermediate })).toEqual(ALL_FORMATS);
    expect(pickMany(null, { level: Level.advanced })).toEqual(ALL_FORMATS);
  });

  it("basico sorteia tudo menos transcricao e traducao de audio", () => {
    const picked = pickMany(null, { level: Level.basic });
    expect(picked.has(QuestionFormat.audio_transcription)).toBe(false);
    expect(picked.has(QuestionFormat.audio_translation)).toBe(false);
    expect(picked.size).toBe(ALL_FORMATS.size - 2);
  });

  it("termo evita os formatos que ja teve enquanto houver outro", () => {
    const termFormats = Array.from(ALL_FORMATS).filter(
      (f) => f !== QuestionFormat.recall && f !== QuestionFormat.gap_fill,
    );
    expect(pickMany(null, { termFormats })).toEqual(
      new Set([QuestionFormat.recall, QuestionFormat.gap_fill]),
    );
  });

  it("termo que ja teve todos os formatos repete entre eles", () => {
    expect(
      pickMany(null, { termFormats: Array.from(ALL_FORMATS) }),
    ).toEqual(ALL_FORMATS);
  });

  it("nao repete o formato anterior", () => {
    expect(pickMany(QuestionFormat.gap_fill).has(QuestionFormat.gap_fill)).toBe(
      false,
    );
  });

  it("choice e image_recognition nunca saem em sequencia", () => {
    const afterChoice = pickMany(QuestionFormat.choice);
    expect(afterChoice.has(QuestionFormat.image_recognition)).toBe(false);
    const afterImage = pickMany(QuestionFormat.image_recognition);
    expect(afterImage.has(QuestionFormat.choice)).toBe(false);
  });

  it("dois formatos de audio nunca saem em sequencia", () => {
    const audio = [
      QuestionFormat.audio_choice,
      QuestionFormat.audio_transcription,
      QuestionFormat.audio_translation,
      QuestionFormat.audio_word_order,
    ];
    for (const last of audio) {
      const picked = pickMany(last);
      for (const format of audio) expect(picked.has(format)).toBe(false);
    }
  });

  it("restricao de sequencia cede quando o termo so tem formatos da familia", () => {
    const termFormats = Array.from(ALL_FORMATS).filter(
      (f) => f !== QuestionFormat.choice,
    );
    expect(pickMany(QuestionFormat.image_recognition, { termFormats })).toEqual(
      new Set([QuestionFormat.choice]),
    );
  });

  it("sem midia nem montar a frase, sobram os formatos de texto", () => {
    const fallback = { ...NO_MEDIA, canUseWordOrder: false };
    expect(pickMany(null, { level: Level.basic, ...fallback })).toEqual(
      new Set([
        QuestionFormat.gap_fill,
        QuestionFormat.recall,
        QuestionFormat.recall_inverted,
        QuestionFormat.choice,
      ]),
    );
  });

  it("audio_word_order some com audio desligado ou depois do fallback", () => {
    expect(
      pickMany(null, { canUseAudio: false }).has(QuestionFormat.audio_word_order),
    ).toBe(false);
    expect(
      pickMany(null, { canUseWordOrder: false }).has(
        QuestionFormat.audio_word_order,
      ),
    ).toBe(false);
  });

  it("sorteia so entre os menos usados", () => {
    const formatCounts: FormatCounts = Object.fromEntries(
      Array.from(ALL_FORMATS).map((f) => [f, f === QuestionFormat.recall ? 0 : 1]),
    );
    expect(pickMany(null, { formatCounts })).toEqual(
      new Set([QuestionFormat.recall]),
    );
  });

  it("tentativa de midia que caiu em fallback conta como aparicao", () => {
    const formatCounts = mergeFormatCounts(
      { recall_inverted: 1, choice: 1 },
      { recall: 1 },
    );
    expect(
      pickMany(null, {
        level: Level.basic,
        ...NO_MEDIA,
        canUseWordOrder: false,
        formatCounts,
      }),
    ).toEqual(new Set([QuestionFormat.gap_fill]));
  });

  it("nunca sorteia scenario, desativado no sorteio", () => {
    for (const last of Object.values(QuestionFormat)) {
      expect(pickMany(last).has(QuestionFormat.scenario)).toBe(false);
    }
  });
});
