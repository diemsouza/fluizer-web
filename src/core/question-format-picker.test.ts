import { describe, expect, it, vi } from "vitest";
import { QuestionFormat } from "../lib/prisma";
import {
  FormatCounts,
  mergeFormatCounts,
  pickNextFormat,
} from "./question-format-picker";
import { FORMAT_TIER } from "./question-tier";

// lib/prisma instancia o PrismaClient no import; os testes so precisam dos enums
vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));

const RUNS = 500;

type ManyOptions = {
  canUseImage?: boolean;
  canUseAudio?: boolean;
  formatCounts?: FormatCounts;
};

function pickMany(
  lastFormat: QuestionFormat | null,
  currentTier: number,
  options: ManyOptions = {},
): Set<QuestionFormat> {
  const picked = new Set<QuestionFormat>();
  for (let i = 0; i < RUNS; i++) {
    picked.add(
      pickNextFormat(lastFormat, {
        currentTier,
        canUseImage: options.canUseImage ?? true,
        canUseAudio: options.canUseAudio ?? true,
        formatCounts: options.formatCounts ?? {},
      }),
    );
  }
  return picked;
}

describe("pickNextFormat", () => {
  it("primeira pergunta sai do tier do termo", () => {
    expect(pickMany(null, 1)).toEqual(
      new Set([QuestionFormat.choice, QuestionFormat.image_recognition]),
    );
    expect(pickMany(null, 3)).toEqual(
      new Set([QuestionFormat.gap_fill, QuestionFormat.recall]),
    );
  });

  it("nunca sai do tier quando ele tem formato possivel", () => {
    for (const tier of [1, 2, 3, 4]) {
      for (const last of Object.values(QuestionFormat)) {
        for (const format of Array.from(pickMany(last, tier))) {
          expect(FORMAT_TIER[format]).toBe(tier);
        }
      }
    }
  });

  it("nao repete o formato anterior quando o tier tem outro", () => {
    expect(pickMany(QuestionFormat.gap_fill, 3)).toEqual(
      new Set([QuestionFormat.recall]),
    );
    expect(pickMany(QuestionFormat.recall_inverted, 2)).toEqual(
      new Set([QuestionFormat.audio_translation]),
    );
  });

  it("sem outro formato no tier, repete dentro dele", () => {
    expect(
      pickMany(QuestionFormat.choice, 1, { canUseImage: false }),
    ).toEqual(new Set([QuestionFormat.choice]));
  });

  it("depois de choice, tier 1 (familia de escolha inteira) repete dentro dele", () => {
    const picked = pickMany(QuestionFormat.choice, 1);
    for (const format of Array.from(picked)) expect(FORMAT_TIER[format]).toBe(1);
  });

  it("dois formatos de audio nunca saem em sequencia quando sobra outro", () => {
    expect(pickMany(QuestionFormat.audio_transcription, 2)).toEqual(
      new Set([QuestionFormat.recall_inverted]),
    );
  });

  it("sem midia, tier 1 e so choice e tier 2 e so recall_inverted", () => {
    const noMedia = { canUseImage: false, canUseAudio: false };
    expect(pickMany(QuestionFormat.gap_fill, 1, noMedia)).toEqual(
      new Set([QuestionFormat.choice]),
    );
    expect(pickMany(QuestionFormat.gap_fill, 2, noMedia)).toEqual(
      new Set([QuestionFormat.recall_inverted]),
    );
  });

  it("tier sem formato possivel desce um tier, nunca sobe", () => {
    const noMedia = { canUseImage: false, canUseAudio: false };
    expect(pickMany(QuestionFormat.choice, 4, noMedia)).toEqual(
      new Set([QuestionFormat.gap_fill, QuestionFormat.recall]),
    );
  });

  it("formato anterior de outro tier nao restringe o grupo", () => {
    expect(pickMany(QuestionFormat.choice, 3)).toEqual(
      new Set([QuestionFormat.gap_fill, QuestionFormat.recall]),
    );
  });

  it("sorteia so entre os menos usados do tier", () => {
    const picked = pickMany(QuestionFormat.choice, 3, {
      formatCounts: { gap_fill: 2, recall: 0 },
    });
    expect(picked).toEqual(new Set([QuestionFormat.recall]));
  });

  it("tentativa de midia que caiu em fallback conta como aparicao", () => {
    const counts = mergeFormatCounts(
      { recall_inverted: 1 },
      { audio_translation: 2 },
    );
    expect(pickMany(null, 2, { formatCounts: counts })).toEqual(
      new Set([QuestionFormat.recall_inverted]),
    );
  });

  it("nunca sorteia scenario, desativado no sorteio", () => {
    for (const tier of [1, 2, 3, 4]) {
      for (const last of Object.values(QuestionFormat)) {
        expect(pickMany(last, tier).has(QuestionFormat.scenario)).toBe(false);
      }
    }
  });
});
