import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { Prisma } from "@/app/generated/prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    payment: {
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
  },
  razorpay: {
    orders: {
      create: vi.fn(),
      all: vi.fn(),
      fetch: vi.fn(),
      fetchPayments: vi.fn(),
    },
  },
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
  razorpayKeyId: "rzp_test_mock",
}));

import { POST } from "@/app/api/payments/order/route";

const requestUrl = "http://localhost:3000/api/payments/order";
const sameOrigin = "http://localhost:3000";
const validIdempotencyKey = "checkout-request-123";

function createRequest(options: {
  origin?: string;
  idempotencyKey?: string;
} = {}): NextRequest {
  const headers = new Headers();
  if (options.origin !== undefined) headers.set("origin", options.origin);
  if (options.idempotencyKey !== undefined) {
    headers.set("idempotency-key", options.idempotencyKey);
  }

  return new NextRequest(requestUrl, { method: "POST", headers });
}

async function expectRejectedRequest(request: NextRequest, status: number) {
  const response = await POST(request);

  expect(response.status).toBe(status);
  expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  expect(mocks.razorpay.orders.create).not.toHaveBeenCalled();

  return response;
}

function createCartItem(overrides: {
  productId?: string;
  quantity?: number;
  isActive?: boolean;
  stock?: number;
  price?: string;
} = {}) {
  return {
    productId: overrides.productId ?? "product_test_123",
    quantity: overrides.quantity ?? 1,
    product: {
      name: "Test product",
      isActive: overrides.isActive ?? true,
      stock: overrides.stock ?? 5,
      price: new Prisma.Decimal(overrides.price ?? "12.50"),
      storeId: null,
      store: null,
    },
  };
}

function configureCartTransaction(cartItems: ReturnType<typeof createCartItem>[]) {
  const lockedProducts = Array.from(
    new Map(
      cartItems.map(({ productId, product }) => [
        productId,
        { id: productId, storeId: product.storeId },
      ]),
    ).values(),
  );
  const transaction = {
    $queryRaw: vi.fn()
      .mockResolvedValueOnce([{ id: "user_test_123" }])
      .mockResolvedValueOnce(lockedProducts)
      .mockResolvedValue([]),
    cartItem: {
      findMany: vi.fn().mockResolvedValue(cartItems),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    product: {
      update: vi.fn(),
    },
    payment: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
    },
    order: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    orderItem: {
      create: vi.fn(),
      createMany: vi.fn(),
    },
    orderFulfillment: {
      create: vi.fn(),
      createMany: vi.fn(),
    },
  };

  mocks.prisma.$transaction.mockImplementation(async (callback) => callback(transaction));
  return transaction;
}

type SuccessfulAttemptIds = {
  paymentId: string;
  applicationOrderId: string;
  razorpayOrderId: string;
};

function configureSuccessfulPaymentCreation(
  cartItems: ReturnType<typeof createCartItem>[],
  ids: SuccessfulAttemptIds,
) {
  const transaction = configureCartTransaction(cartItems);

  transaction.order.create.mockResolvedValue({ id: ids.applicationOrderId });
  transaction.payment.create.mockResolvedValue({
    id: ids.paymentId,
    orderId: ids.applicationOrderId,
    userId: "user_test_123",
    amountPaise: 300000n,
    currency: "INR",
    status: "CREATING",
    fulfillmentStatus: "PENDING",
    createdAt: new Date(),
    razorpayOrderId: null,
    failureCode: null,
    reconciliationStatus: "NOT_REQUIRED",
    order: {
      userId: "user_test_123",
      status: "PENDING",
      successfulPaymentId: null,
    },
  });
  mocks.prisma.payment.updateMany.mockResolvedValue({ count: 1 });
  mocks.prisma.payment.findUnique.mockResolvedValue({
    status: "CREATED",
    order: { status: "PENDING", successfulPaymentId: null },
  });
  mocks.razorpay.orders.create.mockResolvedValue({
    id: ids.razorpayOrderId,
    receipt: ids.paymentId,
    amount: 300000,
    currency: "INR",
    notes: {
      paymentId: ids.paymentId,
      applicationOrderId: ids.applicationOrderId,
    },
    amount_paid: 0,
    amount_due: 300000,
    status: "created",
    attempts: 0,
  });

  return transaction;
}

