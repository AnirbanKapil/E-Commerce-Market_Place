import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  webhookEvent: {
    findUnique: vi.fn(),
    create: vi.fn(),
    updateMany: vi.fn(),
  },
  payment: {
    findUnique: vi.fn(),
    updateMany: vi.fn(),
  },
  reconcileCapturedPayment: vi.fn(),
  verifyRazorpayWebhookSignature: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  default: {
    razorpayWebhookEvent: mocks.webhookEvent,
    payment: mocks.payment,
  },
}));

vi.mock("@/lib/razorpay", () => ({
  verifyRazorpayWebhookSignature: mocks.verifyRazorpayWebhookSignature,
}));

vi.mock("@/lib/payments/reconcileCapturedPayment", () => ({
  reconcileCapturedPayment: mocks.reconcileCapturedPayment,
  ReconciliationConflictError: class ReconciliationConflictError extends Error {},
}));

vi.mock("@/app/generated/prisma/client", () => {
  class PrismaClientKnownRequestError extends Error {
    code = "P2002";
  }
  return {
    Prisma: {
      PrismaClientKnownRequestError,
    },
  };
});

import { POST } from "@/app/api/payments/webhook/route";

function createRequest(event: unknown, eventId = "evt_test_123") {
  return new NextRequest("http://localhost:3000/api/payments/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-razorpay-signature": "a".repeat(64),
      "x-razorpay-event-id": eventId,
    },
    body: JSON.stringify(event),
  });
}

function capturedEvent(paymentId = "pay_test_456") {
  return {
    event: "payment.captured",
    payload: {
      payment: {
        entity: {
          id: paymentId,
          order_id: "order_test_123",
          status: "captured",
          currency: "INR",
          amount: 300000,
        },
      },
    },
  };
}

function failedEvent(paymentId = "pay_test_456") {
  return {
    event: "payment.failed",
    payload: {
      payment: {
        entity: {
          id: paymentId,
          order_id: "order_test_123",
          status: "failed",
          error_code: "BAD_REQUEST",
          error_description: "Payment failed",
        },
      },
    },
  };
}

