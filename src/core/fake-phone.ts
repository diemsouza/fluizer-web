export type FakePhoneConfig = {
  prefix?: string;
  nodeEnv?: string;
};

export const FAKE_PHONE_CODE = "123456";
const NON_DIGITS = /\D/g;

// Fora de producao e com prefixo valido.
function isFakePhoneActive(config: FakePhoneConfig): boolean {
  if (config.nodeEnv === "production") return false;
  return !!config.prefix && /^\d+$/.test(config.prefix);
}

// Devolve so os digitos quando o numero esta na faixa falsa. O numero falso
// nao passa por normalizePhoneToWaId, que o recusa como invalido.
export function resolveFakePhone(
  rawPhone: string,
  config: FakePhoneConfig,
): string | null {
  if (!isFakePhoneActive(config) || !config.prefix) return null;
  const digits = rawPhone.replace(NON_DIGITS, "");
  return digits.startsWith(config.prefix) ? digits : null;
}

// Conta de teste e o telefone dentro da faixa falsa, em qualquer ambiente.
export function isTestPhone(
  phone: string | null | undefined,
  prefix: string | undefined,
): boolean {
  if (!phone || !prefix || !/^\d+$/.test(prefix)) return false;
  return phone.startsWith(prefix);
}

export function isFakeCode(code: string, config: FakePhoneConfig): boolean {
  return isFakePhoneActive(config) && code === FAKE_PHONE_CODE;
}
