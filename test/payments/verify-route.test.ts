import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  prisma: {
    payment: {
      findUnique: vi.fn(),
    },
  },
  razorpay: {
    payments: {
      fetch: vi.fn(),
    },
  },
  verifyRazorpaySignature: vi.fn(),
  reconcileCapturedPayment: vi.fn(),
  ReconciliationConflictError: class ReconciliationConflictError extends Error {},
}));

vi.mock("next-auth/next", () => ({
  getServerSession: mocks.getServerSession,
}));

vi.mock("@/app/api/auth/[...nextauth]/options", () => ({
  authOptions: {},
}));

vi.mock("@/lib/prisma", () => ({
  default: mocks.prisma,
}));

vi.mock("@/lib/razorpay", () => ({
  default: mocks.razorpay,
  verifyRazorpaySignature: mocks.verifyRazorpaySignature,
}));

vi.mock("@/lib/payments/reconcileCapturedPayment", () => {
  return {
    reconcileCapturedPayment: mocks.reconcileCapturedPayment,
    ReconciliationConflictError: mocks.ReconciliationConflictError,
  };
});

import { POST } from "@/app/api/payments/verify/route";

const requestUrl = "http://localhost:3000/api/payments/verify";
const sameOrigin = "http://localhost:3000";
const userId = "user_test_123";
const razorpayOrderId = "order_test_123";
const razorpayPaymentId = "pay_test_456";
const razorpaySignature = "a".repeat(64);

function createRequest(options: {
  origin?: string;
  body?: unknown;
  rawBody?: string;
} = {}): NextRequest {
  const headers = new Headers();
  if (options.origin !== undefined) headers.set("origin", options.origin);

  const body =
    options.rawBody !== undefined
      ? options.rawBody
      : options.body === undefined
        ? undefined
        : JSON.stringify(options.body);

  return new NextRequest(requestUrl, {
    method: "POST",
    headers,
    body,
  });
}

function validBody() {
  return {
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    razorpay_signature: razorpaySignature,
  };
}

function createStoredPayment(overrides: {
  userId?: string;
  razorpayPaymentId?: string | null;
  successfulPaymentId?: string | null;
  currency?: string;
  amountPaise?: bigint;
} = {}) {
  const paymentId = "payment_test_123";
  return {
    id: paymentId,
    userId: overrides.userId ?? userId,
    orderId: "app_order_test_123",
    amountPaise: overrides.amountPaise ?? 300000n,
    currency: overrides.currency ?? "INR",
    razorpayPaymentId:
      overrides.razorpayPaymentId === undefined
        ? null
        : overrides.razorpayPaymentId,
    fulfillmentStatus: "PENDING",
    order: {
      id: "app_order_test_123",
      userId: overrides.userId ?? userId,
      successfulPaymentId:
        overrides.successfulPaymentId === undefined
          ? null
          : overrides.successfulPaymentId,
    },
  };
}

function createProviderPayment(overrides: {
  id?: string;
  orderId?: string;
  status?: string;
  captured?: boolean;
  amount?: number | string;
  currency?: string;
} = {}) {
  return {
    id: overrides.id ?? razorpayPaymentId,
    order_id: overrides.orderId ?? razorpayOrderId,
    status: overrides.status ?? "captured",
    captured: overrides.captured ?? true,
    amount: overrides.amount ?? 300000,
    currency: overrides.currency ?? "INR",
  };
}

async function expectRejectedRequest(
  request: NextRequest,
  status: number,
  error: string,
  options: { providerFetchAllowed?: boolean } = {},
) {
  const response = await POST(request);
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
  if (options.providerFetchAllowed) {
    expect(mocks.razorpay.payments.fetch).toHaveBeenCalledOnce();
  } else {
    expect(mocks.razorpay.payments.fetch).not.toHaveBeenCalled();
  }
  expect(mocks.reconcileCapturedPayment).not.toHaveBeenCalled();
  return response;
}