function getPersistedAttemptKey(
  transaction: ReturnType<typeof configureCartTransaction>,
): string {
  const attemptKey: string = transaction.payment.create.mock.calls[0][0].data.attemptKey;
  expect(attemptKey).toMatch(/^checkout:v1:[a-f0-9]{64}:[a-f0-9]{64}$/);
  return attemptKey;
}

function createExistingPaymentAttempt(
  attemptKey: string,
  ids: SuccessfulAttemptIds,
) {
  return {
    id: ids.paymentId,
    attemptKey,
    orderId: ids.applicationOrderId,
    userId: "user_test_123",
    amountPaise: 300000n,
    currency: "INR",
    status: "CREATED",
    fulfillmentStatus: "PENDING",
    createdAt: new Date(),
    razorpayOrderId: ids.razorpayOrderId,
    failureCode: null,
    reconciliationStatus: "NOT_REQUIRED",
    order: {
      userId: "user_test_123",
      status: "PENDING",
      successfulPaymentId: null,
    },
  };
}

function getAttemptPrefix(attemptKey: string): string {
  return attemptKey.slice(0, attemptKey.lastIndexOf(":") + 1);
}

function getIdempotencyDigest(idempotencyKey: string): string {
  return createHash("sha256")
    .update(`user_test_123\0${idempotencyKey}`)
    .digest("hex");
}

async function expectExistingPaymentResponse(
  response: Response,
  ids: SuccessfulAttemptIds,
) {
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({
    razorpayOrderId: ids.razorpayOrderId,
    amountPaise: 300000,
    currency: "INR",
    keyId: "rzp_test_mock",
    paymentId: ids.paymentId,
  });
}

async function expectCartValidationFailure(
  cartItems: ReturnType<typeof createCartItem>[],
  status: number,
) {
  const transaction = configureCartTransaction(cartItems);
  const response = await POST(createRequest({
    origin: sameOrigin,
    idempotencyKey: validIdempotencyKey,
  }));

  expect(response.status).toBe(status);
  expect(mocks.prisma.$transaction).toHaveBeenCalledOnce();
  expect(transaction.payment.create).not.toHaveBeenCalled();
  expect(transaction.order.create).not.toHaveBeenCalled();
  expect(mocks.razorpay.orders.create).not.toHaveBeenCalled();
}

