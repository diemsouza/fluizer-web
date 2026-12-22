import { describe, expect, it } from "vitest";
import { QuestionFormat } from "../lib/prisma";
import type { ContentItem } from "../types/content-item";
import {
  appendContentData,
  buildContentData,
  copyItemsWithReseedFirst,
  findNextUnusedContentItem,
  mixReseedItems,
  mergeContentVariants,
  parseContentData,
} from "./content-data";

function buildItem(overrides: Partial<ContentItem>): ContentItem {
  return {
    id: "item-1",
    order: 0,
    term: "take off",
    meaning: "decolar",
    termVariants: [],
    meaningVariants: [],
    hint: null,
    raw: "take off - decolar",
    ...overrides,
  };
}

function sequentialIds(): () => string {
  let next = 0;
  return () => `id-${next++}`;
}

describe("buildContentData", () => {
  it("atribui id e ordem, guarda raw so quando veio e descarta item sem termo ou significado", () => {
    const items = buildContentData(
      [
        { term: " change ", meaning: "troco", termVariants: [], meaningVariants: [], hint: "dinheiro que sobrou", raw: " change - troco " },
        { term: "", meaning: "vazio", termVariants: [], meaningVariants: [], hint: null },
        { term: "get ready", meaning: "se preparar", termVariants: [" "], meaningVariants: ["se arrumar"], hint: " " },
      ],
      sequentialIds(),
    );
    expect(items).toEqual([
      {
        id: "id-0",
        order: 0,
        term: "change",
        meaning: "troco",
        termVariants: [],
        meaningVariants: [],
        hint: "dinheiro que sobrou",
        raw: "change - troco",
      },
      {
        id: "id-1",
        order: 1,
        term: "get ready",
        meaning: "se preparar",
        termVariants: [],
        meaningVariants: ["se arrumar"],
        hint: null,
        raw: null,
      },
    ]);
  });
});

describe("parseContentData", () => {
  it("devolve null para formato invalido", () => {
    expect(parseContentData(null)).toBeNull();
    expect(parseContentData("texto")).toBeNull();
    expect(parseContentData([{ term: "x" }])).toBeNull();
  });

  it("ordena por order", () => {
    const items = parseContentData([
      buildItem({ id: "b", order: 1 }),
      buildItem({ id: "a", order: 0 }),
    ]);
    expect(items?.map((i) => i.id)).toEqual(["a", "b"]);
  });
});

describe("complemento entre parenteses no meaning", () => {
  const cases = [
    { name: "vira hint", term: "whether", meaning: "se (entre duas opções)", hint: null, expected: { meaning: "se", hint: "entre duas opções" } },
    { name: "aceita colchetes", term: "change", meaning: "troco [dinheiro]", hint: null, expected: { meaning: "troco", hint: "dinheiro" } },
    { name: "hint existente prevalece", term: "whether", meaning: "se (opções)", hint: "dúvida", expected: { meaning: "se", hint: "dúvida" } },
    { name: "nota com o termo nao vira hint", term: "whether", meaning: "se (whether)", hint: null, expected: { meaning: "se", hint: null } },
    { name: "marca colada so sai", term: "tired", meaning: "cansado(a)", hint: null, expected: { meaning: "cansado", hint: null } },
    { name: "meaning todo entre parenteses nao fica vazio", term: "whether", meaning: "(se)", hint: null, expected: { meaning: "se", hint: null } },
    { name: "sem parenteses fica igual", term: "get ready", meaning: "se preparar", hint: null, expected: { meaning: "se preparar", hint: null } },
  ];

  it.each(cases)("$name", ({ term, meaning, hint, expected }) => {
    const item = buildItem({ term, meaning, hint });
    expect(buildContentData([item], sequentialIds())[0]).toMatchObject(expected);
    expect(parseContentData([item])?.[0]).toMatchObject(expected);
  });
});

describe("findNextUnusedContentItem", () => {
  it("pega o primeiro item nao usado, sem dar a volta", () => {
    const items = [buildItem({ id: "a" }), buildItem({ id: "b", order: 1 })];
    expect(findNextUnusedContentItem(items, ["a"])?.id).toBe("b");
    expect(findNextUnusedContentItem(items, ["a", "b"])).toBeNull();
  });
});

