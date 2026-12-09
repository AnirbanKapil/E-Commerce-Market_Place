import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { Prisma } from '@/app/generated/prisma/client';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';
import prisma from '@/lib/prisma';
import razorpay, { razorpayKeyId } from '@/lib/razorpay';

export const runtime = 'nodejs';

const MAX_ORDER_TOTAL = new Prisma.Decimal('99999999.99');
const MAX_SAFE_PAISE = BigInt(Number.MAX_SAFE_INTEGER);
const REUSABLE_PAYMENT_STATUSES = new Set(['CREATED', 'AUTHORIZED']);
const ACTIVE_PAYMENT_STATUSES = new Set(['CREATING', 'CREATED', 'AUTHORIZED', 'CAPTURED']);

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
  if (!origin) return true;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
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
    | { id: string; orderId: string; amountPaise: bigint; currency: string }
    | undefined;

  try {
    const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const lockedUser = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE
      `;
      if (lockedUser.length === 0) {
        throw new PaymentRequestError('Your account could not be found.', 401);
      }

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

      const previousKeyAttempt = await tx.payment.findFirst({
        where: {
          userId,
          attemptKey: { endsWith: `:${idempotencyDigest}` },
        },
        include: {
          order: {
            select: { userId: true, status: true, successfulPaymentId: true },
          },
        },
      });

      if (previousKeyAttempt && previousKeyAttempt.attemptKey !== attemptKey) {
        throw new PaymentRequestError(
          'This Idempotency-Key was already used for a different cart.',
          409,
        );
      }

      if (previousKeyAttempt) {
        if (previousKeyAttempt.status === 'CREATING') {
          throw new PaymentRequestError('This checkout attempt is still being processed.', 409);
        }
        if (previousKeyAttempt.status === 'CAPTURED') {
          throw new PaymentRequestError('This checkout has already been paid.', 409);
        }
        if (REUSABLE_PAYMENT_STATUSES.has(previousKeyAttempt.status)) {
          if (
            previousKeyAttempt.razorpayOrderId &&
            previousKeyAttempt.order.userId === userId &&
            previousKeyAttempt.order.status === 'PENDING' &&
            !previousKeyAttempt.order.successfulPaymentId
          ) {
            return {
              existingPayment: {
                id: previousKeyAttempt.id,
                razorpayOrderId: previousKeyAttempt.razorpayOrderId,
                amountPaise: previousKeyAttempt.amountPaise,
                currency: previousKeyAttempt.currency,
              },
            };
          }
          throw new PaymentRequestError('The previous checkout attempt is not available.', 409);
        }
        throw new PaymentRequestError(
          'This payment attempt is no longer available. Start a new checkout attempt.',
          409,
        );
      }

      const previousAttempts = await tx.payment.findMany({
        where: {
          userId,
          attemptKey: { startsWith: attemptPrefix },
        },
        include: {
          order: {
            select: { userId: true, status: true, successfulPaymentId: true },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });

      const reusableAttempt = [...previousAttempts].reverse().find((attempt) =>
        ACTIVE_PAYMENT_STATUSES.has(attempt.status),
      );
      if (reusableAttempt?.status === 'CREATING') {
        throw new PaymentRequestError('This checkout attempt is still being processed.', 409);
      }
      if (reusableAttempt?.status === 'CAPTURED') {
        throw new PaymentRequestError('This checkout has already been paid.', 409);
      }
      if (reusableAttempt && REUSABLE_PAYMENT_STATUSES.has(reusableAttempt.status)) {
        if (
          reusableAttempt.razorpayOrderId &&
          reusableAttempt.order.userId === userId &&
          reusableAttempt.order.status === 'PENDING' &&
          !reusableAttempt.order.successfulPaymentId
        ) {
          return {
            existingPayment: {
              id: reusableAttempt.id,
              razorpayOrderId: reusableAttempt.razorpayOrderId,
              amountPaise: reusableAttempt.amountPaise,
              currency: reusableAttempt.currency,
            },
          };
        }
        throw new PaymentRequestError('The previous checkout attempt is not available.', 409);
      }

      const reusableOrderAttempt = [...previousAttempts].reverse().find((attempt) =>
        attempt.order.userId === userId &&
        attempt.order.status === 'PENDING' &&
        !attempt.order.successfulPaymentId,
      );

      const order = reusableOrderAttempt
        ? await tx.order.findUnique({
          where: { id: reusableOrderAttempt.orderId },
          select: { id: true },
        })
        : null;
      const applicationOrder = order ?? await tx.order.create({
        data: {
          userId,
          totalAmount: total,
          status: 'PENDING',
        },
        select: { id: true },
      });

      const payment = await tx.payment.create({
        data: {
          attemptKey,
          orderId: applicationOrder.id,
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
          amountPaise: true,
          currency: true,
        },
      });

      return { paymentToCreate: payment };
    });

    if ('existingPayment' in result) {
      return responseForPayment(result.existingPayment);
    }
    paymentToCreate = result.paymentToCreate;
  } catch (error) {
    if (error instanceof PaymentRequestError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error('Unable to prepare Razorpay payment attempt.', error);
    return NextResponse.json({ error: 'Unable to prepare payment.' }, { status: 500 });
  }

  if (!paymentToCreate) {
    console.error('Payment transaction completed without returning an attempt.');
    return NextResponse.json({ error: 'Unable to prepare payment.' }, { status: 500 });
  }

  let razorpayOrder;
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
    try {
      const failedAttempt = await prisma.payment.updateMany({
        where: { id: paymentToCreate.id, status: 'CREATING' },
        data: {
          status: 'FAILED',
          failureCode: 'RAZORPAY_ORDER_CREATION_FAILED',
          failureDescription: 'Razorpay order creation failed.',
        },
      });
      if (failedAttempt.count !== 1) {
        console.error('Unable to mark the Razorpay payment attempt as failed.', {
          paymentId: paymentToCreate.id,
        });
        return NextResponse.json({ error: 'Unable to create payment order.' }, { status: 500 });
      }
    } catch (errorWhileRecordingFailure) {
      console.error('Unable to persist Razorpay order creation failure.', {
        paymentId: paymentToCreate.id,
        error: errorWhileRecordingFailure,
      });
      return NextResponse.json({ error: 'Unable to create payment order.' }, { status: 500 });
    }

    return NextResponse.json(
      { error: 'Unable to create payment order. Please try again.' },
      { status: 502 },
    );
  }

  try {
    const createdAttempt = await prisma.payment.updateMany({
      where: { id: paymentToCreate.id, status: 'CREATING' },
      data: {
        razorpayOrderId: razorpayOrder.id,
        status: 'CREATED',
        failureCode: null,
        failureDescription: null,
      },
    });
    if (createdAttempt.count !== 1) {
      throw new Error('Payment attempt was no longer in the CREATING state.');
    }
  } catch (error) {
    console.error('Razorpay order was created but could not be saved to the payment attempt.', {
      paymentId: paymentToCreate.id,
      error,
    });
    return NextResponse.json({ error: 'Unable to save payment order.' }, { status: 500 });
  }

  return responseForPayment({
    id: paymentToCreate.id,
    razorpayOrderId: razorpayOrder.id,
    amountPaise: paymentToCreate.amountPaise,
    currency: paymentToCreate.currency,
  });
}
