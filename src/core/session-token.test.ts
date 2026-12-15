import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  shouldRefreshSession,
  signSessionToken,
  verifySessionToken,
} from "./session-token";
import { signWaLoginToken } from "./wa-login-token";

const NOW = new Date("2026-12-01T12:00:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv("SESSION_SECRET", "segredo-de-teste-com-tamanho-ok-123");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sessao", () => {
  it("devolve o usuario que foi assinado", async () => {
    const token = await signSessionToken({ userId: "user_1" });
    expect(await verifySessionToken(token)).toEqual({
      userId: "user_1",
      issuedAt: NOW.getTime() / 1000,
    });
  });

  it("recusa token de outro segredo ou malformado", async () => {
    const token = await signSessionToken({ userId: "user_1" });
    vi.stubEnv("SESSION_SECRET", "outro-segredo-de-teste-tambem-ok-456");
    expect(await verifySessionToken(token)).toBeNull();
    expect(await verifySessionToken("nao-e-token")).toBeNull();
  });

  it("vale 30 dias e depois expira", async () => {
    const token = await signSessionToken({ userId: "user_1" });
    vi.setSystemTime(new Date("2026-12-31T11:59:00Z"));
    expect(await verifySessionToken(token)).not.toBeNull();
    vi.setSystemTime(new Date("2026-12-31T12:01:00Z"));
    expect(await verifySessionToken(token)).toBeNull();
  });

  it("link de login do WhatsApp nao serve como sessao", async () => {
    const token = await signWaLoginToken({ phone: "5511999999999" });
    expect(await verifySessionToken(token)).toBeNull();
  });

  it("renova so depois de 1 dia", () => {
    const nowSec = NOW.getTime() / 1000;
    expect(shouldRefreshSession(nowSec - 24 * 60 * 60, NOW)).toBe(false);
    expect(shouldRefreshSession(nowSec - 24 * 60 * 60 - 1, NOW)).toBe(true);
  });
});
