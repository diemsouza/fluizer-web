import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../prisma/generated/client";
import type { Activity as ActivityRow } from "../../prisma/generated/client";

export type {
  User,
  Doc,
  DocItem,
  DailyUsage,
  Message,
  Question,
  WeeklyReport,
  Waitlist,
  Media,
  OtpCode,
  Notification,
  ShortLink,
  Subscription,
} from "../../prisma/generated/client";

export {
  PlanStatus,
  PlanCode,
  DocStatus,
  DocType,
  DocSource,
  Level,
  MessageRole,
  ExternalMessageStatus,
  QuestionFormat,
  QuestionStatus,
  AnswerType,
  QuestionType,
  ActivityStatus,
  AiProvider,
  EvalTipClass,
  QuestionRatingKind,
  Prisma,
} from "../../prisma/generated/client";

// Sem learningData, que o omit global tira de toda leitura: quem precisa dele usa
// select explicito.
export type Activity = Omit<ActivityRow, "learningData">;

const globalPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined;
};

// Sem anotar o retorno como PrismaClient: a anotacao apagaria o omit dos tipos.
function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    omit: { activity: { learningData: true } },
  });
}

export const prisma = globalPrisma.prisma ?? createPrismaClient();

globalPrisma.prisma = prisma;
