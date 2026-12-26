import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@/app/generated/prisma/client';
import prisma from '@/lib/prisma';
import { verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import { reconcileCapturedPayment } from '@/lib/payments/reconcileCapturedPayment';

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

  const eventId = request.headers.get('x-razorpay-event-id')?.trim();
  if (!eventId || eventId.length > 256) {
    return NextResponse.json(
      { error: 'Missing or invalid Razorpay event ID.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const paymentEntity = getEntity(event, 'payment');
  const eventKey = `${eventName}:${eventId}`;
  const leaseOwner = randomUUID();
  const staleLeaseCutoff = new Date(Date.now() - 5 * 60 * 1000);

  const existing = await prisma.razorpayWebhookEvent.findUnique({
    where: { eventKey },
  });
  if (existing?.status === 'PROCESSED') {
    return NextResponse.json(
      { received: true, duplicate: true },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let webhookEvent;
  if (existing) {
    if (existing.status === 'PROCESSING') {
      const activeLease =
        existing.lockedAt !== null &&
        existing.lockedAt >= staleLeaseCutoff &&
        existing.leaseOwner !== null;
      if (activeLease) {
        return NextResponse.json(
          { received: true, processing: true },
          { status: 409, headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }

    const claimed = await prisma.razorpayWebhookEvent.updateMany({
      where: {
        eventKey,
        status: { in: ['RECEIVED', 'FAILED', 'PROCESSING'] },
        OR: [
          { leaseOwner: null },
          { lockedAt: null },
          { lockedAt: { lt: staleLeaseCutoff } },
        ],
      },
      data: {
        eventName,
        payload: event as unknown as Prisma.JsonObject,
        signatureValid: true,
        status: 'PROCESSING',
        attemptCount: { increment: 1 },
        leaseOwner,
        lockedAt: new Date(),
        lastError: null,
      },
    });
    if (claimed.count !== 1) {
      return NextResponse.json(
        { received: true, processing: true },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    webhookEvent = await prisma.razorpayWebhookEvent.findUnique({
      where: { eventKey },
    });
  } else {
    try {
      webhookEvent = await prisma.razorpayWebhookEvent.create({
        data: {
          eventKey,
          eventName,
          payload: event as unknown as Prisma.JsonObject,
          signatureValid: true,
          status: 'PROCESSING',
          attemptCount: 1,
          leaseOwner,
          lockedAt: new Date(),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002') {
        const raceEvent = await prisma.razorpayWebhookEvent.findUnique({
          where: { eventKey },
        });
        if (raceEvent?.status === 'PROCESSED') {
          return NextResponse.json(
            { received: true, duplicate: true },
            { headers: { 'Cache-Control': 'no-store' } },
          );
        }
        return NextResponse.json(
          { received: true, processing: true },
          { status: 409, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      throw error;
    }
  }

  if (!webhookEvent) {
    throw new Error('Webhook event claim could not be loaded.');
  }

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

      const payment = await prisma.payment.findUnique({
        where: { razorpayOrderId },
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

      const capturedAssociation = await prisma.razorpayWebhookEvent.updateMany({
        where: { id: webhookEvent.id, leaseOwner },
        data: { paymentId: payment.id },
      });
      if (capturedAssociation.count !== 1) {
        throw new Error('Webhook processing lease was lost.');
      }

      const reconciliation = await reconcileCapturedPayment({
        userId: payment.userId,
        paymentId: payment.id,
        razorpayOrderId,
        razorpayPaymentId,
        capturedAt,
        amountPaise: payment.amountPaise,
        currency: 'INR',
        verification: {
          source: 'WEBHOOK',
          webhookEventId: webhookEvent.id,
        },
      });
      if (reconciliation.kind === 'pending') {
        throw new Error('Captured payment fulfillment is pending retry.');
      }
      if (
        reconciliation.kind !== 'success' &&
        reconciliation.kind !== 'stock_unavailable' &&
        reconciliation.kind !== 'recovery_pending'
      ) {
        throw new Error('Captured payment reconciliation returned an unexpected result.');
      }
    } else if (eventName === 'payment.failed' && paymentEntity) {
      const razorpayPaymentId = stringValue(paymentEntity.id);
      const razorpayOrderId = stringValue(paymentEntity.order_id);
      const status = stringValue(paymentEntity.status);
      if (!razorpayPaymentId || status !== 'failed') {
        throw new Error('Invalid failed payment webhook payload.');
      }

      const payment = razorpayOrderId
        ? await prisma.payment.findUnique({
            where: { razorpayOrderId },
            select: {
              id: true,
              razorpayPaymentId: true,
              status: true,
            },
          })
        : await prisma.payment.findUnique({
            where: { razorpayPaymentId },
            select: {
              id: true,
              razorpayPaymentId: true,
              status: true,
            },
          });

      if (
        !payment ||
        (
          payment.razorpayPaymentId !== null &&
          payment.razorpayPaymentId !== razorpayPaymentId
        )
      ) {
        throw new Error('Failed webhook does not match a valid local payment.');
      }

      const failedAssociation = await prisma.razorpayWebhookEvent.updateMany({
        where: { id: webhookEvent.id, leaseOwner },
        data: { paymentId: payment.id },
      });
      if (failedAssociation.count !== 1) {
        throw new Error('Webhook processing lease was lost.');
      }

      if (payment.status !== 'CAPTURED') {
        const failedUpdate = await prisma.payment.updateMany({
          where: {
            id: payment.id,
            status: { not: 'CAPTURED' },
            OR: [
              { razorpayPaymentId: null },
              { razorpayPaymentId },
            ],
          },
          data: {
            razorpayPaymentId,
            status: 'FAILED',
            failureCode: stringValue(paymentEntity.error_code),
            failureDescription: stringValue(paymentEntity.error_description),
          },
        });
        if (failedUpdate.count !== 1) {
          const current = await prisma.payment.findUnique({
            where: { id: payment.id },
            select: { status: true },
          });
          if (current?.status !== 'CAPTURED') {
            throw new Error('Failed payment state could not be updated safely.');
          }
        }
      }
    } else if (eventName === 'payment.captured' || eventName === 'payment.failed') {
      throw new Error(`Malformed ${eventName} webhook payload.`);
    }

    const processed = await prisma.razorpayWebhookEvent.updateMany({
      where: { id: webhookEvent.id, leaseOwner },
      data: {
        status: 'PROCESSED',
        processedAt: new Date(),
        lockedAt: null,
        leaseOwner: null,
        lastError: null,
        nextAttemptAt: new Date(),
      },
    });
    if (processed.count !== 1) {
      throw new Error('Webhook processing lease was lost.');
    }

    return NextResponse.json(
      { received: true },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    const lastError = error instanceof Error ? error.message : 'Webhook processing failed.';
    await prisma.razorpayWebhookEvent.updateMany({
      where: { id: webhookEvent.id, leaseOwner },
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
      { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } },
    );
  }
}
