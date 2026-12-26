import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    razorpayWebhookEvent: {
      findUnique: vi.fn(),
    },
    payment: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock("server-only", () => ({}));

vi.mock("@/app/generated/prisma/client", () => ({
  Prisma: {
    join: vi.fn((values: string[]) => values.join(",")),
  },
}));

vi.mock("@/lib/prisma", () => ({
  default: mocks.prisma,
}));

import {
  reconcileCapturedPayment,
  ReconciliationConflictError,
  type CapturedPaymentInput,
} from "@/lib/payments/reconcileCapturedPayment";

const input: CapturedPaymentInput = {
  userId: "user_test_123",
  paymentId: "payment_test_123",
  razorpayOrderId: "order_test_123",
  razorpayPaymentId: "pay_test_456",
  capturedAt: new Date("2026-12-17T00:00:01Z"),
  amountPaise: 300000n,
  currency: "INR",
  verification: {
    source: "CHECKOUT",
    razorpaySignature: "a".repeat(64),
    signatureVerifiedAt: new Date("2026-12-17T00:00:00Z"),
  },
};

function createPayment(overrides: {
  paymentId?: string;
  userId?: string;
  orderId?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string | null;
  amountPaise?: bigint;
  currency?: string;
  status?: string;
  fulfillmentStatus?: string;
  orderStatus?: string;
  successfulPaymentId?: string | null;
  snapshotItems?: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: bigint;
    storeId: string | null;
    storeName: string | null;
  }>;
} = {}) {
  const paymentId = overrides.paymentId ?? input.paymentId;
  return {
    id: paymentId,
    orderId: overrides.orderId ?? "app_order_test_123",
    userId: overrides.userId ?? input.userId,
    razorpayOrderId: overrides.razorpayOrderId ?? input.razorpayOrderId,
    razorpayPaymentId:
      overrides.razorpayPaymentId === undefined
        ? null
        : overrides.razorpayPaymentId,
    amountPaise: overrides.amountPaise ?? input.amountPaise,
    currency: overrides.currency ?? input.currency,
    status: overrides.status ?? "CREATED",
    fulfillmentStatus: overrides.fulfillmentStatus ?? "PENDING",
    snapshotItems: overrides.snapshotItems ?? [],
    order: {
      id: "app_order_test_123",
      userId: overrides.userId ?? input.userId,
      status: overrides.orderStatus ?? "PENDING",
      successfulPaymentId:
        overrides.successfulPaymentId === undefined
          ? null
          : overrides.successfulPaymentId,
    },
  };
}

