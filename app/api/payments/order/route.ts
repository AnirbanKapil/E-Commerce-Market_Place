import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { Prisma } from '@/app/generated/prisma/client';
import type { Orders } from 'razorpay/dist/types/orders';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';
import prisma from '@/lib/prisma';
import razorpay, { razorpayKeyId } from '@/lib/razorpay';

export const runtime = 'nodejs';

const MAX_ORDER_TOTAL = new Prisma.Decimal('99999999.99');
const MAX_SAFE_PAISE = BigInt(Number.MAX_SAFE_INTEGER);
const MAX_RAZORPAY_RECEIPT_LENGTH = 40;
const RECONCILE_AFTER_MS = 15 * 60 * 1000;
const DEFINITELY_REJECTED_CODE = 'RAZORPAY_ORDER_REJECTED';
const TRANSACTION_MAX_WAIT_MS = 5_000;
const TRANSACTION_TIMEOUT_MS = 15_000;

type PaymentForRecovery = {
  id: string;
  orderId: string;
  userId: string | null;
  amountPaise: bigint;
  currency: string;
  razorpayOrderId: string | null;
  status: string;
  fulfillmentStatus: string;
  createdAt: Date;
  failureCode: string | null;
  reconciliationStatus: string;
  order: {
    userId: string;
    status: string;
    successfulPaymentId: string | null;
  };
};

type PaymentAttemptState = Pick<
  PaymentForRecovery,
  'status' | 'failureCode' | 'reconciliationStatus' | 'razorpayOrderId'
>;

type RazorpayOrder = Orders.RazorpayOrder;

type OrderLookupResult =
  | { kind: 'found'; order: RazorpayOrder }
  | { kind: 'none' | 'multiple' | 'mismatch' | 'unavailable' };

class PaymentRequestError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
  }
}

function getAmountPaise(total: Prisma.Decimal): bigint {
  const amountPaise = BigInt(total.mul(100).toFixed(0));
  if (amountPaise <= 0n || amountPaise > MAX_SAFE_PAISE) {
    throw new PaymentRequestError('The cart total is outside the supported payment range.', 422);
  }
  return amountPaise;
}

function getCartFingerprint(
  userId: string,
  items: Array<{
    productId: string;
    quantity: number;
    product: {
      price: Prisma.Decimal;
      storeId: string | null;
    };
  }>,
): string {
  const cartKey = items
    .map(({ productId, quantity, product }) => [
      productId,
      quantity,
      product.price.toFixed(2),
      product.storeId ?? '',
    ].join(':'))
    .sort()
    .join('|');

  return createHash('sha256').update(`${userId}\0${cartKey}`).digest('hex');
}

