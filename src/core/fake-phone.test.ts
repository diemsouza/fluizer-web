import { describe, expect, it } from "vitest";
import { isFakeCode, isTestPhone, resolveFakePhone } from "./fake-phone";

const CONFIG = { prefix: "5590", nodeEnv: "development" };

describe("resolveFakePhone", () => {
  it("aceita numero dentro do prefixo e devolve so digitos", () => {
    expect(resolveFakePhone("+55 90 1234-5678", CONFIG)).toBe("559012345678");
  });

  it("recusa numero fora do prefixo", () => {
    expect(resolveFakePhone("5511987654321", CONFIG)).toBeNull();
  });

  it("recusa em producao", () => {
    expect(
      resolveFakePhone("559012345678", { ...CONFIG, nodeEnv: "production" }),
    ).toBeNull();
  });

  it("recusa sem prefixo", () => {
    expect(resolveFakePhone("559012345678", { ...CONFIG, prefix: "" })).toBeNull();
  });
});

describe("isTestPhone", () => {
  it("vale so dentro do prefixo", () => {
    expect(isTestPhone("559012345678", "5590")).toBe(true);
    expect(isTestPhone("5511987654321", "5590")).toBe(false);
  });

  it("sem telefone ou sem prefixo valido nunca e conta de teste", () => {
    expect(isTestPhone(null, "5590")).toBe(false);
    expect(isTestPhone("559012345678", undefined)).toBe(false);
    expect(isTestPhone("559012345678", "")).toBe(false);
  });
});

describe("isFakeCode", () => {
  it("aceita so o codigo fixo", () => {
    expect(isFakeCode("123456", CONFIG)).toBe(true);
    expect(isFakeCode("000000", CONFIG)).toBe(false);
  });

  it("recusa em producao", () => {
    expect(isFakeCode("123456", { ...CONFIG, nodeEnv: "production" })).toBe(false);
  });
});
