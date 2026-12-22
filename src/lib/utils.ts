import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Tokens de tailwind.config.ts; sem isso o twMerge le text-chat como cor e
// nao resolve conflito entre rounded-control e rounded-full.
const RADIUS_TOKENS = ["control", "panel", "modal", "composer", "tray"];
const CHAT_SIZE_TOKENS = ["chat-avatar", "chat-option-number"];
const CHAT_HEIGHT_TOKENS = [...CHAT_SIZE_TOKENS, "chat-word-piece", "chat-word-field"];

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["caption", "chat", "chat-meta", "chat-question", "chat-label", "chat-hint"] }],
      rounded: [{ rounded: RADIUS_TOKENS }],
      "rounded-t": [{ "rounded-t": RADIUS_TOKENS }],
      h: [{ h: ["control", "control-compact", "control-mini", "touch", "composer", "composer-icon", "recommendation", ...CHAT_HEIGHT_TOKENS] }],
      w: [{ w: ["control-mini", "composer", "composer-icon", ...CHAT_SIZE_TOKENS] }],
      "min-h": [{ "min-h": ["touch", "composer-field", "recommendation"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const getFormattedPrice = (price: number, currency: string) => {
  const numberFormat = new Intl.NumberFormat(
    currency === "BRL" ? "pt-BR" : "en-US",
    {
      minimumFractionDigits: 2,
      currency: currency,
    },
  );
  return numberFormat.format(price);
};

export function formatScore(score: number): string {
  return score === 0 ? "0" : score.toFixed(1);
}

export async function delay(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

export async function safeCall<T>(
  promise: Promise<T>,
): Promise<[T | null, Error | null]> {
  try {
    const data = await promise;
    return [data, null];
  } catch (err: any) {
    return [null, err];
  }
}

export function sanitizeText(text: string): string {
  return (
    text
      // Substitui travessão por vírgula
      .replace(/—/g, ",")
      // Substitui aspas simples por aspas duplas, mas apenas quando estiverem em torno de palavras ou frases, não em contrações ou possessivos
      .replace(
        /(^|[\s,.:;!?])'((?:[^']|'(?=[a-zA-Z]))+?)'(?=[\s,.:;!?]|$)/g,
        '$1"$2"',
      )
      // O chat usa negrito do WhatsApp (um asterisco); "**" quebra o pareamento
      .replace(/\*\*([^*]+)\*\*/g, "*$1*")
      // O modelo as vezes vaza token de outro alfabeto ("서울" no fim da dica)
      .replace(/[ \t]*[ᄀ-ᇿ぀-ヿ㄰-㆏㐀-䶿一-鿿가-힯]+/g, "")
  );
}

// convencao de storage para midias novas: <kind>/<mediaId>.<ext>
export function buildMediaPath(
  kind: string,
  mediaId: string,
  extension: string,
): string {
  return `${kind}/${mediaId}.${extension}`;
}

export function capitalizeFirst(text: string): string {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function capitalizeStrict(text: string): string {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

export function extractUrls(text: string): string[] {
  // const matches = Autolinker.parse(text, {
  //   stripPrefix: false,
  // });
  // return matches
  //   .map((match) => match.getAnchorHref())
  //   .filter((url, index, self) => self.indexOf(url) === index); // Remove duplicados
  const urlRegex = /\bhttps?:\/\/[^\s<>"'()]+\b/g;
  const matches = text.match(urlRegex) || [];
  return Array.from(new Set(matches)); // Remove duplicados
}

export function isImageUrl(url: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(url);
}

export function sanitizeWhatsAppText(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, " ") // remove quebras de linha e tabs
    .replace(/\s{4,}/g, "  ") // limita espaços consecutivos a no máximo 2
    .trim();
}

export function fmtMoney(
  cents?: number | null,
  currency = "BRL",
  locale = "pt-BR",
) {
  if (cents == null) return "-";
  return (cents / 100).toLocaleString(locale, {
    style: "currency",
    currency,
  });
}

export function fmtCents(
  cents?: number | null,
  currency = "BRL",
  locale = "pt-BR",
) {
  if (cents == null) return "-";
  return (cents / 100).toLocaleString(locale, {
    style: "currency",
    currency,
  });
}

export function fmtBRDate(d?: Date | null) {
  if (!d) return "-";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(d);
}

export function safeParseOrigin(input?: string | null): string {
  if (!input) return "";
  try {
    const url = new URL(input);
    // normaliza sem trailing slash para comparação
    return url.origin.replace(/\/$/, "");
  } catch {
    return "";
  }
}

export function isAppUrl(url: string): boolean {
  const urlOrigin = safeParseOrigin(url);
  return (
    urlOrigin !== "" &&
    urlOrigin === safeParseOrigin(process.env.NEXT_PUBLIC_APP_URL)
  );
}

export function isAllowedDomain(
  originUrl: string,
  allowedDomains: string[],
): boolean {
  if (!Array.isArray(allowedDomains) || allowedDomains.length === 0)
    return true;
  if (!originUrl) return false;
  // normalize ambos
  const o = originUrl.toLowerCase();
  return allowedDomains.some(
    (d) =>
      o === d.toLowerCase().replace(/\/$/, "") ||
      o.startsWith(d.toLowerCase().replace(/\/$/, "")),
  );
}

export function splitEmails(value: string): string[] {
  return value
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isWhatsAppNumber(phone: string): boolean {
  // Remove tudo que não for dígito
  const digits = phone.replace(/\D/g, "");

  // Regras internacionais E.164:
  // - Mínimo 7 dígitos (ex: números curtos em alguns países)
  // - Máximo 15 dígitos (padrão ITU-T E.164)
  if (digits.length < 11 || digits.length > 15) {
    return false;
  }

  // Valida formato com ou sem código do país
  // Aceita: +1234567890, 1234567890, 00 1234567890
  const pattern = /^\+?(\d{1,3})?[\s\-.]?(\(?\d{1,4}\)?[\s\-.]?){1,4}\d{4}$/;

  return pattern.test(phone.trim());
}

export function getWhatsappUrl(whatsappNumber: string): string {
  return `https://wa.me/${whatsappNumber?.replaceAll("/\D/g", "")}`;
}

export function validateHttpsUrl(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function sanitizeWhatsappContent(text: string): string {
  return text.replace(/[*_~`[\]]/g, "");
}