function responseForPayment(payment: {
  id: string;
  razorpayOrderId: string;
  amountPaise: bigint;
  currency: string;
}) {
  const amountPaise = Number(payment.amountPaise);
  if (!Number.isSafeInteger(amountPaise)) {
    throw new Error('Stored payment amount cannot be safely serialized.');
  }

  return NextResponse.json({
    razorpayOrderId: payment.razorpayOrderId,
    amountPaise,
    currency: payment.currency,
    keyId: razorpayKeyId,
    paymentId: payment.id,
  }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function lockCartProductAndStoreRows(
  transaction: Prisma.TransactionClient,
  userId: string,
) {
  const lockedProducts = await transaction.$queryRaw<Array<{
    id: string;
    storeId: string | null;
  }>>`
    SELECT "id", "storeId"
    FROM "Product"
    WHERE "id" IN (
      SELECT "productId"
      FROM "CartItem"
      WHERE "userId" = ${userId}
    )
    ORDER BY "id"
    FOR SHARE
  `;

  const storeIds = [...new Set(
    lockedProducts
      .map((product) => product.storeId)
      .filter((storeId): storeId is string => typeof storeId === 'string'),
  )].sort();
  if (storeIds.length === 0) return;

  await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "Store"
    WHERE "id" IN (${Prisma.join(storeIds)})
    ORDER BY "id"
    FOR SHARE
  `;
}

function isDuplicateReceiptError(error: {
  code: string;
  description: string;
}): boolean {
  const details = `${error.code} ${error.description}`.toLowerCase();
  return (
    details.includes('duplicate') ||
    details.includes('same receipt') ||
    (details.includes('receipt') && (details.includes('already') || details.includes('exists')))
  );
}

function isDefinitivelyRejectedWithoutOrder(payment: PaymentAttemptState): boolean {
  return (
    payment.status === 'FAILED' &&
    payment.failureCode === DEFINITELY_REJECTED_CODE &&
    payment.reconciliationStatus === 'NOT_REQUIRED' &&
    payment.razorpayOrderId === null
  );
}

function isPrismaTransactionError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2028'
  );
}

function isSuccessfullyCommittedPayment(payment: {
  id: string;
  userId: string | null;
  status: string;
  fulfillmentStatus: string;
  order: { userId: string; successfulPaymentId: string | null };
}, userId: string): boolean {
  return (
    payment.status === 'CAPTURED' &&
    payment.fulfillmentStatus === 'COMMITTED' &&
    payment.userId === userId &&
    payment.order.userId === userId &&
    payment.order.successfulPaymentId === payment.id
  );
}

function getStructuredRazorpayError(error: unknown): {
  statusCode: number;
  code: string;
  description: string;
} | null {
  if (typeof error !== 'object' || error === null || !('statusCode' in error) || !('error' in error)) {
    return null;
  }

  const statusValue = error.statusCode;
  const details = error.error;
  const statusCode = typeof statusValue === 'number' ? statusValue : Number(statusValue);
  if (
    !Number.isInteger(statusCode) ||
    typeof details !== 'object' ||
    details === null ||
    !('code' in details) ||
    !('description' in details) ||
    typeof details.code !== 'string' ||
    typeof details.description !== 'string'
  ) {
    return null;
  }

  return { statusCode, code: details.code, description: details.description };
}

function isDefiniteRazorpayRejection(error: unknown): boolean {
  const structuredError = getStructuredRazorpayError(error);
  if (!structuredError || isDuplicateReceiptError(structuredError)) return false;
  return (
    structuredError.statusCode >= 400 &&
    structuredError.statusCode < 500 &&
    ![408, 409, 425, 429].includes(structuredError.statusCode)
  );
}

function matchesPaymentIdentity(order: RazorpayOrder, payment: PaymentForRecovery): boolean {
  return (
    order.id.length > 0 &&
    order.receipt === payment.id &&
    order.amount === Number(payment.amountPaise) &&
    order.currency === payment.currency &&
    order.notes?.paymentId === payment.id &&
    order.notes?.applicationOrderId === payment.orderId &&
    (!payment.razorpayOrderId || payment.razorpayOrderId === order.id)
  );
}

async function lookupRazorpayOrderByReceipt(
  payment: PaymentForRecovery,
): Promise<OrderLookupResult> {
  try {
    const response = await razorpay.orders.all({ receipt: payment.id, count: 100 });
    const matches = response.items.filter((order) => order.receipt === payment.id);
    if (matches.length === 0) return { kind: 'none' };
    if (matches.length > 1) return { kind: 'multiple' };
    if (!matchesPaymentIdentity(matches[0], payment)) return { kind: 'mismatch' };
    return { kind: 'found', order: matches[0] };
  } catch (error) {
    console.error('Unable to look up Razorpay order by receipt.', {
      paymentId: payment.id,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return { kind: 'unavailable' };
  }
}

async function lookupRazorpayOrderById(
  payment: PaymentForRecovery,
): Promise<OrderLookupResult> {
  if (!payment.razorpayOrderId) return { kind: 'none' };
  try {
    const order = await razorpay.orders.fetch(payment.razorpayOrderId);
    if (!matchesPaymentIdentity(order, payment)) return { kind: 'mismatch' };
    return { kind: 'found', order };
  } catch (error) {
    console.error('Unable to fetch saved Razorpay order.', {
      paymentId: payment.id,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return { kind: 'unavailable' };
  }
}

async function isProviderOrderReusable(
  order: RazorpayOrder,
  amountPaise: bigint,
): Promise<boolean> {
  const expectedAmount = Number(amountPaise);
  if (order.amount_paid !== 0 || order.amount_due !== expectedAmount) return false;

  if (order.status === 'created') return order.attempts === 0;
  if (order.status !== 'attempted' || order.attempts < 1) return false;

  const payments = await razorpay.orders.fetchPayments(order.id);
  return (
    payments.items.length === order.attempts &&
    payments.items.length > 0 &&
    payments.items.every((payment) => payment.status === 'failed')
  );
}

async function markPaymentForReconciliation(paymentId: string, reason: string) {
  await prisma.payment.updateMany({
    where: { id: paymentId },
    data: {
      reconciliationStatus: 'PENDING',
      failureCode: 'RAZORPAY_ORDER_RECONCILIATION_PENDING',
      failureDescription: reason,
    },
  });
}

async function isLocallyReusablePayment(paymentId: string): Promise<boolean> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      status: true,
      order: {
        select: { status: true, successfulPaymentId: true },
      },
    },
  });
  return (
    payment?.status === 'CREATED' &&
    payment.order.status === 'PENDING' &&
    !payment.order.successfulPaymentId
  );
}

async function persistVerifiedRazorpayOrder(
  payment: PaymentForRecovery,
  order: RazorpayOrder,
  reusable: boolean,
) {
  const update = await prisma.payment.updateMany({
    where: {
      id: payment.id,
      status: { in: ['CREATING', 'CREATED', 'FAILED', 'EXPIRED', 'CANCELLED'] },
      OR: [{ razorpayOrderId: null }, { razorpayOrderId: order.id }],
    },
    data: {
      razorpayOrderId: order.id,
      ...(reusable
        ? {
          status: 'CREATED',
          reconciliationStatus: 'NOT_REQUIRED',
          failureCode: null,
          failureDescription: null,
        }
        : {
          reconciliationStatus: 'PENDING',
          failureCode: 'RAZORPAY_ORDER_STATE_UNRESOLVED',
          failureDescription: 'The Razorpay order may have a payment in flight or may already be paid.',
        }),
    },
  });

  if (update.count === 1) return;
  const current = await prisma.payment.findUnique({
    where: { id: payment.id },
    select: { razorpayOrderId: true, status: true },
  });
  if (current?.razorpayOrderId !== order.id) {
    throw new Error('The verified Razorpay order could not be associated with its payment.');
  }
  if (!reusable) await markPaymentForReconciliation(payment.id, 'The Razorpay order state is unresolved.');
}

async function markDefiniteOrderRejection(paymentId: string) {
  const result = await prisma.payment.updateMany({
    where: { id: paymentId, status: 'CREATING', razorpayOrderId: null },
    data: {
      status: 'FAILED',
      reconciliationStatus: 'NOT_REQUIRED',
      failureCode: DEFINITELY_REJECTED_CODE,
      failureDescription: 'Razorpay rejected the order creation request.',
    },
  });
  if (result.count !== 1) {
    throw new Error('The rejected Razorpay order attempt could not be marked failed.');
  }
}

async function reconcilePaymentAttempt(payment: PaymentForRecovery): Promise<
  | { kind: 'reusable' }
  | { kind: 'pending' }
  | { kind: 'blocked' }
> {
  const lookup = payment.razorpayOrderId
    ? await lookupRazorpayOrderById(payment)
    : await lookupRazorpayOrderByReceipt(payment);

  if (lookup.kind !== 'found') {
    await markPaymentForReconciliation(
      payment.id,
      lookup.kind === 'none'
        ? 'No matching Razorpay order is visible yet; retry reconciliation later.'
        : 'Razorpay order lookup was inconclusive; retry reconciliation later.',
    );
    return { kind: 'pending' };
  }

  let reusable: boolean;
  try {
    reusable = await isProviderOrderReusable(lookup.order, payment.amountPaise);
  } catch (error) {
    console.error('Unable to reconcile Razorpay payment attempts.', {
      paymentId: payment.id,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    await markPaymentForReconciliation(
      payment.id,
      'Razorpay payment attempts could not be confirmed.',
    );
    return { kind: 'pending' };
  }

  try {
    await persistVerifiedRazorpayOrder(payment, lookup.order, reusable);
  } catch (error) {
    console.error('Unable to persist the verified Razorpay order.', {
      paymentId: payment.id,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    try {
      await markPaymentForReconciliation(
        payment.id,
        'The verified Razorpay order could not be associated locally.',
      );
    } catch (recordingError) {
      console.error('Unable to mark the verified Razorpay order for reconciliation.', {
        paymentId: payment.id,
        errorType: recordingError instanceof Error ? recordingError.name : 'UnknownError',
      });
    }
    return { kind: 'pending' };
  }
  if (!reusable) {
    await markPaymentForReconciliation(
      payment.id,
      'The Razorpay order or application order requires reconciliation.',
    );
    return { kind: 'blocked' };
  }

  if (!await isLocallyReusablePayment(payment.id)) {
    await markPaymentForReconciliation(
      payment.id,
      'The application order is no longer available for payment.',
    );
    return { kind: 'blocked' };
  }

  return { kind: 'reusable' };
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 });
  }

  let session;
  try {
    session = await getServerSession(authOptions);
  } catch (error) {
    console.error('Unable to authenticate Razorpay order request.', error);
    return NextResponse.json({ error: 'Unable to authenticate this request.' }, { status: 500 });
  }

  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to start checkout.' }, { status: 401 });
  }

  const idempotencyKey = request.headers.get('idempotency-key');
  if (
    !idempotencyKey ||
    idempotencyKey.length < 16 ||
    idempotencyKey.length > 128 ||
    !/^[A-Za-z0-9._~-]+$/.test(idempotencyKey)
  ) {
    return NextResponse.json(
      { error: 'A valid Idempotency-Key header is required.' },
      { status: 400 },
    );
  }

  let paymentToCreate:
    | PaymentForRecovery
    | undefined;

  try {
    const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const lockedUser = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE
      `;
      if (lockedUser.length === 0) {
        throw new PaymentRequestError('Your account could not be found.', 401);
      }

      await lockCartProductAndStoreRows(tx, userId);
      const cartItems = await tx.cartItem.findMany({
        where: { userId },
        include: {
          product: {
            include: { store: { select: { id: true, name: true } } },
          },
        },
        orderBy: { productId: 'asc' },
      });

      if (cartItems.length === 0) {
        throw new PaymentRequestError('Your cart is empty.', 400);
      }

      let total = new Prisma.Decimal(0);
      for (const item of cartItems) {
        if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
          throw new PaymentRequestError('Your cart contains an invalid quantity.', 422);
        }
        if (!item.product.isActive) {
          throw new PaymentRequestError('A product in your cart is no longer available.', 409);
        }
        if (item.product.stock < item.quantity) {
          throw new PaymentRequestError('A product in your cart no longer has sufficient stock.', 409);
        }
        if (
          !item.product.price.isFinite() ||
          !item.product.price.greaterThan(0) ||
          item.product.price.decimalPlaces() > 2
        ) {
          throw new PaymentRequestError('A product in your cart has an invalid price.', 422);
        }
        if (item.product.storeId && !item.product.store) {
          throw new PaymentRequestError('A product in your cart has invalid store information.', 409);
        }

        total = total.plus(item.product.price.mul(item.quantity));
      }

      if (total.greaterThan(MAX_ORDER_TOTAL)) {
        throw new PaymentRequestError('The cart total exceeds the supported order amount.', 422);
      }
      const amountPaise = getAmountPaise(total);
      const attemptPrefix = `checkout:v1:${getCartFingerprint(userId, cartItems)}:`;
      const idempotencyDigest = createHash('sha256')
        .update(`${userId}\0${idempotencyKey}`)
        .digest('hex');
      const attemptKey = `${attemptPrefix}${idempotencyDigest}`;

      const idempotencyScopedAttempts = await tx.payment.findMany({
        where: {
          userId,
          OR: [
            { attemptKey: { startsWith: attemptPrefix } },
            { attemptKey: { endsWith: `:${idempotencyDigest}` } },
          ],
        },
        include: {
          order: {
            select: { userId: true, status: true, successfulPaymentId: true },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const previousAttemptForKey = idempotencyScopedAttempts.find((attempt) =>
        attempt.attemptKey.endsWith(`:${idempotencyDigest}`),
      );

      if (previousAttemptForKey && previousAttemptForKey.attemptKey !== attemptKey) {
        throw new PaymentRequestError(
          'This Idempotency-Key was already used for a different cart.',
          409,
        );
      }

      if (
        previousAttemptForKey &&
        isSuccessfullyCommittedPayment(previousAttemptForKey, userId)
      ) {
        throw new PaymentRequestError(
          'This Idempotency-Key has already completed checkout.',
          409,
        );
      }

      const previousAttempts = idempotencyScopedAttempts.filter((attempt) =>
        attempt.attemptKey.startsWith(attemptPrefix),
      );

      if (previousAttempts.some((attempt) =>
        isSuccessfullyCommittedPayment(attempt, userId),
      )) {
        throw new PaymentRequestError(
          'This cart has already been paid. Start a new checkout only after changing the cart.',
          409,
        );
      }

      if (previousAttempts.some((attempt) =>
        attempt.status === 'CAPTURED' &&
        !isSuccessfullyCommittedPayment(attempt, userId),
      )) {
        throw new PaymentRequestError('This checkout has already been paid.', 409);
      }

      const otherPaymentAttempts = await tx.payment.findMany({
        where: {
          userId,
          NOT: { attemptKey: { startsWith: attemptPrefix } },
          OR: [
            { status: { in: ['CREATING', 'CREATED', 'AUTHORIZED', 'CAPTURED', 'CANCELLED', 'EXPIRED'] } },
            { razorpayOrderId: { not: null } },
            { reconciliationStatus: 'PENDING' },
            { status: 'FAILED', failureCode: { not: DEFINITELY_REJECTED_CODE } },
            { status: 'FAILED', failureCode: null },
          ],
        },
        include: {
          order: {
            select: { userId: true, status: true, successfulPaymentId: true },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });

      if (otherPaymentAttempts.some((attempt) =>
        attempt.status === 'CAPTURED' && !isSuccessfullyCommittedPayment(attempt, userId),
      )) {
        throw new PaymentRequestError('A previous checkout has already been paid.', 409);
      }
      const blockingOtherPaymentAttempts = otherPaymentAttempts.filter((attempt) =>
        !isSuccessfullyCommittedPayment(attempt, userId),
      );
      if (blockingOtherPaymentAttempts.length > 0) {
        return { otherPaymentsToReconcile: blockingOtherPaymentAttempts };
      }

      const unresolvedAttempts = previousAttempts.filter((attempt) =>
        !isSuccessfullyCommittedPayment(attempt, userId) &&
        !isDefinitivelyRejectedWithoutOrder(attempt),
      );

      if (previousAttemptForKey) {
        if (isDefinitivelyRejectedWithoutOrder(previousAttemptForKey)) {
          throw new PaymentRequestError(
            'Razorpay rejected this checkout attempt. Start a new checkout attempt.',
            409,
          );
        }

        const isRecentCreatedAttempt =
          previousAttemptForKey.status === 'CREATED' &&
          previousAttemptForKey.reconciliationStatus === 'NOT_REQUIRED' &&
          Boolean(previousAttemptForKey.razorpayOrderId) &&
          Date.now() - previousAttemptForKey.createdAt.getTime() < RECONCILE_AFTER_MS;
        if (
          unresolvedAttempts.length === 1 &&
          isRecentCreatedAttempt &&
          previousAttemptForKey.order.userId === userId &&
          previousAttemptForKey.order.status === 'PENDING' &&
          !previousAttemptForKey.order.successfulPaymentId
        ) {
          return {
            existingPayment: previousAttemptForKey,
          };
        }
        return { paymentsToReconcile: unresolvedAttempts };
      }

      if (unresolvedAttempts.length > 0) {
        if (unresolvedAttempts.length === 1) {
          const candidate = unresolvedAttempts[0];
          const isRecentCreatedAttempt =
            candidate.status === 'CREATED' &&
            candidate.reconciliationStatus === 'NOT_REQUIRED' &&
            Boolean(candidate.razorpayOrderId) &&
            Date.now() - candidate.createdAt.getTime() < RECONCILE_AFTER_MS;
          if (
            isRecentCreatedAttempt &&
            candidate.order.userId === userId &&
            candidate.order.status === 'PENDING' &&
            !candidate.order.successfulPaymentId
          ) {
            return { existingPayment: candidate };
          }
        }
        return { paymentsToReconcile: unresolvedAttempts };
      }

      const reusableOrderAttempt = [...previousAttempts].reverse().find((attempt) =>
        !isSuccessfullyCommittedPayment(attempt, userId) &&
        attempt.order.userId === userId &&
        attempt.order.status === 'PENDING' &&
        !attempt.order.successfulPaymentId,
      );

      const applicationOrderId = reusableOrderAttempt
        ? reusableOrderAttempt.orderId
        : (await tx.order.create({
          data: {
            userId,
            totalAmount: total,
            status: 'PENDING',
          },
          select: { id: true },
        })).id;

      const payment = await tx.payment.create({
        data: {
          attemptKey,
          orderId: applicationOrderId,
          userId,
          amountPaise,
          currency: 'INR',
          status: 'CREATING',
          fulfillmentStatus: 'PENDING',
          reconciliationStatus: 'NOT_REQUIRED',
          snapshotItems: {
            create: cartItems.map((item) => ({
              productId: item.productId,
              productName: item.product.name,
              quantity: item.quantity,
              unitPrice: item.product.price,
              storeId: item.product.store?.id ?? null,
              storeName: item.product.store?.name ?? null,
            })),
          },
        },
        select: {
          id: true,
          orderId: true,
          userId: true,
          amountPaise: true,
          currency: true,
          status: true,
          fulfillmentStatus: true,
          createdAt: true,
          razorpayOrderId: true,
          failureCode: true,
          reconciliationStatus: true,
          order: {
            select: { userId: true, status: true, successfulPaymentId: true },
          },
        },
      });

      if (payment.id.length > MAX_RAZORPAY_RECEIPT_LENGTH) {
        throw new PaymentRequestError('The payment reference exceeds Razorpay limits.', 500);
      }
      return { paymentToCreate: payment };
    }, {
      maxWait: TRANSACTION_MAX_WAIT_MS,
      timeout: TRANSACTION_TIMEOUT_MS,
    });

    const existingPayment = 'existingPayment' in result ? result.existingPayment : undefined;
    if (existingPayment) {
      if (!existingPayment.razorpayOrderId) {
        return NextResponse.json(
          { error: 'Payment order is being reconciled. Please try again later.' },
          { status: 503 },
        );
      }
      return responseForPayment({
        id: existingPayment.id,
        razorpayOrderId: existingPayment.razorpayOrderId,
        amountPaise: existingPayment.amountPaise,
        currency: existingPayment.currency,
      });
    }

    const paymentsToReconcile = 'paymentsToReconcile' in result ? result.paymentsToReconcile : undefined;
    if (paymentsToReconcile) {
      let reconciledPayment: (typeof paymentsToReconcile)[number] | undefined;
      let canReturnPayment = paymentsToReconcile.length === 1;
      for (const payment of paymentsToReconcile) {
        if (payment.order.userId !== userId) {
          await markPaymentForReconciliation(
            payment.id,
            'The payment is not associated with the authenticated customer order.',
          );
          canReturnPayment = false;
          continue;
        }
        const outcome = await reconcilePaymentAttempt(payment);
        if (outcome.kind !== 'reusable') canReturnPayment = false;
        if (outcome.kind === 'reusable') reconciledPayment = payment;
      }
      if (canReturnPayment && reconciledPayment) {
        const recoveredPayment = await prisma.payment.findUnique({
          where: { id: reconciledPayment.id },
          select: { id: true, razorpayOrderId: true, amountPaise: true, currency: true },
        });
        if (recoveredPayment?.razorpayOrderId) {
          return responseForPayment({
            id: recoveredPayment.id,
            razorpayOrderId: recoveredPayment.razorpayOrderId,
            amountPaise: recoveredPayment.amountPaise,
            currency: recoveredPayment.currency,
          });
        }
      }
      return NextResponse.json(
        { error: 'Payment order is pending reconciliation. Please try again later.' },
        { status: 503 },
      );
    }

    const otherPaymentsToReconcile = 'otherPaymentsToReconcile' in result ? result.otherPaymentsToReconcile : undefined;
    if (otherPaymentsToReconcile) {
      let reconciliationPending = false;
      for (const payment of otherPaymentsToReconcile) {
        if (payment.order.userId !== userId) {
          await markPaymentForReconciliation(
            payment.id,
            'The payment is not associated with the authenticated customer order.',
          );
          reconciliationPending = true;
          continue;
        }
        const outcome = await reconcilePaymentAttempt(payment);
        if (outcome.kind === 'pending') reconciliationPending = true;
      }
      if (reconciliationPending) {
        return NextResponse.json(
          { error: 'A previous checkout is still being reconciled. Please try again later.' },
          { status: 503 },
        );
      }
      return NextResponse.json(
        { error: 'A previous Razorpay order may still be payable; another checkout is blocked.' },
        { status: 409 },
      );
    }

    paymentToCreate = result.paymentToCreate;
  } catch (error) {
    if (error instanceof PaymentRequestError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    if (isPrismaTransactionError(error)) {
      console.error('Checkout transaction could not complete.', error);
      return NextResponse.json(
        { error: 'Checkout is temporarily busy. Please try again.' },
        { status: 503 },
      );
    }
    console.error('Unable to prepare Razorpay payment attempt.', error);
    return NextResponse.json({ error: 'Unable to prepare payment.' }, { status: 500 });
  }

  if (!paymentToCreate) {
    console.error('Payment transaction completed without returning an attempt.');
    return NextResponse.json({ error: 'Unable to prepare payment.' }, { status: 500 });
  }

  let razorpayOrder: RazorpayOrder;
  try {
    razorpayOrder = await razorpay.orders.create({
      amount: Number(paymentToCreate.amountPaise),
      currency: paymentToCreate.currency,
      receipt: paymentToCreate.id,
      notes: {
        paymentId: paymentToCreate.id,
        applicationOrderId: paymentToCreate.orderId,
      },
    });
  } catch (error) {
    console.error('Razorpay order creation failed.', {
      paymentId: paymentToCreate.id,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    if (isDefiniteRazorpayRejection(error)) {
      try {
        await markDefiniteOrderRejection(paymentToCreate.id);
      } catch (recordingError) {
        console.error('Unable to persist definitive Razorpay rejection.', {
          paymentId: paymentToCreate.id,
          errorType: recordingError instanceof Error ? recordingError.name : 'UnknownError',
        });
        return NextResponse.json({ error: 'Unable to create payment order.' }, { status: 500 });
      }
      return NextResponse.json(
        { error: 'Razorpay rejected the order request. Please review the request and retry.' },
        { status: 502 },
      );
    }

    const recovery = await reconcilePaymentAttempt(paymentToCreate);
    if (recovery.kind === 'reusable') {
      const recoveredPayment = await prisma.payment.findUnique({
        where: { id: paymentToCreate.id },
        select: { id: true, razorpayOrderId: true, amountPaise: true, currency: true },
      });
      if (recoveredPayment?.razorpayOrderId) {
        return responseForPayment({
          id: recoveredPayment.id,
          razorpayOrderId: recoveredPayment.razorpayOrderId,
          amountPaise: recoveredPayment.amountPaise,
          currency: recoveredPayment.currency,
        });
      }
    }
    return NextResponse.json(
      { error: 'Payment order is pending reconciliation. Please try again later.' },
      { status: 503 },
    );
  }

  try {
    if (!matchesPaymentIdentity(razorpayOrder, paymentToCreate)) {
      await markPaymentForReconciliation(
        paymentToCreate.id,
        'The created Razorpay order did not match the payment attempt.',
      );
      return NextResponse.json(
        { error: 'Payment order is pending reconciliation. Please try again later.' },
        { status: 503 },
      );
    }

    const reusable = await isProviderOrderReusable(razorpayOrder, paymentToCreate.amountPaise);
    await persistVerifiedRazorpayOrder(paymentToCreate, razorpayOrder, reusable);
    if (!reusable || !await isLocallyReusablePayment(paymentToCreate.id)) {
      return NextResponse.json(
        { error: 'Payment order is pending reconciliation. Please try again later.' },
        { status: 503 },
      );
    }
  } catch (error) {
    console.error('Razorpay order was created but could not be saved to the payment attempt.', {
      paymentId: paymentToCreate.id,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    try {
      await markPaymentForReconciliation(
        paymentToCreate.id,
        'Razorpay order creation succeeded, but local association requires reconciliation.',
      );
    } catch (recordingError) {
      console.error('Unable to mark the created Razorpay order for reconciliation.', {
        paymentId: paymentToCreate.id,
        errorType: recordingError instanceof Error ? recordingError.name : 'UnknownError',
      });
    }
    return NextResponse.json({ error: 'Unable to save payment order.' }, { status: 500 });
  }

  return responseForPayment({
    id: paymentToCreate.id,
    razorpayOrderId: razorpayOrder.id,
    amountPaise: paymentToCreate.amountPaise,
    currency: paymentToCreate.currency,
  });
}
