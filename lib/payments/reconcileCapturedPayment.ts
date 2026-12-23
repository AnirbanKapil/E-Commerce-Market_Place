import 'server-only';
import { Prisma } from '@/app/generated/prisma/client';
import prisma from '@/lib/prisma';

export type CapturedPaymentInput = {
  userId: string;
  paymentId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  capturedAt: Date;
  amountPaise: bigint;
  currency: 'INR';
  verification:
    | {
        source: 'CHECKOUT';
        razorpaySignature: string;
        signatureVerifiedAt: Date;
      }
    | {
        source: 'WEBHOOK';
        webhookEventId: string;
      };
};

export type CapturedPaymentResult =
  | {
      kind: 'success';
      orderId: string;
      paymentId: string;
      fulfillmentStatus: 'COMMITTED';
    }
  | {
      kind: 'stock_unavailable';
      orderId: string;
      paymentId: string;
      fulfillmentStatus: 'STOCK_UNAVAILABLE';
    }
  | {
      kind: 'pending';
      orderId: string;
      paymentId: string;
      fulfillmentStatus: 'PENDING';
    }
  | {
      kind: 'recovery_pending';
      orderId: string;
      paymentId: string;
      fulfillmentStatus: 'PENDING';
    }
  | { kind: 'conflict' };

export class ReconciliationConflictError extends Error {
  constructor() {
    super('The payment cannot be reconciled with this order.');
  }
}