describe("Razorpay webhook route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.verifyRazorpayWebhookSignature.mockReturnValue(true);
    mocks.payment.updateMany.mockResolvedValue({ count: 1 });
  });

  it("acknowledges an already processed event", async () => {
    mocks.webhookEvent.findUnique.mockResolvedValue({
      id: "webhook_1",
      status: "PROCESSED",
    });

    const response = await POST(createRequest(capturedEvent()));

    expect(response.status).toBe(200);
    expect(mocks.reconcileCapturedPayment).not.toHaveBeenCalled();
  });

  it("does not process a duplicate while an active lease exists", async () => {
    mocks.webhookEvent.findUnique.mockResolvedValue({
      id: "webhook_1",
      status: "PROCESSING",
      lockedAt: new Date(),
      leaseOwner: "other-owner",
    });

    const response = await POST(createRequest(capturedEvent()));

    expect(response.status).toBe(409);
    expect(mocks.reconcileCapturedPayment).not.toHaveBeenCalled();
  });

  it("reclaims a stale processing lease", async () => {
    mocks.webhookEvent.findUnique
      .mockResolvedValueOnce({
        id: "webhook_1",
        status: "PROCESSING",
        lockedAt: new Date(Date.now() - 10 * 60 * 1000),
        leaseOwner: "stale-owner",
      })
      .mockResolvedValueOnce({
        id: "webhook_1",
        status: "PROCESSING",
        leaseOwner: "lease",
      });
    mocks.webhookEvent.updateMany.mockResolvedValue({ count: 1 });
    mocks.payment.findUnique.mockResolvedValue({
      id: "payment_1",
      userId: "user_1",
      razorpayOrderId: "order_test_123",
      razorpayPaymentId: null,
      amountPaise: 300000n,
      currency: "INR",
    });
    mocks.reconcileCapturedPayment.mockResolvedValue({
      kind: "stock_unavailable",
      orderId: "app_order_1",
      paymentId: "payment_1",
      fulfillmentStatus: "STOCK_UNAVAILABLE",
    });

    const response = await POST(createRequest(capturedEvent()));

    expect(response.status).toBe(200);
    expect(mocks.reconcileCapturedPayment).toHaveBeenCalledOnce();
  });

  it("returns 503 and persists FAILED for pending reconciliation", async () => {
    mocks.webhookEvent.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "webhook_1",
        status: "PROCESSING",
        leaseOwner: "lease",
      });
    mocks.webhookEvent.create.mockResolvedValue({
      id: "webhook_1",
      status: "PROCESSING",
    });
    mocks.webhookEvent.updateMany.mockResolvedValue({ count: 1 });
    mocks.payment.findUnique.mockResolvedValue({
      id: "payment_1",
      userId: "user_1",
      razorpayOrderId: "order_test_123",
      razorpayPaymentId: null,
      amountPaise: 300000n,
      currency: "INR",
    });
    mocks.reconcileCapturedPayment.mockResolvedValue({
      kind: "pending",
      orderId: "app_order_1",
      paymentId: "payment_1",
      fulfillmentStatus: "PENDING",
    });

    const response = await POST(createRequest(capturedEvent()));

    expect(response.status).toBe(503);
    expect(mocks.webhookEvent.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "FAILED",
        }),
      }),
    );
  });

  it("stops captured processing when lease ownership is lost during association", async () => {
    mocks.webhookEvent.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "webhook_1",
        status: "PROCESSING",
        leaseOwner: "lease",
      });
    mocks.webhookEvent.create.mockResolvedValue({
      id: "webhook_1",
      status: "PROCESSING",
    });
    mocks.webhookEvent.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValue({ count: 1 });
    mocks.payment.findUnique.mockResolvedValue({
      id: "payment_1",
      userId: "user_1",
      razorpayOrderId: "order_test_123",
      razorpayPaymentId: null,
      amountPaise: 300000n,
      currency: "INR",
    });

    const response = await POST(createRequest(capturedEvent()));

    expect(response.status).toBe(503);
    expect(mocks.reconcileCapturedPayment).not.toHaveBeenCalled();
    expect(mocks.webhookEvent.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { id: "webhook_1", leaseOwner: expect.any(String) },
        data: expect.objectContaining({ status: "FAILED" }),
      }),
    );
  });

  it("stops failed payment update when lease ownership is lost during association", async () => {
    mocks.webhookEvent.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "webhook_1",
        status: "PROCESSING",
        leaseOwner: "lease",
      });
    mocks.webhookEvent.create.mockResolvedValue({
      id: "webhook_1",
      status: "PROCESSING",
    });
    mocks.webhookEvent.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValue({ count: 1 });
    mocks.payment.findUnique.mockResolvedValue({
      id: "payment_1",
      razorpayPaymentId: null,
      status: "CREATED",
    });

    const response = await POST(createRequest(failedEvent()));

    expect(response.status).toBe(503);
    expect(mocks.payment.updateMany).not.toHaveBeenCalled();
  });

  it("never changes a captured payment after payment.failed", async () => {
    mocks.webhookEvent.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "webhook_1",
        status: "PROCESSING",
        leaseOwner: "lease",
      });
    mocks.webhookEvent.create.mockResolvedValue({
      id: "webhook_1",
      status: "PROCESSING",
    });
    mocks.webhookEvent.updateMany.mockResolvedValue({ count: 1 });
    mocks.payment.findUnique
      .mockResolvedValueOnce({
        id: "payment_1",
        razorpayPaymentId: null,
        status: "CAPTURED",
      })
      .mockResolvedValueOnce({
        status: "CAPTURED",
      });

    const response = await POST(createRequest(failedEvent()));

    expect(response.status).toBe(200);
    expect(mocks.payment.updateMany).not.toHaveBeenCalled();
  });

  it("does not store a failed payment id and allows a later captured attempt to reconcile", async () => {
    mocks.webhookEvent.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    mocks.webhookEvent.create
      .mockResolvedValueOnce({ id: "failed_webhook", status: "PROCESSING" })
      .mockResolvedValueOnce({ id: "captured_webhook", status: "PROCESSING" });
    mocks.webhookEvent.updateMany.mockResolvedValue({ count: 1 });
    mocks.payment.findUnique.mockResolvedValue({
      id: "payment_1",
      userId: "user_1",
      razorpayOrderId: "order_test_123",
      razorpayPaymentId: null,
      amountPaise: 300000n,
      currency: "INR",
      status: "CREATED",
    });
    mocks.reconcileCapturedPayment.mockResolvedValue({
      kind: "success",
      orderId: "app_order_1",
      paymentId: "payment_1",
      fulfillmentStatus: "COMMITTED",
    });

    const failedResponse = await POST(
      createRequest(failedEvent("pay_failed_123"), "evt_failed"),
    );
    expect(failedResponse.status).toBe(200);
    expect(mocks.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "FAILED" }),
      }),
    );
    expect(mocks.payment.updateMany.mock.calls[0][0].data).not.toHaveProperty(
      "razorpayPaymentId",
    );

    mocks.webhookEvent.updateMany.mockResolvedValue({ count: 1 });
    mocks.payment.findUnique.mockResolvedValue({
      id: "payment_1",
      userId: "user_1",
      razorpayOrderId: "order_test_123",
      razorpayPaymentId: "pay_success_456",
      amountPaise: 300000n,
      currency: "INR",
      status: "FAILED",
    });
    mocks.reconcileCapturedPayment.mockResolvedValue({
      kind: "success",
      orderId: "app_order_1",
      paymentId: "payment_1",
      fulfillmentStatus: "COMMITTED",
    });

    const capturedResponse = await POST(
      createRequest(capturedEvent("pay_success_456"), "evt_captured"),
    );
    expect(capturedResponse.status).toBe(200);
    expect(mocks.reconcileCapturedPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        razorpayOrderId: "order_test_123",
        razorpayPaymentId: "pay_success_456",
      }),
    );
  });
});
