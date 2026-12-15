import { describe, expect, it } from "vitest";
import {
  canManageSubscription,
  hasOpenStripeSubscription,
  isCancelScheduled,
  isEndedBeforePeriodEnd,
  resolveAccessAfterEarlyCancel,
  resolveOpenSubscriptionInterval,
  resolvePaidAccessEnd,
  resolvePaymentMethod,
  resolveSubscriptionInterval,
} from "./subscription";

const openSubscription = {
  paymentProvider: "stripe",
  paymentSubscriptionId: "sub_1",
  status: "active",
  canceledAt: null,
  interval: "yearly",
};

describe("datas de acesso", () => {
  it("acesso pago vai ate o fim do periodo mais 1 dia de folga", () => {
    expect(resolvePaidAccessEnd(new Date("2026-12-31T10:00:00Z"))).toEqual(
      new Date("2027-01-01T10:00:00Z"),
    );
  });

  it("cancelamento imediato no trial devolve o fim do trial", () => {
    const createdAt = new Date("2026-12-01T10:00:00Z");
    const canceledAt = new Date("2026-12-03T10:00:00Z");
    expect(
      resolveAccessAfterEarlyCancel(createdAt, canceledAt, canceledAt),
    ).toEqual(new Date("2026-12-08T10:00:00Z"));
  });

  it("cancelamento imediato depois do trial encerra na hora", () => {
    const createdAt = new Date("2026-12-01T10:00:00Z");
    const canceledAt = new Date("2026-12-08T10:00:00Z");
    expect(
      resolveAccessAfterEarlyCancel(createdAt, canceledAt, canceledAt),
    ).toEqual(canceledAt);
  });

  it("so termina antes quem sai antes do fim do periodo", () => {
    const periodEnd = new Date("2026-12-31T10:00:00Z");
    expect(
      isEndedBeforePeriodEnd(new Date("2026-12-31T09:59:59Z"), periodEnd),
    ).toBe(true);
    expect(isEndedBeforePeriodEnd(periodEnd, periodEnd)).toBe(false);
  });
});

describe("situacao da assinatura", () => {
  it("assinatura aberta no cartao", () => {
    expect(hasOpenStripeSubscription(openSubscription)).toBe(true);
    expect(resolveOpenSubscriptionInterval(openSubscription)).toBe("yearly");
  });

  it("cancelada nao e aberta, mas segue gerenciavel", () => {
    const canceled = { ...openSubscription, canceledAt: new Date() };
    expect(hasOpenStripeSubscription(canceled)).toBe(false);
    expect(
      hasOpenStripeSubscription({ ...openSubscription, status: "canceled" }),
    ).toBe(false);
    expect(resolveOpenSubscriptionInterval(canceled)).toBeNull();
    expect(canManageSubscription(canceled)).toBe(true);
  });

  it("sem assinatura ou paga por fora nao e gerenciavel", () => {
    expect(canManageSubscription(null)).toBe(false);
    expect(
      canManageSubscription({ ...openSubscription, paymentProvider: "manual" }),
    ).toBe(false);
  });

  it("cancelamento programado por marcacao ou por data", () => {
    expect(
      isCancelScheduled({ cancel_at_period_end: true, cancel_at: null }),
    ).toBe(true);
    expect(
      isCancelScheduled({ cancel_at_period_end: false, cancel_at: 1 }),
    ).toBe(true);
    expect(
      isCancelScheduled({ cancel_at_period_end: false, cancel_at: null }),
    ).toBe(false);
  });
});

describe("dados vindos da Stripe", () => {
  it("intervalo e forma de pagamento", () => {
    expect(resolveSubscriptionInterval("year")).toBe("yearly");
    expect(resolveSubscriptionInterval("month")).toBe("monthly");
    expect(
      resolvePaymentMethod({ type: "card", card: { funding: "credit" } }),
    ).toBe("card_credit");
    expect(resolvePaymentMethod({ type: "link" })).toBe("link");
  });
});