describe("payment verification POST request validation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getServerSession.mockResolvedValue({ user: { id: userId } });
    mocks.verifyRazorpaySignature.mockReturnValue(true);
  });

  it("returns 403 when the Origin header is missing", async () => {
    await expectRejectedRequest(
      createRequest({ body: validBody() }),
      403,
      "Request origin is not allowed.",
    );
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns 403 when the Origin header is malformed", async () => {
    await expectRejectedRequest(
      createRequest({ origin: "not a valid origin", body: validBody() }),
      403,
      "Request origin is not allowed.",
    );
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns 403 when the request is cross-origin", async () => {
    await expectRejectedRequest(
      createRequest({
        origin: "https://attacker.example",
        body: validBody(),
      }),
      403,
      "Request origin is not allowed.",
    );
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns 401 when there is no authenticated session", async () => {
    mocks.getServerSession.mockResolvedValue(null);

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      401,
      "Sign in to verify a payment.",
    );
  });

  it("returns 401 when the authenticated session has no user ID", async () => {
    mocks.getServerSession.mockResolvedValue({ user: {} });

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      401,
      "Sign in to verify a payment.",
    );
  });

  it("returns 400 when the JSON body is malformed", async () => {
    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, rawBody: "{not-json" }),
      400,
      "Invalid payment verification request.",
    );
  });

  it("returns 400 when required fields are missing", async () => {
    await expectRejectedRequest(
      createRequest({
        origin: sameOrigin,
        body: { razorpay_order_id: razorpayOrderId },
      }),
      400,
      "Invalid payment verification request.",
    );
  });

  it("returns 400 when unexpected fields are present", async () => {
    await expectRejectedRequest(
      createRequest({
        origin: sameOrigin,
        body: { ...validBody(), unexpected: true },
      }),
      400,
      "Invalid payment verification request.",
    );
  });

  it("returns 400 when the Razorpay signature is invalid", async () => {
    mocks.verifyRazorpaySignature.mockReturnValue(false);

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      400,
      "Invalid payment signature.",
    );
  });

  it("returns 502 when fetching the Razorpay payment throws", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockRejectedValue(new Error("Razorpay unavailable"));

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      502,
      "Payment could not be verified with Razorpay.",
      { providerFetchAllowed: true },
    );
  });

  it("returns 409 when the provider payment ID differs", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(
      createProviderPayment({ id: "pay_different" }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      409,
      "Payment identity does not match this order.",
      { providerFetchAllowed: true },
    );
  });

  it("returns 409 when the provider Razorpay order ID differs", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(
      createProviderPayment({ orderId: "order_different" }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      409,
      "Payment identity does not match this order.",
      { providerFetchAllowed: true },
    );
  });

  it("returns 409 when provider status is not captured", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(
      createProviderPayment({ status: "authorized" }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      409,
      "Payment has not been captured.",
      { providerFetchAllowed: true },
    );
  });

  it("returns 409 when the provider reports captured false", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(
      createProviderPayment({ captured: false }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      409,
      "Payment has not been captured.",
      { providerFetchAllowed: true },
    );
  });

  it("returns 409 when provider amount differs from the stored payment", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(
      createProviderPayment({ amount: 299999 }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      409,
      "Payment amount does not match this order.",
      { providerFetchAllowed: true },
    );
  });

  it("returns 409 when provider currency is not INR", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(
      createProviderPayment({ currency: "USD" }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      409,
      "Payment currency does not match this order.",
      { providerFetchAllowed: true },
    );
  });

  it("calls reconciliation with locally stored data for a valid captured payment", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(createProviderPayment());
    mocks.reconcileCapturedPayment.mockResolvedValue({
      kind: "success",
      orderId: "app_order_test_123",
      paymentId: "payment_test_123",
      fulfillmentStatus: "COMMITTED",
    });

    const response = await POST(
      createRequest({ origin: sameOrigin, body: validBody() }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      orderId: "app_order_test_123",
      paymentId: "payment_test_123",
      razorpayOrderId,
      razorpayPaymentId,
      status: "captured",
      fulfillmentStatus: "COMMITTED",
    });
    expect(mocks.razorpay.payments.fetch).toHaveBeenCalledWith(razorpayPaymentId);
    expect(mocks.reconcileCapturedPayment).toHaveBeenCalledOnce();
    expect(mocks.reconcileCapturedPayment).toHaveBeenCalledWith({
      userId,
      paymentId: "payment_test_123",
      razorpayOrderId,
      razorpayPaymentId,
      capturedAt: expect.any(Date),
      amountPaise: 300000n,
      currency: "INR",
      verification: {
        source: "CHECKOUT",
        razorpaySignature,
        signatureVerifiedAt: expect.any(Date),
      },
    });
  });

  it("returns stock-unavailable details when reconciliation reports unavailable stock", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(createProviderPayment());
    mocks.reconcileCapturedPayment.mockResolvedValue({
      kind: "stock_unavailable",
      orderId: "app_order_test_123",
      paymentId: "payment_test_123",
      fulfillmentStatus: "STOCK_UNAVAILABLE",
    });

    const response = await POST(
      createRequest({ origin: sameOrigin, body: validBody() }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "Payment captured, but stock is unavailable. Refund review is pending.",
      orderId: "app_order_test_123",
      paymentId: "payment_test_123",
      status: "captured",
      fulfillmentStatus: "STOCK_UNAVAILABLE",
    });
  });

  it("returns recovery-pending details without reporting successful fulfillment", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(createProviderPayment());
    mocks.reconcileCapturedPayment.mockResolvedValue({
      kind: "recovery_pending",
      orderId: "app_order_test_123",
      paymentId: "payment_test_123",
      fulfillmentStatus: "PENDING",
    });

    const response = await POST(
      createRequest({ origin: sameOrigin, body: validBody() }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "Razorpay captured this payment, but the order requires recovery or refund review. No refund has been confirmed.",
      orderId: "app_order_test_123",
      paymentId: "payment_test_123",
      status: "captured",
      fulfillmentStatus: "PENDING",
    });
  });

  it("returns 503 with Retry-After when reconciliation is temporarily pending", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(createProviderPayment());
    mocks.reconcileCapturedPayment.mockResolvedValue({
      kind: "pending",
      orderId: "app_order_test_123",
      paymentId: "payment_test_123",
      fulfillmentStatus: "PENDING",
    });

    const response = await POST(
      createRequest({ origin: sameOrigin, body: validBody() }),
    );

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(await response.json()).toEqual({
      error: "Payment was captured, but order fulfillment is still pending. Retry verification for this same payment. Do not start a new payment.",
    });
  });

  it("returns 409 when reconciliation throws ReconciliationConflictError", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(createStoredPayment());
    mocks.razorpay.payments.fetch.mockResolvedValue(createProviderPayment());
    mocks.reconcileCapturedPayment.mockRejectedValue(
      new mocks.ReconciliationConflictError(),
    );

    const response = await POST(
      createRequest({ origin: sameOrigin, body: validBody() }),
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "This payment conflicts with the local order state.",
    });
  });

  it("returns 404 when the Razorpay order ID is unknown", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(null);

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      404,
      "Payment attempt not found.",
    );
  });

  it("returns 403 when the payment belongs to another user", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createStoredPayment({ userId: "other_user_123" }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      403,
      "This payment does not belong to your account.",
    );
  });

  it("returns 409 when the stored Razorpay payment identity conflicts", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createStoredPayment({ razorpayPaymentId: "pay_already_stored" }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      409,
      "This payment has a different captured payment identity.",
    );
  });

  it("returns 409 when another payment already claimed the order", async () => {
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createStoredPayment({ successfulPaymentId: "payment_other_456" }),
    );

    await expectRejectedRequest(
      createRequest({ origin: sameOrigin, body: validBody() }),
      409,
      "Another payment already claimed this order.",
    );
  });
});
