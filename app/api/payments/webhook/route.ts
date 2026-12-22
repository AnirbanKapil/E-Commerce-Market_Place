import { createHash, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@/app/generated/prisma/client';
import prisma from '@/lib/prisma';
import { verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import {
  reconcileCapturedPayment,
  ReconciliationConflictError,
} from '@/lib/payments/reconcileCapturedPayment';

export const runtime = 'nodejs';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nestedRecord(
  value: unknown,
  ...keys: string[]
): JsonRecord | null {
  let current = value;
  for (const key of keys) {
    if (!isRecord(current) || !(key in current)) return null;
    current = current[key];
  }
  return isRecord(current) ? current : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 256
    ? value
    : null;
}

function getEntity(payload: JsonRecord, entityName: 'payment' | 'refund') {
  return nestedRecord(payload, 'payload', entityName, 'entity');
}

function getEventKey(
  eventName: string,
  event: JsonRecord,
  rawBody: string,
  entityId: string | null,
): string {
  for (const key of ['event_id', 'eventId', 'id']) {
    const eventId = stringValue(event[key]);
    if (eventId) return `${eventName}:${eventId}`;
  }

  const createdAt = stringValue(event.created_at) ?? '';
  if (entityId) return `${eventName}:${entityId}:${createdAt}`;

  return `${eventName}:${createHash('sha256').update(rawBody).digest('hex')}`;
}

function amountMatches(entityAmount: unknown, amountPaise: bigint): boolean {
  if (typeof entityAmount === 'number') {
    return Number.isSafeInteger(entityAmount) &&
      BigInt(entityAmount) === amountPaise;
  }
  if (typeof entityAmount === 'string' && /^\d+$/.test(entityAmount)) {
    try {
      return BigInt(entityAmount) === amountPaise;
    } catch {
      return false;
    }
  }
  return false;
}

export async function POST(request: NextRequest) {
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { error: 'Invalid webhook body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (rawBody.length === 0 || rawBody.length > 2_000_000) {
    return NextResponse.json(
      { error: 'Invalid webhook body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const signature = request.headers.get('x-razorpay-signature');
  if (!signature || !verifyRazorpayWebhookSignature(rawBody, signature)) {
    return NextResponse.json(
      { error: 'Invalid webhook signature.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: 'Invalid webhook payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (!isRecord(event)) {
    return NextResponse.json(
      { error: 'Invalid webhook payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const eventName = stringValue(event.event);
  if (!eventName) {
    return NextResponse.json(
      { error: 'Invalid webhook event.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const paymentEntity = getEntity(event, 'payment');
  const refundEntity = getEntity(event, 'refund');
  const entityId =
    stringValue(paymentEntity?.id) ??
    stringValue(refundEntity?.id) ??
    null;
  const eventKey = getEventKey(eventName, event, rawBody, entityId);

  const existing = await prisma.razorpayWebhookEvent.findUnique({
    where: { eventKey },
  });
  if (existing?.status === 'PROCESSED') {
    return NextResponse.json(
      { received: true, duplicate: true },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const webhookEvent = existing
    ? await prisma.razorpayWebhookEvent.update({
        where: { eventKey },
        data: {
          eventName,
          payload: event as unknown as Prisma.JsonObject,
          signatureValid: true,
          status: 'PROCESSING',
          attemptCount: { increment: 1 },
          leaseOwner: randomUUID(),
          lockedAt: new Date(),
          lastError: null,
        },
      })
    : await prisma.razorpayWebhookEvent.create({
        data: {
          eventKey,
          eventName,
          payload: event as unknown as Prisma.JsonObject,
          signatureValid: true,
          status: 'PROCESSING',
          attemptCount: 1,
          leaseOwner: randomUUID(),
          lockedAt: new Date(),
        },
      });

  try {
    if (eventName === 'payment.captured' && paymentEntity) {
      const razorpayPaymentId = stringValue(paymentEntity.id);
      const razorpayOrderId = stringValue(paymentEntity.order_id);
      const status = stringValue(paymentEntity.status);

      if (
        !razorpayPaymentId ||
        !razorpayOrderId ||
        status !== 'captured'
      ) {
        throw new Error('Invalid captured payment webhook payload.');
      }

      const payment = await prisma.payment.findFirst({
        where: {
          OR: [
            { razorpayOrderId },
            { razorpayPaymentId },
          ],
        },
        select: {
          id: true,
          userId: true,
          razorpayOrderId: true,
          razorpayPaymentId: true,
          amountPaise: true,
          currency: true,
        },
      });

      if (
        !payment ||
        !payment.userId ||
        payment.razorpayOrderId !== razorpayOrderId ||
        (
          payment.razorpayPaymentId !== null &&
          payment.razorpayPaymentId !== razorpayPaymentId
        ) ||
        payment.currency !== 'INR' ||
        stringValue(paymentEntity.currency) !== 'INR' ||
        !amountMatches(paymentEntity.amount, payment.amountPaise)
      ) {
        throw new Error('Captured webhook does not match a valid local payment.');
      }

      const capturedAtValue = paymentEntity.captured_at ??
        paymentEntity.created_at ??
        null;
      let capturedAt = new Date();
      if (typeof capturedAtValue === 'number' && Number.isFinite(capturedAtValue)) {
        capturedAt = new Date(capturedAtValue * 1000);
      } else if (typeof capturedAtValue === 'string') {
        const parsed = new Date(capturedAtValue);
        if (!Number.isNaN(parsed.getTime())) capturedAt = parsed;
      }

      await prisma.razorpayWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: { paymentId: payment.id },
      });

      await reconcileCapturedPayment({
        userId: payment.userId,
        paymentId: payment.id,
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: signature,
        signatureVerifiedAt: new Date(),
        capturedAt,
        amountPaise: payment.amountPaise,
        currency: 'INR',
      });
    } else if (eventName === 'payment.failed' && paymentEntity) {
      const razorpayPaymentId = stringValue(paymentEntity.id);
      if (razorpayPaymentId) {
        const payment = await prisma.payment.findUnique({
          where: { razorpayPaymentId },
          select: { id: true },
        });
        if (payment) {
          await prisma.payment.update({
            where: { id: payment.id },
            data: {
              status: 'FAILED',
              failureCode: stringValue(paymentEntity.error_code),
              failureDescription: stringValue(paymentEntity.error_description),
            },
          });
          await prisma.razorpayWebhookEvent.update({
            where: { id: webhookEvent.id },
            data: { paymentId: payment.id },
          });
        }
      }
    }

    await prisma.razorpayWebhookEvent.update({
      where: { id: webhookEvent.id },
      data: {
        status: 'PROCESSED',
        processedAt: new Date(),
        lockedAt: null,
        leaseOwner: null,
        lastError: null,
        nextAttemptAt: new Date(),
      },
    });

    return NextResponse.json(
      { received: true },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    const lastError = error instanceof Error ? error.message : 'Webhook processing failed.';
    await prisma.razorpayWebhookEvent.update({
      where: { id: webhookEvent.id },
      data: {
        status: 'FAILED',
        lastError: lastError.slice(0, 1000),
        lockedAt: null,
        leaseOwner: null,
        nextAttemptAt: new Date(Date.now() + 60_000),
      },
    });
    console.error('Unable to process Razorpay webhook.', {
      eventKey,
      eventName,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });

    return NextResponse.json(
      { error: 'Webhook could not be processed.' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
