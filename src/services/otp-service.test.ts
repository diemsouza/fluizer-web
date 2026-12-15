import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../repo/otp.repo", () => ({
  consumeOtpCode: vi.fn(),
  createOtpCode: vi.fn(),
  findLatestOtpCode: vi.fn(),
  incrementOtpAttempts: vi.fn(),
}));
vi.mock("../vendors/otp.vendor", () => ({ sendOtpCode: vi.fn() }));
vi.mock("./user-service", () => ({ resolveWebLoginByPhone: vi.fn() }));
// custom-errors herda do next-auth, que nao carrega fora do Next
vi.mock("next-auth", () => ({ CredentialsSignin: class extends Error {} }));

import {
  InvalidPhoneError,
  OtpAttemptsExceededError,
  OtpCooldownError,
  OtpExpiredError,
  OtpInvalidError,
} from "../lib/custom-errors";
import {
  consumeOtpCode,
  createOtpCode,
  findLatestOtpCode,
  incrementOtpAttempts,
} from "../repo/otp.repo";
import { sendOtpCode } from "../vendors/otp.vendor";
import { consumeOtp, requestOtp } from "./otp-service";

type OtpRow = NonNullable<Awaited<ReturnType<typeof findLatestOtpCode>>>;

const NOW = new Date("2026-12-01T12:00:00Z");
const PHONE = "5511987654321";
const CODE = "482913";
const CODE_HASH = bcrypt.hashSync(CODE, 4);

function mockLatestOtp(overrides: Partial<OtpRow> = {}): void {
  vi.mocked(findLatestOtpCode).mockResolvedValue({
    id: "otp_1",
    codeHash: CODE_HASH,
    expiresAt: new Date("2026-12-01T12:05:00Z"),
    attemptsUsed: 0,
    consumedAt: null,
    createdAt: NOW,
    ...overrides,
  } as OtpRow);
}

beforeEach(() => {
  vi.clearAllMocks();
  // So o Date: o bcrypt usa timers de verdade
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("AUTH_FAKE_PHONE_PREFIX", "");
  vi.stubEnv("AUTH_FAKE_OTP", "");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("consumeOtp", () => {
  it("codigo certo e consumido e devolve o numero normalizado", async () => {
    mockLatestOtp();
    expect(await consumeOtp("(11) 98765-4321", CODE)).toBe(PHONE);
    expect(consumeOtpCode).toHaveBeenCalledWith("otp_1");
  });

  it("codigo errado conta tentativa e informa quantas restam", async () => {
    mockLatestOtp({ attemptsUsed: 1 });
    const err = await consumeOtp(PHONE, "000000").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OtpInvalidError);
    expect((err as OtpInvalidError).attemptsRemaining).toBe(3);
    expect(incrementOtpAttempts).toHaveBeenCalledWith("otp_1");
    expect(consumeOtpCode).not.toHaveBeenCalled();
  });

  it("codigo certo nao entra se usado, expirado ou sem tentativas", async () => {
    const cases = [
      { otp: { consumedAt: NOW }, error: OtpInvalidError },
      {
        otp: { expiresAt: new Date(NOW.getTime() - 1) },
        error: OtpExpiredError,
      },
      { otp: { attemptsUsed: 5 }, error: OtpAttemptsExceededError },
    ];
    for (const { otp, error } of cases) {
      mockLatestOtp(otp);
      await expect(consumeOtp(PHONE, CODE)).rejects.toBeInstanceOf(error);
    }
    expect(consumeOtpCode).not.toHaveBeenCalled();
  });

  it("sem codigo pedido ou numero invalido e recusado", async () => {
    vi.mocked(findLatestOtpCode).mockResolvedValue(null);
    await expect(consumeOtp(PHONE, CODE)).rejects.toBeInstanceOf(
      OtpInvalidError,
    );
    await expect(consumeOtp("123", CODE)).rejects.toBeInstanceOf(
      InvalidPhoneError,
    );
  });
});

describe("requestOtp", () => {
  it("envia codigo de 6 digitos, grava so o hash e expira em 5 minutos", async () => {
    vi.mocked(findLatestOtpCode).mockResolvedValue(null);
    expect(await requestOtp(PHONE)).toEqual({ cooldownSec: 30 });

    const [sentTo, code] = vi.mocked(sendOtpCode).mock.calls[0];
    const [savedPhone, hash, expiresAt] =
      vi.mocked(createOtpCode).mock.calls[0];
    expect([sentTo, savedPhone]).toEqual([PHONE, PHONE]);
    expect(code).toMatch(/^\d{6}$/);
    expect(hash).not.toContain(code);
    expect(await bcrypt.compare(code, hash)).toBe(true);
    expect(expiresAt).toEqual(new Date("2026-12-01T12:05:00Z"));
  });

  it("segura o reenvio por 30 segundos", async () => {
    mockLatestOtp({ createdAt: new Date(NOW.getTime() - 29_000) });
    await expect(requestOtp(PHONE)).rejects.toBeInstanceOf(OtpCooldownError);
    expect(sendOtpCode).not.toHaveBeenCalled();

    mockLatestOtp({ createdAt: new Date(NOW.getTime() - 30_000) });
    await requestOtp(PHONE);
    expect(sendOtpCode).toHaveBeenCalledTimes(1);
  });
});