describe("mergeContentVariants", () => {
  const item = buildItem({
    termVariants: ["takeoff", "Take Off"],
    meaningVariants: ["levantar voo"],
  });

  it("soma termVariants quando a resposta e o termo", () => {
    expect(mergeContentVariants(["take off"], item, QuestionFormat.recall)).toEqual([
      "take off",
      "takeoff",
    ]);
  });

  it("soma meaningVariants no recall_inverted", () => {
    expect(
      mergeContentVariants(["decolar"], item, QuestionFormat.recall_inverted),
    ).toEqual(["decolar", "levantar voo"]);
  });

  it("nao mexe em formatos de imagem e audio", () => {
    expect(
      mergeContentVariants(["frase"], item, QuestionFormat.audio_transcription),
    ).toEqual(["frase"]);
    expect(
      mergeContentVariants(["plane"], item, QuestionFormat.image_recognition),
    ).toEqual(["plane"]);
  });
});

describe("itens inativos e adicao", () => {
  it("findNextUnusedContentItem pula item inativo", () => {
    const items = [
      buildItem({ id: "a", order: 0, isActive: false }),
      buildItem({ id: "b", order: 1 }),
    ];
    expect(findNextUnusedContentItem(items, [])?.id).toBe("b");
  });

  it("appendContentData continua ids e order sem mexer nos existentes", () => {
    const existing = [buildItem({ id: "a", order: 0 })];
    const result = appendContentData(
      existing,
      [
        {
          term: "deadline",
          meaning: "prazo",
          termVariants: [],
          meaningVariants: [],
          hint: null,
        },
      ],
      sequentialIds(),
    );
    expect(result.map((item) => [item.id, item.order])).toEqual([
      ["a", 0],
      ["id-0", 1],
    ]);
  });
});

describe("re-semeadura", () => {
  const ids = (): (() => string) => {
    let n = 0;
    return () => `n${++n}`;
  };
  const reseed = (id: string, term: string) => ({
    activityId: "a1",
    contentItemId: id,
    avoidFormats: [QuestionFormat.choice],
    item: buildItem({ id, term }),
  });

  it("espalha os re-semeados, sem repetir termo, e corta o gerado no teto", () => {
    const generated = ["g1", "g2", "g3", "g4"].map((id, order) => buildItem({ id, order, term: id }));
    const merged = mixReseedItems({
      items: generated,
      reseed: [reseed("old1", "lobby"), reseed("old2", "G1")],
      maxItems: 4,
      createId: ids(),
    });
    expect(merged.map((i) => i.term)).toEqual(["g1", "g2", "lobby", "g3"]);
    expect(merged[2]).toEqual(
      expect.objectContaining({
        id: "n1",
        avoidFormats: [QuestionFormat.choice],
        reseedFrom: { activityId: "a1", contentItemId: "old1" },
      }),
    );
    expect(merged.map((i) => i.order)).toEqual([0, 1, 2, 3]);
  });

  it("sem re-semeado devolve o gerado como veio", () => {
    const generated = [buildItem({ id: "g1" })];
    expect(mixReseedItems({ items: generated, reseed: [], maxItems: 1, createId: ids() })).toBe(generated);
  });

  it("lista copia so os ativos, com os re-semeados primeiro e ids novos", () => {
    const items = [
      buildItem({ id: "a", order: 0, term: "a" }),
      buildItem({ id: "b", order: 1, term: "b", isActive: false }),
      buildItem({ id: "c", order: 2, term: "c" }),
    ];
    const copied = copyItemsWithReseedFirst(items, [reseed("c", "c")], ids());
    expect(copied.map((i) => [i.id, i.term, i.order])).toEqual([
      ["n1", "c", 0],
      ["n2", "a", 1],
    ]);
    expect(copied[0].avoidFormats).toEqual([QuestionFormat.choice]);
    expect(parseContentData(copied)?.[0].reseedFrom).toEqual({ activityId: "a1", contentItemId: "c" });
  });
});