function createTransaction() {
  return {
    $queryRaw: vi.fn().mockResolvedValue([{ id: "locked" }]),
    payment: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    order: {
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
    product: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    orderFulfillment: {
      upsert: vi.fn(),
    },
    orderItem: {
      createMany: vi.fn(),
    },
  };
}

function queueTransactions(transactions: ReturnType<typeof createTransaction>[]) {
  const queue = [...transactions];
  mocks.prisma.$transaction.mockImplementation(async (callback) => {
    const transaction = queue.shift();
    if (!transaction) throw new Error("Unexpected transaction");
    return callback(transaction);
  });
}

function configureCaptureTransaction(
  payment: ReturnType<typeof createPayment>,
) {
  const transaction = createTransaction();
  transaction.payment.findUnique
    .mockResolvedValueOnce(payment)
    .mockResolvedValueOnce(payment);
  transaction.order.updateMany.mockResolvedValue({ count: 1 });
  transaction.payment.updateMany.mockResolvedValue({ count: 1 });
  return transaction;
}

describe("reconcileCapturedPayment", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("rejects webhook evidence that is unsigned or owned by another payment", async () => {
    const webhookInput: CapturedPaymentInput = {
      ...input,
      verification: {
        source: "WEBHOOK",
        webhookEventId: "webhook_test_123",
      },
    };

    mocks.prisma.razorpayWebhookEvent.findUnique.mockResolvedValue({
      id: "webhook_test_123",
      eventName: "payment.captured",
      signatureValid: false,
      paymentId: input.paymentId,
    });
    await expect(reconcileCapturedPayment(webhookInput)).rejects.toBeInstanceOf(
      ReconciliationConflictError,
    );

    mocks.prisma.razorpayWebhookEvent.findUnique.mockResolvedValue({
      id: "webhook_test_123",
      eventName: "payment.captured",
      signatureValid: true,
      paymentId: "different_payment_test",
    });
    await expect(reconcileCapturedPayment(webhookInput)).rejects.toBeInstanceOf(
      ReconciliationConflictError,
    );
  });

  it("persists capture and claims the order for valid captured payment data", async () => {
    const capture = configureCaptureTransaction(createPayment());
    const snapshots = [
      {
        productId: "product_store",
        productName: "Store product",
        quantity: 2,
        unitPrice: 150000n,
        storeId: "store_123",
        storeName: "Test Store",
      },
      {
        productId: "product_storeless",
        productName: "Storeless product",
        quantity: 1,
        unitPrice: 50000n,
        storeId: null,
        storeName: null,
      },
    ];
    const fulfillment = createTransaction();
    fulfillment.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
        snapshotItems: snapshots,
      }),
    );
    fulfillment.product.findMany.mockResolvedValue([
      { id: "product_store", stock: 5, isActive: true, storeId: "store_123" },
      { id: "product_storeless", stock: 3, isActive: true, storeId: null },
    ]);
    fulfillment.product.updateMany.mockResolvedValue({ count: 1 });
    fulfillment.orderFulfillment.upsert.mockResolvedValue({ id: "fulfillment_123" });
    fulfillment.orderItem.createMany.mockResolvedValue({ count: 2 });
    fulfillment.order.updateMany.mockResolvedValue({ count: 1 });
    fulfillment.payment.updateMany.mockResolvedValue({ count: 1 });

    queueTransactions([capture, fulfillment]);
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
      }),
    );

    const result = await reconcileCapturedPayment(input);

    expect(result).toEqual({
      kind: "success",
      orderId: "app_order_test_123",
      paymentId: input.paymentId,
      fulfillmentStatus: "COMMITTED",
    });
    expect(capture.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "app_order_test_123",
          userId: input.userId,
          OR: [
            { successfulPaymentId: null },
            { successfulPaymentId: input.paymentId },
          ],
        }),
        data: { successfulPaymentId: input.paymentId },
      }),
    );
    expect(capture.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "CAPTURED",
          razorpayPaymentId: input.razorpayPaymentId,
          razorpayOrderId: input.razorpayOrderId,
        }),
      }),
    );
    expect(fulfillment.product.updateMany).toHaveBeenCalledTimes(2);
    expect(fulfillment.orderFulfillment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          orderId_storeId: {
            orderId: "app_order_test_123",
            storeId: "store_123",
          },
        },
      }),
    );
    expect(fulfillment.orderItem.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          productId: "product_store",
          quantity: 2,
          fulfillmentId: "fulfillment_123",
        }),
        expect.objectContaining({
          productId: "product_storeless",
          quantity: 1,
          fulfillmentId: null,
        }),
      ],
    });
    expect(fulfillment.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "PROCESSING" } }),
    );
    expect(fulfillment.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          fulfillmentStatus: "COMMITTED",
          reconciliationStatus: "COMPLETED",
        }),
      }),
    );
  });

  it("captures a previously failed payment and stores the successful payment id", async () => {
    const successfulPaymentId = "pay_success_456";
    const successfulInput: CapturedPaymentInput = {
      ...input,
      razorpayPaymentId: successfulPaymentId,
    };
    const capture = configureCaptureTransaction(
      createPayment({ status: "FAILED", razorpayPaymentId: null }),
    );
    const fulfillment = createTransaction();
    fulfillment.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: successfulPaymentId,
        successfulPaymentId: input.paymentId,
        snapshotItems: [
          {
            productId: "product_store",
            productName: "Store product",
            quantity: 1,
            unitPrice: 300000n,
            storeId: "store_123",
            storeName: "Test Store",
          },
        ],
      }),
    );
    fulfillment.product.findMany.mockResolvedValue([
      { id: "product_store", stock: 5, isActive: true, storeId: "store_123" },
    ]);
    fulfillment.product.updateMany.mockResolvedValue({ count: 1 });
    fulfillment.orderFulfillment.upsert.mockResolvedValue({ id: "fulfillment_123" });
    fulfillment.orderItem.createMany.mockResolvedValue({ count: 1 });
    fulfillment.order.updateMany.mockResolvedValue({ count: 1 });
    fulfillment.payment.updateMany.mockResolvedValue({ count: 1 });

    queueTransactions([capture, fulfillment]);
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: successfulPaymentId,
        successfulPaymentId: input.paymentId,
      }),
    );

    await expect(reconcileCapturedPayment(successfulInput)).resolves.toEqual({
      kind: "success",
      orderId: "app_order_test_123",
      paymentId: input.paymentId,
      fulfillmentStatus: "COMMITTED",
    });
    expect(capture.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { razorpayPaymentId: null },
            { razorpayPaymentId: successfulPaymentId },
          ],
        }),
        data: expect.objectContaining({
          status: "CAPTURED",
          razorpayPaymentId: successfulPaymentId,
        }),
      }),
    );
  });

  it("rejects a conflicting captured payment id on a previously failed payment", async () => {
    const capture = configureCaptureTransaction(
      createPayment({ status: "FAILED", razorpayPaymentId: "pay_failed_123" }),
    );
    queueTransactions([capture]);

    await expect(reconcileCapturedPayment(input)).rejects.toBeInstanceOf(
      ReconciliationConflictError,
    );
  });

  it("handles an already committed payment idempotently", async () => {
    const payment = createPayment({
      status: "CAPTURED",
      fulfillmentStatus: "COMMITTED",
      orderStatus: "PROCESSING",
      successfulPaymentId: input.paymentId,
      razorpayPaymentId: input.razorpayPaymentId,
    });
    const capture = configureCaptureTransaction(payment);
    queueTransactions([capture]);
    mocks.prisma.payment.findUnique.mockResolvedValue(payment);

    await expect(reconcileCapturedPayment(input)).resolves.toEqual({
      kind: "success",
      orderId: "app_order_test_123",
      paymentId: input.paymentId,
      fulfillmentStatus: "COMMITTED",
    });
  });

  it("rejects an order already claimed by another payment", async () => {
    const payment = createPayment({
      successfulPaymentId: "payment_other_456",
    });
    const capture = configureCaptureTransaction(payment);
    queueTransactions([capture]);

    await expect(reconcileCapturedPayment(input)).rejects.toBeInstanceOf(
      ReconciliationConflictError,
    );
  });

  it("rejects conflicting or invalid payment identity, ownership, amount, currency, or order", async () => {
    const invalidPayments = [
      createPayment({ userId: "other_user_123" }),
      createPayment({ razorpayPaymentId: "pay_other_456" }),
      createPayment({ amountPaise: 299999n }),
      createPayment({ currency: "USD" }),
      createPayment({ razorpayOrderId: "order_other_123" }),
      createPayment({ orderId: "different_app_order" }),
    ];

    for (const payment of invalidPayments) {
      vi.resetAllMocks();
      const capture = configureCaptureTransaction(payment);
      queueTransactions([capture]);
      await expect(reconcileCapturedPayment(input)).rejects.toBeInstanceOf(
        ReconciliationConflictError,
      );
    }
  });

  it("does not fulfill an ineligible order and records recovery pending", async () => {
    const payment = createPayment({ orderStatus: "REFUND_PENDING" });
    const capture = configureCaptureTransaction(payment);
    const recovery = createTransaction();
    recovery.payment.updateMany.mockResolvedValue({ count: 1 });
    queueTransactions([capture, recovery]);

    await expect(reconcileCapturedPayment(input)).resolves.toEqual({
      kind: "recovery_pending",
      orderId: "app_order_test_123",
      paymentId: input.paymentId,
      fulfillmentStatus: "PENDING",
    });
    expect(recovery.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          reconciliationStatus: "PENDING",
          failureCode: "ORDER_NOT_ELIGIBLE_FOR_FULFILLMENT",
        }),
      }),
    );
  });

  it("records stock unavailable and refund pending without partial stock deduction", async () => {
    const capture = configureCaptureTransaction(createPayment());
    const fulfillment = createTransaction();
    fulfillment.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
        snapshotItems: [
          {
            productId: "product_short",
            productName: "Short product",
            quantity: 2,
            unitPrice: 150000n,
            storeId: "store_123",
            storeName: "Test Store",
          },
        ],
      }),
    );
    fulfillment.product.findMany.mockResolvedValue([
      { id: "product_short", stock: 1, isActive: true, storeId: "store_123" },
    ]);
    const stockPersistence = createTransaction();
    stockPersistence.payment.updateMany.mockResolvedValue({ count: 1 });
    stockPersistence.order.updateMany.mockResolvedValue({ count: 1 });

    queueTransactions([capture, fulfillment, stockPersistence]);
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
      }),
    );

    await expect(reconcileCapturedPayment(input)).resolves.toEqual({
      kind: "stock_unavailable",
      orderId: "app_order_test_123",
      paymentId: input.paymentId,
      fulfillmentStatus: "STOCK_UNAVAILABLE",
    });
    expect(fulfillment.product.updateMany).not.toHaveBeenCalled();
    expect(fulfillment.orderFulfillment.upsert).not.toHaveBeenCalled();
    expect(fulfillment.orderItem.createMany).not.toHaveBeenCalled();
    expect(stockPersistence.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          fulfillmentStatus: "STOCK_UNAVAILABLE",
          reconciliationStatus: "PENDING",
        }),
      }),
    );
    expect(stockPersistence.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "REFUND_PENDING" } }),
    );
  });

  it("returns pending for a temporary fulfillment database failure", async () => {
    const capture = configureCaptureTransaction(createPayment());
    const queue = [capture];
    mocks.prisma.$transaction
      .mockImplementationOnce(async (callback) => callback(queue[0]))
      .mockRejectedValueOnce(new Error("Temporary database failure"));
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
      }),
    );

    await expect(reconcileCapturedPayment(input)).resolves.toEqual({
      kind: "pending",
      orderId: "app_order_test_123",
      paymentId: input.paymentId,
      fulfillmentStatus: "PENDING",
    });
  });

  it("rejects conflicting fulfillment state safely", async () => {
    const capture = configureCaptureTransaction(createPayment());
    const fulfillment = createTransaction();
    fulfillment.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CREATING",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
      }),
    );
    queueTransactions([capture, fulfillment]);
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
      }),
    );

    await expect(reconcileCapturedPayment(input)).rejects.toBeInstanceOf(
      ReconciliationConflictError,
    );
  });

  it("rejects capture when the store snapshot conflicts with a product", async () => {
    const capture = configureCaptureTransaction(createPayment());
    const fulfillment = createTransaction();
    fulfillment.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
        snapshotItems: [
          {
            productId: "product_store",
            productName: "Store product",
            quantity: 1,
            unitPrice: 300000n,
            storeId: "store_wrong",
            storeName: "Wrong Store",
          },
        ],
      }),
    );
    fulfillment.product.findMany.mockResolvedValue([
      { id: "product_store", stock: 5, isActive: true, storeId: "store_actual" },
    ]);
    const stockPersistence = createTransaction();
    stockPersistence.payment.updateMany.mockResolvedValue({ count: 1 });
    stockPersistence.order.updateMany.mockResolvedValue({ count: 1 });

    queueTransactions([capture, fulfillment, stockPersistence]);
    mocks.prisma.payment.findUnique.mockResolvedValue(
      createPayment({
        status: "CAPTURED",
        razorpayPaymentId: input.razorpayPaymentId,
        successfulPaymentId: input.paymentId,
      }),
    );

    await expect(reconcileCapturedPayment(input)).resolves.toEqual({
      kind: "stock_unavailable",
      orderId: "app_order_test_123",
      paymentId: input.paymentId,
      fulfillmentStatus: "STOCK_UNAVAILABLE",
    });
  });
});
