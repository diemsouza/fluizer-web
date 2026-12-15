import type { FakePhoneConfig } from "../core/fake-phone";

export function getTestPhonePrefix(): string | undefined {
  return process.env.AUTH_FAKE_PHONE_PREFIX;
}

export function getFakePhoneConfig(): FakePhoneConfig {
  return {
    prefix: process.env.AUTH_FAKE_PHONE_PREFIX,
    nodeEnv: process.env.NODE_ENV,
  };
}
