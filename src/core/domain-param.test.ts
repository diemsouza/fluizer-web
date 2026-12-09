import { describe, expect, it } from "vitest";
import {
  buildAppEntryUrl,
  parseDomainParam,
  parseLevelParam,
  parseModeParam,
  stripEntryParams,
} from "./domain-param";

describe("parseDomainParam", () => {
  it("aceita os ids de DOMAINS", () => {
    expect(parseDomainParam("daily_life")).toBe("daily_life");
    expect(parseDomainParam("travel")).toBe("travel");
    expect(parseDomainParam("education")).toBe("education");
    expect(parseDomainParam("work")).toBe("work");
  });

  it("ignora valor ausente, desconhecido ou com caixa diferente", () => {
    expect(parseDomainParam(null)).toBeNull();
    expect(parseDomainParam(undefined)).toBeNull();
    expect(parseDomainParam("")).toBeNull();
    expect(parseDomainParam("xpto")).toBeNull();
    expect(parseDomainParam("Travel")).toBeNull();
  });
});

describe("buildAppEntryUrl", () => {
  it("monta /app com e sem domain", () => {
    expect(buildAppEntryUrl(null)).toBe("/app");
    expect(buildAppEntryUrl("work")).toBe("/app?domain=work");
  });
});

describe("stripEntryParams", () => {
  it("remove so o domain", () => {
    expect(stripEntryParams("?domain=work")).toBe("");
    expect(stripEntryParams("?domain=work&utm_source=x")).toBe("?utm_source=x");
    expect(stripEntryParams("")).toBe("");
  });
});

describe("parseModeParam e parseLevelParam", () => {
  it("aceita so os valores conhecidos", () => {
    expect(parseModeParam("list")).toBe("list");
    expect(parseModeParam("doc")).toBe("doc");
    expect(parseModeParam("domain")).toBe("domain");
    expect(parseModeParam("material")).toBeNull();
    expect(parseModeParam(null)).toBeNull();
    expect(parseLevelParam("advanced")).toBe("advanced");
    expect(parseLevelParam("Basic")).toBeNull();
    expect(parseLevelParam(undefined)).toBeNull();
  });
});

describe("buildAppEntryUrl com mode e level", () => {
  it("combina os tres parametros", () => {
    expect(buildAppEntryUrl(null, { mode: "list", level: "advanced" })).toBe(
      "/app?mode=list&level=advanced",
    );
    expect(buildAppEntryUrl("travel", { mode: "domain" })).toBe(
      "/app?mode=domain&domain=travel",
    );
  });
});

describe("stripEntryParams com mode e level", () => {
  it("remove os tres e mantem o resto", () => {
    expect(stripEntryParams("?mode=list&level=basic&domain=work&x=1")).toBe(
      "?x=1",
    );
  });
});
