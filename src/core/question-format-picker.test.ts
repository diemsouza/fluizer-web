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
  canUseWordOrder?: boolean;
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
        canUseWordOrder: options.canUseWordOrder ?? true,
        formatCounts: options.formatCounts ?? {},
      }),
    );
  }
  return picked;
}

describe("pickNextFormat", () => {
  it("primeira pergunta sai do tier do termo", () => {
    expect(pickMany(null, 1)).toEqual(
      new Set([
        QuestionFormat.choice,
        QuestionFormat.image_recognition,
        QuestionFormat.audio_choice,
      ]),
    );
    expect(pickMany(null, 3)).toEqual(
      new Set([
        QuestionFormat.gap_fill,
        QuestionFormat.recall,
        QuestionFormat.audio_word_order,
      ]),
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
      new Set([QuestionFormat.recall, QuestionFormat.audio_word_order]),
    );
    expect(pickMany(QuestionFormat.recall_inverted, 2)).toEqual(
      new Set([QuestionFormat.audio_translation, QuestionFormat.word_order]),
    );
  });

  it("sem outro formato no tier, repete dentro dele", () => {
    expect(
      pickMany(QuestionFormat.choice, 1, {
        canUseImage: false,
        canUseAudio: false,
      }),
    ).toEqual(new Set([QuestionFormat.choice]));
  });

  it("depois de choice, tier 1 (familia de escolha inteira) repete dentro dele", () => {
    const picked = pickMany(QuestionFormat.choice, 1);
    for (const format of Array.from(picked)) expect(FORMAT_TIER[format]).toBe(1);
  });

  it("dois formatos de audio nunca saem em sequencia quando sobra outro", () => {
    expect(pickMany(QuestionFormat.audio_transcription, 2)).toEqual(
      new Set([QuestionFormat.recall_inverted, QuestionFormat.word_order]),
    );
  });

  it("sem midia, tier 1 e so choice e tier 2 e recall_inverted e word_order", () => {
    const noMedia = { canUseImage: false, canUseAudio: false };
    expect(pickMany(QuestionFormat.gap_fill, 1, noMedia)).toEqual(
      new Set([QuestionFormat.choice]),
    );
    expect(pickMany(QuestionFormat.gap_fill, 2, noMedia)).toEqual(
      new Set([QuestionFormat.recall_inverted, QuestionFormat.word_order]),
    );
  });

  it("word_order desligado depois do fallback cai no outro formato do tier 2", () => {
    const fallback = {
      canUseImage: false,
      canUseAudio: false,
      canUseWordOrder: false,
    };
    expect(pickMany(QuestionFormat.gap_fill, 2, fallback)).toEqual(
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
      new Set([
        QuestionFormat.gap_fill,
        QuestionFormat.recall,
        QuestionFormat.audio_word_order,
      ]),
    );
  });

  it("audio_word_order e da familia de audio: nunca depois de outro audio", () => {
    expect(pickMany(QuestionFormat.audio_translation, 3)).toEqual(
      new Set([QuestionFormat.gap_fill, QuestionFormat.recall]),
    );
    expect(pickMany(QuestionFormat.audio_word_order, 2)).toEqual(
      new Set([QuestionFormat.recall_inverted, QuestionFormat.word_order]),
    );
  });

  it("audio_choice e o audio do tier 1, fora da familia de escolha", () => {
    expect(pickMany(QuestionFormat.choice, 1)).toEqual(
      new Set([QuestionFormat.audio_choice]),
    );
    expect(pickMany(QuestionFormat.image_recognition, 1)).toEqual(
      new Set([QuestionFormat.audio_choice]),
    );
    expect(pickMany(QuestionFormat.audio_choice, 1)).toEqual(
      new Set([QuestionFormat.choice, QuestionFormat.image_recognition]),
    );
  });

  it("audio_choice nunca sai depois de outro audio nem com audio desligado", () => {
    expect(pickMany(QuestionFormat.audio_translation, 1)).toEqual(
      new Set([QuestionFormat.choice, QuestionFormat.image_recognition]),
    );
    expect(pickMany(null, 1, { canUseAudio: false })).toEqual(
      new Set([QuestionFormat.choice, QuestionFormat.image_recognition]),
    );
  });

  it("audio_word_order sai com audio desligado ou depois do fallback", () => {
    const noAudio = { canUseAudio: false };
    expect(pickMany(null, 3, noAudio)).toEqual(
      new Set([QuestionFormat.gap_fill, QuestionFormat.recall]),
    );
    const fallback = { canUseAudio: true, canUseWordOrder: false };
    expect(pickMany(null, 3, fallback)).toEqual(
      new Set([QuestionFormat.gap_fill, QuestionFormat.recall]),
    );
  });

  it("sorteia so entre os menos usados do tier", () => {
    const picked = pickMany(QuestionFormat.choice, 3, {
      formatCounts: { gap_fill: 2, recall: 0, audio_word_order: 1 },
    });
    expect(picked).toEqual(new Set([QuestionFormat.recall]));
  });

  it("tentativa de midia que caiu em fallback conta como aparicao", () => {
    const counts = mergeFormatCounts(
      { recall_inverted: 1, word_order: 1 },
      { audio_translation: 2, word_order: 1 },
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
