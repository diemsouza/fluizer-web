import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { normalizePhoneToWaId } from "../core/phone";
import { isFakeCode, resolveFakePhone } from "../core/fake-phone";
import { getFakePhoneConfig } from "../lib/fake-phone-config";
import {
  isOtpExhausted,
  isOtpExpired,
  isOtpResendAllowed,
  otpResendCooldownRemainingSec,
  OTP_EXPIRATION_MIN,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SEC,
} from "../core/otp";
import {
  consumeOtpCode,
  createOtpCode,
  findLatestOtpCode,
  incrementOtpAttempts,
} from "../repo/otp.repo";
import { sendOtpCode } from "../vendors/otp.vendor";
import { resolveWebLoginByPhone } from "./user-service";
import { AttributionCookie } from "../core/attribution";
import { User } from "../lib/prisma";
import {
  InvalidPhoneError,
  OtpAttemptsExceededError,
  OtpCooldownError,
  OtpExpiredError,
  OtpInvalidError,
} from "../lib/custom-errors";

const OTP_CODE_LENGTH = 6;

function generateOtpCode(): string {
  if (process.env.AUTH_FAKE_OTP === "true")
    return process.env.AUTH_FAKE_OTP_CODE ?? "123456";
  const max = 10 ** OTP_CODE_LENGTH;
  return randomInt(0, max).toString().padStart(OTP_CODE_LENGTH, "0");
}

export async function requestOtp(
  rawPhone: string,
): Promise<{ cooldownSec: number }> {
  if (resolveFakePhone(rawPhone, getFakePhoneConfig())) {
    return { cooldownSec: 0 };
  }
  const phone = normalizePhoneToWaId(rawPhone);
  if (!phone) throw new InvalidPhoneError();

  const now = new Date();
  const latest = await findLatestOtpCode(phone);
  const lastCreatedAt = latest?.createdAt ?? null;
  if (!isOtpResendAllowed(lastCreatedAt, now)) {
    throw new OtpCooldownError(
      otpResendCooldownRemainingSec(lastCreatedAt, now),
    );
  }

  const code = generateOtpCode();
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(now.getTime() + OTP_EXPIRATION_MIN * 60 * 1000);
  await createOtpCode(phone, codeHash, expiresAt);
  await sendOtpCode(phone, code);

  return { cooldownSec: OTP_RESEND_COOLDOWN_SEC };
}

// Valida e consome o código; devolve o número normalizado. Usado pelo login
// e pelo cadastro de número na conta logada.
export async function consumeOtp(rawPhone: string, code: string): Promise<string> {
  const fakeConfig = getFakePhoneConfig();
  const fakePhone = resolveFakePhone(rawPhone, fakeConfig);
  if (fakePhone) {
    if (!isFakeCode(code, fakeConfig)) throw new OtpInvalidError();
    return fakePhone;
  }
  const phone = normalizePhoneToWaId(rawPhone);
  if (!phone) throw new InvalidPhoneError();

  const otp = await findLatestOtpCode(phone);
  if (!otp || otp.consumedAt) throw new OtpInvalidError();

  const now = new Date();
  if (isOtpExhausted(otp.attemptsUsed)) throw new OtpAttemptsExceededError();
  if (isOtpExpired(otp.expiresAt, now)) throw new OtpExpiredError();

  const matches = await bcrypt.compare(code, otp.codeHash);
  if (!matches) {
    await incrementOtpAttempts(otp.id);
    const attemptsRemaining = Math.max(
      0,
      OTP_MAX_ATTEMPTS - (otp.attemptsUsed + 1),
    );
    throw new OtpInvalidError("Código inválido.", attemptsRemaining);
  }

  await consumeOtpCode(otp.id);
  return phone;
}

export async function verifyOtp(
  rawPhone: string,
  code: string,
  timezone?: string,
  attribution?: AttributionCookie | null,
): Promise<{ user: User; isNew: boolean }> {
  const phone = await consumeOtp(rawPhone, code);
  return resolveWebLoginByPhone(phone, timezone, attribution);
}
