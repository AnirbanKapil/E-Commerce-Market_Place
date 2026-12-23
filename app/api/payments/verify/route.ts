import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import type { Payments } from 'razorpay/dist/types/payments';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';
import prisma from '@/lib/prisma';
import razorpay, { verifyRazorpaySignature } from '@/lib/razorpay';
import {
  reconcileCapturedPayment,
  ReconciliationConflictError,
} from '@/lib/payments/reconcileCapturedPayment';

export const runtime = 'nodejs';

type VerificationBody = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function parseVerificationBody(body: unknown): VerificationBody | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;

  const record = body as Record<string, unknown>;
  const allowedKeys = ['razorpay_order_id', 'razorpay_payment_id', 'razorpay_signature'];
  if (
    Object.keys(record).length !== allowedKeys.length ||
    !allowedKeys.every((key) => Object.prototype.hasOwnProperty.call(record, key))
  ) {
    return null;
  }

  const values = [
    record.razorpay_order_id,
    record.razorpay_payment_id,
    record.razorpay_signature,
  ];
  if (
    values.some((value) =>
      typeof value !== 'string' ||
      value.length === 0 ||
      value.trim() !== value ||
      value.length > 256
    )
  ) {
    return null;
  }

  return {
    razorpay_order_id: record.razorpay_order_id as string,
    razorpay_payment_id: record.razorpay_payment_id as string,
    razorpay_signature: record.razorpay_signature as string,
  };
}

function providerAmountMatches(
  providerAmount: number | string,
  amountPaise: bigint,
): boolean {
  if (typeof providerAmount === 'number') {
    if (!Number.isSafeInteger(providerAmount) || providerAmount < 0) return false;
    return BigInt(providerAmount) === amountPaise;
  }
  if (!/^\d+$/.test(providerAmount)) return false;
  try {
    const providerAmountBigInt = BigInt(providerAmount);
    if (providerAmountBigInt > BigInt(Number.MAX_SAFE_INTEGER)) return false;
    return providerAmountBigInt === amountPaise;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: 'Request origin is not allowed.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let session;
  try {
    session = await getServerSession(authOptions);
  } catch (error) {
    console.error('Unable to authenticate Razorpay payment verification.', {
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return NextResponse.json(
      { error: 'Unable to authenticate this request.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json(
      { error: 'Sign in to verify a payment.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid payment verification request.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const verification = parseVerificationBody(body);
  if (!verification) {
    return NextResponse.json(
      { error: 'Invalid payment verification request.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (
    !verifyRazorpaySignature(
      verification.razorpay_order_id,
      verification.razorpay_payment_id,
      verification.razorpay_signature,
    )
  ) {
    return NextResponse.json(
      { error: 'Invalid payment signature.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const payment = await prisma.payment.findUnique({
    where: { razorpayOrderId: verification.razorpay_order_id },
    select: {
      id: true,
      userId: true,
      orderId: true,
      amountPaise: true,
      currency: true,
      razorpayPaymentId: true,
      fulfillmentStatus: true,
      order: {
        select: {
          id: true,
          userId: true,
          successfulPaymentId: true,
        },
      },
    },
  });
  if (!payment) {
    return NextResponse.json(
      { error: 'Payment attempt not found.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (
    payment.userId !== userId ||
    payment.order.userId !== userId
  ) {
    return NextResponse.json(
      { error: 'This payment does not belong to your account.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (
    payment.razorpayPaymentId !== null &&
    payment.razorpayPaymentId !== verification.razorpay_payment_id
  ) {
    return NextResponse.json(
      { error: 'This payment has a different captured payment identity.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (
    payment.order.successfulPaymentId !== null &&
    payment.order.successfulPaymentId !== payment.id
  ) {
    return NextResponse.json(
      { error: 'Another payment already claimed this order.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (payment.currency !== 'INR') {
    return NextResponse.json(
      { error: 'Payment currency is invalid.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let providerPayment: Payments.RazorpayPayment;
  try {
    providerPayment = await razorpay.payments.fetch(
      verification.razorpay_payment_id,
    );
  } catch (error) {
    console.error('Unable to fetch Razorpay payment for verification.', {
      paymentId: payment.id,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return NextResponse.json(
      { error: 'Payment could not be verified with Razorpay.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (
    providerPayment.id !== verification.razorpay_payment_id ||
    providerPayment.order_id !== verification.razorpay_order_id
  ) {
    return NextResponse.json(
      { error: 'Payment identity does not match this order.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (
    providerPayment.status !== 'captured' ||
    providerPayment.captured !== true
  ) {
    return NextResponse.json(
      { error: 'Payment has not been captured.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!providerAmountMatches(providerPayment.amount, payment.amountPaise)) {
    return NextResponse.json(
      { error: 'Payment amount does not match this order.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (
    providerPayment.currency !== 'INR' ||
    providerPayment.currency !== payment.currency
  ) {
    return NextResponse.json(
      { error: 'Payment currency does not match this order.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const result = await reconcileCapturedPayment({
      userId,
      paymentId: payment.id,
      razorpayOrderId: verification.razorpay_order_id,
      razorpayPaymentId: verification.razorpay_payment_id,
      capturedAt: new Date(),
      amountPaise: payment.amountPaise,
      currency: 'INR',
      verification: {
        source: 'CHECKOUT',
        razorpaySignature: verification.razorpay_signature,
        signatureVerifiedAt: new Date(),
      },
    });

    if (result.kind === 'success') {
      return NextResponse.json(
        {
          orderId: result.orderId,
          paymentId: result.paymentId,
          razorpayOrderId: verification.razorpay_order_id,
          razorpayPaymentId: verification.razorpay_payment_id,
          status: 'captured',
          fulfillmentStatus: result.fulfillmentStatus,
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (result.kind === 'stock_unavailable') {
      return NextResponse.json(
        {
          error: 'Payment captured, but stock is unavailable. Refund review is pending.',
          orderId: result.orderId,
          paymentId: result.paymentId,
          status: 'captured',
          fulfillmentStatus: result.fulfillmentStatus,
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (result.kind === 'recovery_pending') {
      return NextResponse.json(
        {
          error: 'Razorpay captured this payment, but the order requires recovery or refund review. No refund has been confirmed.',
          orderId: result.orderId,
          paymentId: result.paymentId,
          status: 'captured',
          fulfillmentStatus: result.fulfillmentStatus,
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { error: 'Payment was captured, but order fulfillment is still pending. Retry verification for this same payment. Do not start a new payment.' },
      { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } },
    );
  } catch (error) {
    if (error instanceof ReconciliationConflictError) {
      return NextResponse.json(
        { error: 'This payment conflicts with the local order state.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    console.error('Unable to reconcile captured payment.', {
      paymentId: payment.id,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
    return NextResponse.json(
      { error: 'Payment verification could not be completed.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
