import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signSessionToken } from "./session-token";
import { signWaLoginToken, verifyWaLoginToken } from "./wa-login-token";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  vi.stubEnv("SESSION_SECRET", "segredo-de-teste-com-tamanho-ok-123");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("link de login automatico", () => {
  it("identifica por telefone ou por e-mail", async () => {
    for (const identity of [
      { phone: "5511999999999" },
      { email: "aluno@example.com" },
    ]) {
      const token = await signWaLoginToken(identity);
      expect(await verifyWaLoginToken(token)).toEqual(identity);
    }
  });

  it("vale 24 horas", async () => {
    const token = await signWaLoginToken({ phone: "5511999999999" });
    vi.setSystemTime(new Date("2026-12-02T11:59:00Z"));
    expect(await verifyWaLoginToken(token)).not.toBeNull();
    vi.setSystemTime(new Date("2026-12-02T12:01:00Z"));
    expect(await verifyWaLoginToken(token)).toBeNull();
  });

  it("recusa token de outro segredo e token de sessao", async () => {
    const session = await signSessionToken({ userId: "user_1" });
    expect(await verifyWaLoginToken(session)).toBeNull();
    const token = await signWaLoginToken({ phone: "5511999999999" });
    vi.stubEnv("SESSION_SECRET", "outro-segredo-de-teste-tambem-ok-456");
    expect(await verifyWaLoginToken(token)).toBeNull();
  });
});