async function lockUser(transaction: Prisma.TransactionClient, userId: string) {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE
  `;
  if (rows.length !== 1) throw new ReconciliationConflictError();
}

async function lockPaymentAndOrder(
  transaction: Prisma.TransactionClient,
  paymentId: string,
  orderId: string,
) {
  await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Payment" WHERE "id" = ${paymentId} FOR UPDATE
  `;
  await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE
  `;
}

async function persistStockUnavailable(
  input: CapturedPaymentInput,
  orderId: string,
) {
  await prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
    await lockUser(transaction, input.userId);
    await lockPaymentAndOrder(transaction, input.paymentId, orderId);

    const paymentUpdate = await transaction.payment.updateMany({
      where: {
        id: input.paymentId,
        userId: input.userId,
        status: 'CAPTURED',
        fulfillmentStatus: 'PENDING',
        razorpayPaymentId: input.razorpayPaymentId,
      },
      data: {
        fulfillmentStatus: 'STOCK_UNAVAILABLE',
        reconciliationStatus: 'PENDING',
        failureCode: 'STOCK_UNAVAILABLE',
        failureDescription: 'Captured payment requires refund review.',
      },
    });
    if (paymentUpdate.count !== 1) {
      const current = await transaction.payment.findUnique({
        where: { id: input.paymentId },
        select: {
          razorpayPaymentId: true,
          fulfillmentStatus: true,
          order: {
            select: { successfulPaymentId: true },
          },
        },
      });
      if (
        current?.razorpayPaymentId !== input.razorpayPaymentId ||
        current.order.successfulPaymentId !== input.paymentId
      ) {
        throw new ReconciliationConflictError();
      }
      if (current.fulfillmentStatus === 'COMMITTED') return;
      if (current.fulfillmentStatus !== 'STOCK_UNAVAILABLE') {
        throw new ReconciliationConflictError();
      }
      return;
    }

    const orderUpdate = await transaction.order.updateMany({
      where: {
        id: orderId,
        userId: input.userId,
        successfulPaymentId: input.paymentId,
      },
      data: { status: 'REFUND_PENDING' },
    });
    if (orderUpdate.count !== 1) throw new ReconciliationConflictError();
  });
}

async function persistRecoveryPending(
  input: CapturedPaymentInput,
  orderId: string,
) {
  await prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
    await lockUser(transaction, input.userId);
    await lockPaymentAndOrder(transaction, input.paymentId, orderId);

    const paymentUpdate = await transaction.payment.updateMany({
      where: {
        id: input.paymentId,
        userId: input.userId,
        status: 'CAPTURED',
        fulfillmentStatus: 'PENDING',
        razorpayPaymentId: input.razorpayPaymentId,
      },
      data: {
        reconciliationStatus: 'PENDING',
        failureCode: 'ORDER_NOT_ELIGIBLE_FOR_FULFILLMENT',
        failureDescription: 'Captured payment requires refund or recovery review.',
      },
    });
    if (paymentUpdate.count !== 1) {
      const current = await transaction.payment.findUnique({
        where: { id: input.paymentId },
        select: {
          razorpayPaymentId: true,
          fulfillmentStatus: true,
          order: {
            select: { successfulPaymentId: true },
          },
        },
      });
      if (
        current?.razorpayPaymentId !== input.razorpayPaymentId ||
        current.order.successfulPaymentId !== input.paymentId
      ) {
        throw new ReconciliationConflictError();
      }
      if (
        current.fulfillmentStatus !== 'COMMITTED' &&
        current.fulfillmentStatus !== 'STOCK_UNAVAILABLE'
      ) {
        throw new ReconciliationConflictError();
      }
    }
  });
}

export async function reconcileCapturedPayment(
  input: CapturedPaymentInput,
): Promise<CapturedPaymentResult> {
  let orderId = '';

  if (input.verification.source === 'WEBHOOK') {
    const webhookEvent = await prisma.razorpayWebhookEvent.findUnique({
      where: { id: input.verification.webhookEventId },
      select: {
        id: true,
        eventName: true,
        signatureValid: true,
        paymentId: true,
      },
    });
    if (
      !webhookEvent ||
      webhookEvent.eventName !== 'payment.captured' ||
      !webhookEvent.signatureValid ||
      webhookEvent.paymentId !== input.paymentId
    ) {
      throw new ReconciliationConflictError();
    }
  }

  const captureResult = await prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
    await lockUser(transaction, input.userId);

    const payment = await transaction.payment.findUnique({
      where: { id: input.paymentId },
      include: {
        order: {
          select: {
            id: true,
            userId: true,
            successfulPaymentId: true,
            status: true,
          },
        },
      },
    });
    if (
      !payment ||
      payment.userId !== input.userId ||
      payment.order.userId !== input.userId ||
      payment.orderId !== payment.order.id ||
      payment.razorpayOrderId !== input.razorpayOrderId ||
      payment.amountPaise !== input.amountPaise ||
      payment.currency !== input.currency
    ) {
      throw new ReconciliationConflictError();
    }
    if (
      payment.razorpayPaymentId !== null &&
      payment.razorpayPaymentId !== input.razorpayPaymentId
    ) {
      throw new ReconciliationConflictError();
    }

    orderId = payment.order.id;
    await lockPaymentAndOrder(transaction, payment.id, orderId);

    const current = await transaction.payment.findUnique({
      where: { id: payment.id },
      include: {
        order: {
          select: {
            id: true,
            userId: true,
            successfulPaymentId: true,
            status: true,
          },
        },
      },
    });
    if (
      !current ||
      current.userId !== input.userId ||
      current.order.userId !== input.userId ||
      current.razorpayOrderId !== input.razorpayOrderId ||
      current.amountPaise !== input.amountPaise ||
      current.currency !== input.currency ||
      (
        current.razorpayPaymentId !== null &&
        current.razorpayPaymentId !== input.razorpayPaymentId
      )
    ) {
      throw new ReconciliationConflictError();
    }

    if (
      current.order.successfulPaymentId !== null &&
      current.order.successfulPaymentId !== current.id
    ) {
      throw new ReconciliationConflictError();
    }

    const orderIsEligible =
      current.order.status === 'PENDING' ||
      (
        current.order.successfulPaymentId === current.id &&
        current.order.status === 'PROCESSING' &&
        current.fulfillmentStatus === 'COMMITTED'
      );
    if (!orderIsEligible) {
      const capturedUpdate = await transaction.payment.updateMany({
        where: {
          id: current.id,
          orderId,
          userId: input.userId,
          status: { not: 'CAPTURED' },
          OR: [
            { razorpayPaymentId: null },
            { razorpayPaymentId: input.razorpayPaymentId },
          ],
        },
        data: {
          razorpayOrderId: input.razorpayOrderId,
          razorpayPaymentId: input.razorpayPaymentId,
          ...(input.verification.source === 'CHECKOUT'
            ? {
                razorpaySignature: input.verification.razorpaySignature,
                signatureVerifiedAt: input.verification.signatureVerifiedAt,
              }
            : {}),
          capturedAt: input.capturedAt,
          status: 'CAPTURED',
          reconciliationStatus: 'PENDING',
          failureCode: 'ORDER_NOT_ELIGIBLE_FOR_FULFILLMENT',
          failureDescription: 'Captured payment requires refund or recovery review.',
        },
      });
      if (capturedUpdate.count !== 1) {
        const capturedPayment = await transaction.payment.findUnique({
          where: { id: current.id },
          select: {
            razorpayPaymentId: true,
            status: true,
            fulfillmentStatus: true,
          },
        });
        if (
          capturedPayment?.razorpayPaymentId !== input.razorpayPaymentId ||
          capturedPayment.status !== 'CAPTURED'
        ) {
          throw new ReconciliationConflictError();
        }
      }

      return {
        kind: 'recovery_pending',
        fulfillmentStatus: current.fulfillmentStatus,
      };
    }

    const claim = await transaction.order.updateMany({
      where: {
        id: orderId,
        userId: input.userId,
        OR: [
          { successfulPaymentId: null },
          { successfulPaymentId: payment.id },
        ],
      },
      data: { successfulPaymentId: payment.id },
    });
    if (claim.count !== 1) {
      const claimedOrder = await transaction.order.findUnique({
        where: { id: orderId },
        select: { successfulPaymentId: true },
      });
      if (claimedOrder?.successfulPaymentId !== payment.id) {
        throw new ReconciliationConflictError();
      }
    }

    const capturedUpdate = await transaction.payment.updateMany({
      where: {
        id: current.id,
        orderId,
        userId: input.userId,
        OR: [
          { razorpayPaymentId: null },
          { razorpayPaymentId: input.razorpayPaymentId },
        ],
      },
      data: {
        razorpayOrderId: input.razorpayOrderId,
        razorpayPaymentId: input.razorpayPaymentId,
        ...(input.verification.source === 'CHECKOUT'
          ? {
              razorpaySignature: input.verification.razorpaySignature,
              signatureVerifiedAt: input.verification.signatureVerifiedAt,
            }
          : {}),
        capturedAt: input.capturedAt,
        status: 'CAPTURED',
        reconciliationStatus:
          current.fulfillmentStatus === 'COMMITTED'
            ? 'COMPLETED'
            : 'PENDING',
        failureCode:
          current.fulfillmentStatus === 'STOCK_UNAVAILABLE'
            ? 'STOCK_UNAVAILABLE'
            : null,
        failureDescription:
          current.fulfillmentStatus === 'STOCK_UNAVAILABLE'
            ? 'Captured payment requires refund review.'
            : null,
      },
    });
    if (capturedUpdate.count !== 1) {
      throw new ReconciliationConflictError();
    }

    return {
      kind: 'captured',
      fulfillmentStatus: current.fulfillmentStatus,
    };
  });

  if (captureResult.kind === 'recovery_pending') {
    await persistRecoveryPending(input, orderId);
    if (captureResult.fulfillmentStatus === 'COMMITTED') {
      return {
        kind: 'success',
        orderId,
        paymentId: input.paymentId,
        fulfillmentStatus: 'COMMITTED',
      };
    }
    if (captureResult.fulfillmentStatus === 'STOCK_UNAVAILABLE') {
      return {
        kind: 'stock_unavailable',
        orderId,
        paymentId: input.paymentId,
        fulfillmentStatus: 'STOCK_UNAVAILABLE',
      };
    }
    return {
      kind: 'recovery_pending',
      orderId,
      paymentId: input.paymentId,
      fulfillmentStatus: 'PENDING',
    };
  }

  const currentPayment = await prisma.payment.findUnique({
    where: { id: input.paymentId },
    select: {
      fulfillmentStatus: true,
      razorpayPaymentId: true,
      order: {
        select: { id: true, status: true, successfulPaymentId: true },
      },
    },
  });
  if (
    !currentPayment ||
    currentPayment.razorpayPaymentId !== input.razorpayPaymentId ||
    currentPayment.order.successfulPaymentId !== input.paymentId
  ) {
    throw new ReconciliationConflictError();
  }
  if (currentPayment.fulfillmentStatus === 'COMMITTED') {
    return {
      kind: 'success',
      orderId,
      paymentId: input.paymentId,
      fulfillmentStatus: 'COMMITTED',
    };
  }
  if (currentPayment.fulfillmentStatus === 'STOCK_UNAVAILABLE') {
    return {
      kind: 'stock_unavailable',
      orderId,
      paymentId: input.paymentId,
      fulfillmentStatus: 'STOCK_UNAVAILABLE',
    };
  }

  if (captureResult.fulfillmentStatus === 'COMMITTED') {
    return {
      kind: 'success',
      orderId,
      paymentId: input.paymentId,
      fulfillmentStatus: 'COMMITTED',
    };
  }

  try {
    await prisma.$transaction(async (transaction: Prisma.TransactionClient) => {
      await lockUser(transaction, input.userId);
      await lockPaymentAndOrder(transaction, input.paymentId, orderId);

      const payment = await transaction.payment.findUnique({
        where: { id: input.paymentId },
        select: {
          id: true,
          userId: true,
          razorpayPaymentId: true,
          status: true,
          fulfillmentStatus: true,
          amountPaise: true,
          currency: true,
          orderId: true,
          order: {
            select: {
              userId: true,
              successfulPaymentId: true,
              status: true,
            },
          },
          snapshotItems: {
            orderBy: { productId: 'asc' },
            select: {
              productId: true,
              productName: true,
              quantity: true,
              unitPrice: true,
              storeId: true,
              storeName: true,
            },
          },
        },
      });
      if (
        !payment ||
        payment.userId !== input.userId ||
        payment.razorpayPaymentId !== input.razorpayPaymentId ||
        payment.status !== 'CAPTURED' ||
        payment.order.userId !== input.userId ||
        payment.order.successfulPaymentId !== payment.id ||
        payment.amountPaise !== input.amountPaise ||
        payment.currency !== input.currency
      ) {
        throw new ReconciliationConflictError();
      }
      if (payment.fulfillmentStatus === 'COMMITTED') return;
      if (payment.fulfillmentStatus === 'STOCK_UNAVAILABLE') {
        throw new ReconciliationConflictError();
      }
      if (payment.order.status !== 'PENDING') {
        throw new OrderNotEligibleError();
      }

      const productIds = [...new Set(
        payment.snapshotItems.map((item) => item.productId),
      )].sort();
      if (productIds.length === 0) throw new StockUnavailableError();

      await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "Product"
        WHERE "id" IN (${Prisma.join(productIds)})
        ORDER BY "id"
        FOR UPDATE
      `;

      const products = await transaction.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, stock: true, isActive: true, storeId: true },
        orderBy: { id: 'asc' },
      });
      const productById = new Map(products.map((product) => [product.id, product]));

      for (const snapshot of payment.snapshotItems) {
        if (
          !Number.isSafeInteger(snapshot.quantity) ||
          snapshot.quantity <= 0
        ) {
          throw new StockUnavailableError();
        }
        const product = productById.get(snapshot.productId);
        if (
          !product ||
          !product.isActive ||
          product.stock < snapshot.quantity ||
          product.storeId !== snapshot.storeId
        ) {
          throw new StockUnavailableError();
        }
      }

      const storeIds = [...new Set(
        payment.snapshotItems
          .map((item) => item.storeId)
          .filter((storeId): storeId is string => storeId !== null),
      )].sort();
      if (storeIds.length > 0) {
        await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "Store"
          WHERE "id" IN (${Prisma.join(storeIds)})
          ORDER BY "id"
          FOR SHARE
        `;
      }

      for (const snapshot of payment.snapshotItems) {
        const deduction = await transaction.product.updateMany({
          where: {
            id: snapshot.productId,
            stock: { gte: snapshot.quantity },
            isActive: true,
          },
          data: { stock: { decrement: snapshot.quantity } },
        });
        if (deduction.count !== 1) throw new StockUnavailableError();
      }

      const fulfillments = new Map<string, string>();
      for (const storeId of storeIds) {
        const fulfillment = await transaction.orderFulfillment.upsert({
          where: { orderId_storeId: { orderId: orderId, storeId } },
          create: { orderId, storeId, status: 'PENDING' },
          update: {},
          select: { id: true },
        });
        fulfillments.set(storeId, fulfillment.id);
      }

      await transaction.orderItem.createMany({
        data: payment.snapshotItems.map((snapshot) => ({
          orderId,
          productId: snapshot.productId,
          quantity: snapshot.quantity,
          price: snapshot.unitPrice,
          fulfillmentId: snapshot.storeId
            ? fulfillments.get(snapshot.storeId)
            : null,
        })),
      });

      const orderUpdate = await transaction.order.updateMany({
        where: {
          id: orderId,
          userId: input.userId,
          successfulPaymentId: payment.id,
        },
        data: { status: 'PROCESSING' },
      });
      if (orderUpdate.count !== 1) throw new ReconciliationConflictError();

      const paymentUpdate = await transaction.payment.updateMany({
        where: {
          id: payment.id,
          status: 'CAPTURED',
          fulfillmentStatus: 'PENDING',
          razorpayPaymentId: input.razorpayPaymentId,
        },
        data: {
          fulfillmentStatus: 'COMMITTED',
          reconciliationStatus: 'COMPLETED',
        },
      });
      if (paymentUpdate.count !== 1) throw new ReconciliationConflictError();
    });
  } catch (error) {
    if (error instanceof StockUnavailableError) {
      await persistStockUnavailable(input, orderId);
      return {
        kind: 'stock_unavailable',
        orderId,
        paymentId: input.paymentId,
        fulfillmentStatus: 'STOCK_UNAVAILABLE',
      };
    }
    if (error instanceof OrderNotEligibleError) {
      await persistRecoveryPending(input, orderId);
      return {
        kind: 'recovery_pending',
        orderId,
        paymentId: input.paymentId,
        fulfillmentStatus: 'PENDING',
      };
    }
    if (error instanceof ReconciliationConflictError) throw error;
    console.error('Captured payment fulfillment failed transiently.', {
      paymentId: input.paymentId,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return {
      kind: 'pending',
      orderId,
      paymentId: input.paymentId,
      fulfillmentStatus: 'PENDING',
    };
  }

  return {
    kind: 'success',
    orderId,
    paymentId: input.paymentId,
    fulfillmentStatus: 'COMMITTED',
  };
}

class StockUnavailableError extends Error {
  constructor() {
    super('A product in the captured payment snapshot is unavailable.');
  }
}

class OrderNotEligibleError extends Error {
  constructor() {
    super('The order is not eligible for captured payment fulfillment.');
  }
}
