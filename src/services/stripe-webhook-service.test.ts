import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "../lib/prisma";

vi.mock("../lib/prisma", async () => import("../../prisma/generated/enums"));
vi.mock("../vendors/stripe.vendor", () => ({
  stripe: { subscriptions: { retrieve: vi.fn() } },
}));
vi.mock("../repo/users.repo", () => ({
  applyPaidPlan: vi.fn(),
  findUserById: vi.fn(),
  updateUserCheckoutData: vi.fn(),
  updateUserPlan: vi.fn(),
}));
vi.mock("../repo/subscriptions.repo", () => ({
  updateSubscriptionByPaymentSubscriptionId: vi.fn(),
  upsertSubscriptionByPaymentSubscriptionId: vi.fn(),
}));
vi.mock("../repo/activities.repo", () => ({
  findLastActiveActivityByUser: vi.fn().mockResolvedValue(null),
}));
vi.mock("../lib/channels/resolve-channel", () => ({ resolveChannel: vi.fn() }));
vi.mock("./message-sender-service", () => ({ sendAndSaveMessage: vi.fn() }));

import {
  updateSubscriptionByPaymentSubscriptionId,
  upsertSubscriptionByPaymentSubscriptionId,
} from "../repo/subscriptions.repo";
import { applyPaidPlan, findUserById, updateUserPlan } from "../repo/users.repo";
import { stripe } from "../vendors/stripe.vendor";
import { sendAndSaveMessage } from "./message-sender-service";
import {
  handleInvoicePaid,
  handleInvoicePaymentFailed,
  handleSubscriptionDeleted,
} from "./stripe-webhook-service";

const NOW = new Date("2026-12-05T12:00:00Z");
const PERIOD_END = new Date("2027-01-05T12:00:00Z");
const ACCESS_END = new Date("2027-01-06T12:00:00Z");

const toUnix = (date: Date): number => date.getTime() / 1000;

function buildSubscription(
  overrides: Partial<Stripe.Subscription> = {},
): Stripe.Subscription {
  return {
    id: "sub_1",
    metadata: { userId: "user_1" },
    customer: "cus_1",
    currency: "brl",
    status: "active",
    cancel_at_period_end: false,
    cancel_at: null,
    canceled_at: null,
    ended_at: null,
    default_payment_method: null,
    items: {
      data: [
        {
          current_period_end: toUnix(PERIOD_END),
          price: { unit_amount: 2990, recurring: { interval: "month" } },
        },
      ],
    },
    ...overrides,
  } as unknown as Stripe.Subscription;
}

const invoice = {
  id: "in_1",
  customer: "cus_1",
  amount_paid: 2990,
  billing_reason: "subscription_create",
  parent: { subscription_details: { subscription: "sub_1" } },
} as unknown as Stripe.Invoice;

function mockUser(overrides: Partial<User>): void {
  vi.mocked(findUserById).mockResolvedValue({
    id: "user_1",
    planCode: "trial",
    planStatus: "active",
    planExpiresAt: new Date("2026-12-08T12:00:00Z"),
    timezone: "America/Sao_Paulo",
    createdAt: new Date("2026-12-01T12:00:00Z"),
    ...overrides,
  } as User);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.mocked(stripe.subscriptions.retrieve).mockResolvedValue(
    buildSubscription() as Stripe.Response<Stripe.Subscription>,
  );
  vi.mocked(applyPaidPlan).mockResolvedValue(true);
  mockUser({});
});
afterEach(() => vi.useRealTimers());

describe("handleInvoicePaid", () => {
  it("primeira cobranca libera com 1 dia de folga e confirma", async () => {
    await handleInvoicePaid(invoice);
    expect(applyPaidPlan).toHaveBeenCalledWith("user_1", ACCESS_END);
    expect(sendAndSaveMessage).toHaveBeenCalledTimes(1);
    expect(sendAndSaveMessage).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user_1", intent: "payment_confirmed" }),
    );
    expect(upsertSubscriptionByPaymentSubscriptionId).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user_1",
        amount: 2990,
        currency: "BRL",
        interval: "monthly",
        currentPeriodEnd: PERIOD_END,
      }),
    );
  });

  it("renovacao com acesso vigente atualiza em silencio", async () => {
    mockUser({
      planCode: "pro",
      planExpiresAt: new Date("2026-12-06T12:00:00Z"),
    });
    await handleInvoicePaid(invoice);
    expect(applyPaidPlan).toHaveBeenCalledWith("user_1", ACCESS_END);
    expect(sendAndSaveMessage).not.toHaveBeenCalled();
  });

  it("pagamento depois de perder o acesso libera e confirma", async () => {
    mockUser({
      planCode: "pro",
      planStatus: "expired",
      planExpiresAt: new Date("2026-12-04T12:00:00Z"),
    });
    await handleInvoicePaid(invoice);
    expect(sendAndSaveMessage).toHaveBeenCalledTimes(1);
  });

  it("evento repetido do mesmo pagamento nao confirma de novo", async () => {
    vi.mocked(applyPaidPlan).mockResolvedValue(false);
    await handleInvoicePaid(invoice);
    expect(sendAndSaveMessage).not.toHaveBeenCalled();
  });

  it("fatura sem assinatura nao libera nada", async () => {
    await handleInvoicePaid({ ...invoice, parent: null } as Stripe.Invoice);
    expect(applyPaidPlan).not.toHaveBeenCalled();
  });
});

describe("handleInvoicePaymentFailed", () => {
  it("registra o status sem bloquear o acesso", async () => {
    vi.mocked(stripe.subscriptions.retrieve).mockResolvedValue(
      buildSubscription({
        status: "past_due",
      }) as Stripe.Response<Stripe.Subscription>,
    );
    await handleInvoicePaymentFailed(invoice);
    expect(updateSubscriptionByPaymentSubscriptionId).toHaveBeenCalledWith(
      "sub_1",
      { status: "past_due" },
    );
    expect(updateUserPlan).not.toHaveBeenCalled();
  });
});

describe("handleSubscriptionDeleted", () => {
  it("cancelamento imediato no trial devolve o fim do trial", async () => {
    await handleSubscriptionDeleted(
      buildSubscription({ status: "canceled", ended_at: toUnix(NOW) }),
    );
    expect(updateUserPlan).toHaveBeenCalledWith("user_1", {
      planExpiresAt: new Date("2026-12-08T12:00:00Z"),
    });
  });

  it("cancelamento imediato depois do trial encerra na hora", async () => {
    mockUser({ planCode: "pro", createdAt: new Date("2026-10-01T12:00:00Z") });
    await handleSubscriptionDeleted(
      buildSubscription({ status: "canceled", ended_at: toUnix(NOW) }),
    );
    expect(updateUserPlan).toHaveBeenCalledWith("user_1", {
      planExpiresAt: NOW,
    });
  });

  it("cancelamento no fim do periodo nao mexe no acesso", async () => {
    await handleSubscriptionDeleted(
      buildSubscription({ status: "canceled", ended_at: toUnix(PERIOD_END) }),
    );
    expect(updateSubscriptionByPaymentSubscriptionId).toHaveBeenCalled();
    expect(updateUserPlan).not.toHaveBeenCalled();
  });
});
