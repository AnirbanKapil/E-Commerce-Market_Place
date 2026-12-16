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
  quantity?: number;
  isActive?: boolean;
  stock?: number;
  price?: string;
} = {}) {
  return {
    productId: "product_test_123",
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
  const transaction = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: "user_test_123" }]),
    cartItem: {
      findMany: vi.fn()
        .mockResolvedValueOnce(cartItems.map(({ productId }) => ({ productId })))
        .mockResolvedValueOnce(cartItems),
    },
    product: {
      findMany: vi.fn().mockResolvedValue(cartItems.map(({ product }) => ({
        storeId: product.storeId,
      }))),
    },
    payment: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
    order: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  };

  mocks.prisma.$transaction.mockImplementation(async (callback) => callback(transaction));
  return transaction;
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
});