describe("payment order POST request validation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getServerSession.mockResolvedValue({ user: { id: "user_test_123" } });
  });

  it("returns 403 when the Origin header is missing", async () => {
    await expectRejectedRequest(createRequest(), 403);
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns 403 when the Origin header is malformed", async () => {
    await expectRejectedRequest(createRequest({
      origin: "not a valid origin",
    }), 403);
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns 403 when the request is cross-origin", async () => {
    await expectRejectedRequest(createRequest({
      origin: "https://attacker.example",
    }), 403);
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns 401 when there is no authenticated session", async () => {
    mocks.getServerSession.mockResolvedValue(null);

    await expectRejectedRequest(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }), 401);
  });

  it("returns 401 when the authenticated session has no user ID", async () => {
    mocks.getServerSession.mockResolvedValue({ user: {} });

    await expectRejectedRequest(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }), 401);
  });

  it("returns 400 when the Idempotency-Key header is missing", async () => {
    await expectRejectedRequest(createRequest({ origin: sameOrigin }), 400);
  });

  it.each([
    ["shorter than 16 characters", "short-key-12345"],
    ["longer than 128 characters", "a".repeat(129)],
    ["containing characters outside the accepted pattern", "invalid key value"],
  ])("returns 400 for an Idempotency-Key %s", async (_description, idempotencyKey) => {
    await expectRejectedRequest(createRequest({
      origin: sameOrigin,
      idempotencyKey,
    }), 400);
  });

  it("returns 400 when the authenticated customer's cart is empty", async () => {
    await expectCartValidationFailure([], 400);
  });

  it("returns 422 when a cart item has an invalid quantity", async () => {
    await expectCartValidationFailure([createCartItem({ quantity: 0 })], 422);
  });

  it("returns 409 when a cart contains an inactive product", async () => {
    await expectCartValidationFailure([createCartItem({ isActive: false })], 409);
  });

  it("returns 409 when a cart item exceeds the product's available stock", async () => {
    await expectCartValidationFailure([createCartItem({ quantity: 3, stock: 2 })], 409);
  });

  it("returns 422 when a cart contains a negative product price", async () => {
    await expectCartValidationFailure([createCartItem({ price: "-1.00" })], 422);
  });

  it("creates a Razorpay payment order for the validated cart without changing stock or cart contents", async () => {
    const ids = {
      paymentId: "payment_test_123",
      applicationOrderId: "app_order_test_123",
      razorpayOrderId: "razorpay_order_test_456",
    };
    const transaction = configureSuccessfulPaymentCreation([
      createCartItem({ quantity: 2, price: "1500.00", stock: 5 }),
    ], ids);

    const response = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      razorpayOrderId: ids.razorpayOrderId,
      amountPaise: 300000,
      currency: "INR",
      keyId: "rzp_test_mock",
      paymentId: ids.paymentId,
    });
    expect(mocks.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5000,
      timeout: 15000,
    });

    expect(transaction.order.create).toHaveBeenCalledOnce();
    const orderCreateData = transaction.order.create.mock.calls[0][0].data;
    expect(orderCreateData.userId).toBe("user_test_123");
    expect(orderCreateData.totalAmount.toString()).toBe("3000");
    expect(orderCreateData.status).toBe("PENDING");
    expect(orderCreateData).not.toHaveProperty("items");
    expect(orderCreateData).not.toHaveProperty("fulfillments");

    expect(transaction.payment.create).toHaveBeenCalledOnce();
    const paymentCreateData = transaction.payment.create.mock.calls[0][0].data;
    expect(paymentCreateData.orderId).toBe(ids.applicationOrderId);
    expect(paymentCreateData.userId).toBe("user_test_123");
    expect(paymentCreateData.amountPaise).toBe(300000n);
    expect(paymentCreateData.snapshotItems.create).toEqual([
      expect.objectContaining({
        productId: "product_test_123",
        productName: "Test product",
        quantity: 2,
        storeId: null,
        storeName: null,
      }),
    ]);
    expect(paymentCreateData.snapshotItems.create[0].unitPrice.toString()).toBe("1500");

    expect(mocks.razorpay.orders.create).toHaveBeenCalledWith({
      amount: 300000,
      currency: "INR",
      receipt: ids.paymentId,
      notes: {
        paymentId: ids.paymentId,
        applicationOrderId: ids.applicationOrderId,
      },
    });
    expect(mocks.prisma.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ razorpayOrderId: ids.razorpayOrderId }),
      }),
    );

    expect(transaction.product.update).not.toHaveBeenCalled();
    expect(transaction.$queryRaw.mock.calls.every(([query]) =>
      query.join("").trimStart().startsWith("SELECT"),
    )).toBe(true);
    expect(transaction.orderItem.create).not.toHaveBeenCalled();
    expect(transaction.orderItem.createMany).not.toHaveBeenCalled();
    expect(transaction.orderFulfillment.create).not.toHaveBeenCalled();
    expect(transaction.orderFulfillment.createMany).not.toHaveBeenCalled();
    expect(transaction.cartItem.delete).not.toHaveBeenCalled();
    expect(transaction.cartItem.deleteMany).not.toHaveBeenCalled();
  });

  it("returns 503 when the checkout transaction expires before commit", async () => {
    mocks.prisma.$transaction.mockRejectedValue({
      code: "P2028",
      meta: { operation: "commit", timeout: 5000, timeTaken: 5326 },
    });

    const response = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "Checkout is temporarily busy. Please try again.",
    });
    expect(mocks.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5000,
      timeout: 15000,
    });
    expect(mocks.razorpay.orders.create).not.toHaveBeenCalled();
    expect(mocks.prisma.payment.updateMany).not.toHaveBeenCalled();
  });

  it("reuses the existing payment and Razorpay order for the same key and cart", async () => {
    const ids = {
      paymentId: "payment_test_123",
      applicationOrderId: "app_order_test_123",
      razorpayOrderId: "razorpay_order_test_456",
    };
    const cartItems = [createCartItem({ quantity: 2, price: "1500.00", stock: 5 })];
    const firstTransaction = configureSuccessfulPaymentCreation(cartItems, ids);
    const firstResponse = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));
    await expectExistingPaymentResponse(firstResponse, ids);

    const persistedAttemptKey = getPersistedAttemptKey(firstTransaction);
    expect(persistedAttemptKey.endsWith(`:${getIdempotencyDigest(validIdempotencyKey)}`)).toBe(true);
    const existingPayment = createExistingPaymentAttempt(persistedAttemptKey, ids);
    expect(existingPayment.attemptKey).toBe(persistedAttemptKey);
    const secondTransaction = configureCartTransaction(cartItems);
    secondTransaction.payment.findMany
      .mockResolvedValueOnce([existingPayment])
      .mockResolvedValueOnce([]);

    const secondResponse = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));

    await expectExistingPaymentResponse(secondResponse, ids);
    expect(secondTransaction.payment.findMany.mock.calls[0][0].where).toMatchObject({
      userId: "user_test_123",
      OR: [
        { attemptKey: { startsWith: getAttemptPrefix(persistedAttemptKey) } },
        { attemptKey: { endsWith: `:${getIdempotencyDigest(validIdempotencyKey)}` } },
      ],
    });
    await expect(secondTransaction.payment.findMany.mock.results[0].value)
      .resolves.toEqual([existingPayment]);
    expect(firstTransaction.order.create).toHaveBeenCalledOnce();
    expect(firstTransaction.payment.create).toHaveBeenCalledOnce();
    expect(secondTransaction.order.create).not.toHaveBeenCalled();
    expect(secondTransaction.payment.create).not.toHaveBeenCalled();
    expect(mocks.razorpay.orders.create).toHaveBeenCalledOnce();
  });

  it("returns 409 when an Idempotency-Key belongs to a different cart", async () => {
    const ids = {
      paymentId: "payment_test_123",
      applicationOrderId: "app_order_test_123",
      razorpayOrderId: "razorpay_order_test_456",
    };
    const firstCart = [createCartItem({ quantity: 2, price: "1500.00", stock: 5 })];
    const firstTransaction = configureSuccessfulPaymentCreation(firstCart, ids);
    const firstResponse = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));
    await expectExistingPaymentResponse(firstResponse, ids);
    const persistedAttemptKey = getPersistedAttemptKey(firstTransaction);
    const existingPayment = createExistingPaymentAttempt(persistedAttemptKey, ids);

    const differentCart = [createCartItem({
      productId: "another_product_test_456",
      quantity: 2,
      price: "1500.00",
      stock: 5,
    })];
    const secondTransaction = configureCartTransaction(differentCart);
    secondTransaction.payment.findMany.mockResolvedValueOnce([existingPayment]);

    const response = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "This Idempotency-Key was already used for a different cart.",
    });
    expect(secondTransaction.payment.findMany).toHaveBeenCalledOnce();
    expect(secondTransaction.payment.findMany.mock.calls[0][0].where).toMatchObject({
      userId: "user_test_123",
      OR: [
        { attemptKey: { startsWith: expect.any(String) } },
        { attemptKey: { endsWith: `:${getIdempotencyDigest(validIdempotencyKey)}` } },
      ],
    });
    await expect(secondTransaction.payment.findMany.mock.results[0].value)
      .resolves.toEqual([existingPayment]);
    expect(secondTransaction.order.create).not.toHaveBeenCalled();
    expect(secondTransaction.payment.create).not.toHaveBeenCalled();
    expect(mocks.razorpay.orders.create).toHaveBeenCalledOnce();
  });

  it("returns 409 when an Idempotency-Key has already completed checkout", async () => {
    const ids = {
      paymentId: "payment_test_123",
      applicationOrderId: "app_order_test_123",
      razorpayOrderId: "razorpay_order_test_456",
    };
    const cartItems = [createCartItem({ quantity: 1, price: "1500.00", stock: 5 })];
    const transaction = configureCartTransaction(cartItems);
    const cartKey = "product_test_123:1:1500.00:";
    const cartFingerprint = createHash("sha256")
      .update(`user_test_123\0${cartKey}`)
      .digest("hex");
    const attemptKey =
      `checkout:v1:${cartFingerprint}:${getIdempotencyDigest(validIdempotencyKey)}`;
    const committedPayment = {
      ...createExistingPaymentAttempt(
        attemptKey,
        ids,
      ),
      status: "CAPTURED",
      fulfillmentStatus: "COMMITTED",
      order: {
        userId: "user_test_123",
        status: "PROCESSING",
        successfulPaymentId: ids.paymentId,
      },
    };
    transaction.payment.findMany.mockResolvedValueOnce([committedPayment]);

    const response = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "This Idempotency-Key has already completed checkout.",
    });
    expect(transaction.order.create).not.toHaveBeenCalled();
    expect(transaction.payment.create).not.toHaveBeenCalled();
    expect(mocks.razorpay.orders.create).not.toHaveBeenCalled();
  });

  it("reuses a recent unresolved attempt for the same cart when the Idempotency-Key differs", async () => {
    const ids = {
      paymentId: "payment_test_123",
      applicationOrderId: "app_order_test_123",
      razorpayOrderId: "razorpay_order_test_456",
    };
    const cartItems = [createCartItem({ quantity: 2, price: "1500.00", stock: 5 })];
    const firstTransaction = configureSuccessfulPaymentCreation(cartItems, ids);
    const firstResponse = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));
    await expectExistingPaymentResponse(firstResponse, ids);

    const persistedAttemptKey = getPersistedAttemptKey(firstTransaction);
    const existingPayment = createExistingPaymentAttempt(persistedAttemptKey, ids);
    const retryKey = "another-checkout-request-456";
    const secondTransaction = configureCartTransaction(cartItems);
    secondTransaction.payment.findMany
      .mockResolvedValueOnce([existingPayment])
      .mockResolvedValueOnce([]);

    const secondResponse = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: retryKey,
    }));

    await expectExistingPaymentResponse(secondResponse, ids);
    expect(getIdempotencyDigest(retryKey))
      .not.toBe(persistedAttemptKey.split(":").at(-1));
    expect(secondTransaction.payment.findMany.mock.calls[0][0].where).toMatchObject({
      userId: "user_test_123",
      OR: [
        { attemptKey: { startsWith: getAttemptPrefix(persistedAttemptKey) } },
        { attemptKey: { endsWith: `:${getIdempotencyDigest(retryKey)}` } },
      ],
    });
    expect(secondTransaction.payment.findMany.mock.calls[1][0].where).toMatchObject({
      userId: "user_test_123",
      NOT: { attemptKey: { startsWith: getAttemptPrefix(persistedAttemptKey) } },
    });
    await expect(secondTransaction.payment.findMany.mock.results[0].value)
      .resolves.toEqual([existingPayment]);
    expect(firstTransaction.order.create).toHaveBeenCalledOnce();
    expect(firstTransaction.payment.create).toHaveBeenCalledOnce();
    expect(secondTransaction.order.create).not.toHaveBeenCalled();
    expect(secondTransaction.payment.create).not.toHaveBeenCalled();
    expect(mocks.razorpay.orders.create).toHaveBeenCalledOnce();
  });

  it("keeps an unresolved payment pending when provider order identity is mismatched", async () => {
    const ids = {
      paymentId: "payment_test_123",
      applicationOrderId: "app_order_test_123",
      razorpayOrderId: "razorpay_order_test_456",
    };
    const cartItems = [createCartItem({ quantity: 1, price: "1500.00", stock: 5 })];
    const transaction = configureCartTransaction(cartItems);
    const cartKey = "product_test_123:1:1500.00:";
    const cartFingerprint = createHash("sha256")
      .update(`user_test_123\0${cartKey}`)
      .digest("hex");
    const attemptKey =
      `checkout:v1:${cartFingerprint}:${getIdempotencyDigest(validIdempotencyKey)}`;
    const existingPayment = {
      ...createExistingPaymentAttempt(attemptKey, ids),
      razorpayOrderId: null,
    };
    transaction.payment.findMany
      .mockResolvedValueOnce([existingPayment])
      .mockResolvedValueOnce([]);
    mocks.razorpay.orders.all.mockResolvedValue({
      items: [{
        id: "razorpay_order_different",
        receipt: ids.paymentId,
        amount: 299999,
        currency: "INR",
        notes: {
          paymentId: ids.paymentId,
          applicationOrderId: ids.applicationOrderId,
        },
      }],
    });
    mocks.prisma.payment.updateMany.mockResolvedValue({ count: 1 });

    const response = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "Payment order is pending reconciliation. Please try again later.",
    });
    expect(mocks.razorpay.orders.all).toHaveBeenCalledWith({
      receipt: ids.paymentId,
      count: 100,
    });
    expect(mocks.razorpay.orders.create).not.toHaveBeenCalled();
  });

  it("marks a definite Razorpay rejection as failed and returns 502", async () => {
    const ids = {
      paymentId: "payment_test_123",
      applicationOrderId: "app_order_test_123",
      razorpayOrderId: "razorpay_order_test_456",
    };
    const transaction = configureSuccessfulPaymentCreation([
      createCartItem({ quantity: 2, price: "1500.00", stock: 5 }),
    ], ids);
    mocks.razorpay.orders.create.mockRejectedValue({
      statusCode: 400,
      error: {
        code: "BAD_REQUEST_ERROR",
        description: "The order request is invalid.",
      },
    });
    mocks.prisma.payment.updateMany.mockResolvedValue({ count: 1 });

    const response = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "Razorpay rejected the order request. Please review the request and retry.",
    });
    expect(mocks.prisma.payment.updateMany).toHaveBeenCalledWith({
      where: {
        id: ids.paymentId,
        status: "CREATING",
        razorpayOrderId: null,
      },
      data: {
        status: "FAILED",
        reconciliationStatus: "NOT_REQUIRED",
        failureCode: "RAZORPAY_ORDER_REJECTED",
        failureDescription: "Razorpay rejected the order creation request.",
      },
    });
    expect(transaction.order.create).toHaveBeenCalledOnce();
    expect(transaction.payment.create).toHaveBeenCalledOnce();
    expect(transaction.product.update).not.toHaveBeenCalled();
    expect(transaction.cartItem.delete).not.toHaveBeenCalled();
    expect(transaction.cartItem.deleteMany).not.toHaveBeenCalled();
    expect(transaction.orderItem.create).not.toHaveBeenCalled();
    expect(transaction.orderItem.createMany).not.toHaveBeenCalled();
    expect(transaction.orderFulfillment.create).not.toHaveBeenCalled();
    expect(transaction.orderFulfillment.createMany).not.toHaveBeenCalled();
  });

  it("keeps an ambiguous Razorpay failure recoverable and returns 503", async () => {
    const ids = {
      paymentId: "payment_test_123",
      applicationOrderId: "app_order_test_123",
      razorpayOrderId: "razorpay_order_test_456",
    };
    const transaction = configureSuccessfulPaymentCreation([
      createCartItem({ quantity: 2, price: "1500.00", stock: 5 }),
    ], ids);
    mocks.razorpay.orders.create.mockRejectedValue(
      new Error("Razorpay response was lost"),
    );
    mocks.razorpay.orders.all.mockResolvedValue({ items: [] });
    mocks.prisma.payment.updateMany.mockResolvedValue({ count: 1 });

    const response = await POST(createRequest({
      origin: sameOrigin,
      idempotencyKey: validIdempotencyKey,
    }));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "Payment order is pending reconciliation. Please try again later.",
    });
    expect(mocks.razorpay.orders.all).toHaveBeenCalledWith({
      receipt: ids.paymentId,
      count: 100,
    });
    expect(mocks.razorpay.orders.fetch).not.toHaveBeenCalled();
    expect(mocks.razorpay.orders.fetchPayments).not.toHaveBeenCalled();
    expect(mocks.prisma.payment.updateMany).toHaveBeenCalledWith({
      where: { id: ids.paymentId },
      data: {
        reconciliationStatus: "PENDING",
        failureCode: "RAZORPAY_ORDER_RECONCILIATION_PENDING",
        failureDescription: "No matching Razorpay order is visible yet; retry reconciliation later.",
      },
    });
    expect(mocks.prisma.payment.updateMany.mock.calls
      .some(([args]) => args.data?.status === "FAILED")).toBe(false);
    expect(transaction.order.create).toHaveBeenCalledOnce();
    expect(transaction.payment.create).toHaveBeenCalledOnce();
    expect(transaction.product.update).not.toHaveBeenCalled();
    expect(transaction.cartItem.delete).not.toHaveBeenCalled();
    expect(transaction.cartItem.deleteMany).not.toHaveBeenCalled();
    expect(transaction.orderItem.create).not.toHaveBeenCalled();
    expect(transaction.orderItem.createMany).not.toHaveBeenCalled();
    expect(transaction.orderFulfillment.create).not.toHaveBeenCalled();
    expect(transaction.orderFulfillment.createMany).not.toHaveBeenCalled();
  });
});
