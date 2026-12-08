-- Forward-only Prisma migration for Razorpay payment tracking.
-- Review only. This file has not been applied to any database.

CREATE TYPE "GatewayPaymentStatus" AS ENUM (
    'CREATING',
    'CREATED',
    'AUTHORIZED',
    'CAPTURED',
    'FAILED',
    'CANCELLED',
    'EXPIRED'
);

CREATE TYPE "LocalFulfillmentStatus" AS ENUM (
    'PENDING',
    'COMMITTED',
    'STOCK_UNAVAILABLE'
);

CREATE TYPE "ReconciliationStatus" AS ENUM (
    'NOT_REQUIRED',
    'PENDING',
    'COMPLETED',
    'FAILED'
);

CREATE TYPE "RefundStatus" AS ENUM (
    'REQUESTED',
    'PROCESSING',
    'COMPLETED',
    'FAILED'
);

CREATE TYPE "WebhookEventStatus" AS ENUM (
    'RECEIVED',
    'PROCESSING',
    'PROCESSED',
    'FAILED'
);

ALTER TYPE "OrderStatus" ADD VALUE 'REFUND_PENDING';
ALTER TYPE "OrderStatus" ADD VALUE 'REFUND_FAILED';
ALTER TYPE "OrderStatus" ADD VALUE 'REFUNDED';

ALTER TABLE "Order"
  ADD COLUMN "successfulPaymentId" TEXT;

CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "attemptKey" TEXT NOT NULL,
    "razorpayOrderId" TEXT,
    "razorpayPaymentId" TEXT,
    "razorpaySignature" TEXT,
    "signatureVerifiedAt" TIMESTAMP(3),
    "amountPaise" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "GatewayPaymentStatus" NOT NULL DEFAULT 'CREATING',
    "fulfillmentStatus" "LocalFulfillmentStatus" NOT NULL DEFAULT 'PENDING',
    "reconciliationStatus" "ReconciliationStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
    "failureCode" TEXT,
    "failureDescription" TEXT,
    "capturedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "orderId" TEXT NOT NULL,
    "userId" TEXT,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Payment_amountPaise_positive_check"
      CHECK ("amountPaise" > 0)
);

CREATE TABLE "PaymentSnapshotItem" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "storeId" TEXT,
    "storeName" TEXT,

    CONSTRAINT "PaymentSnapshotItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentSnapshotItem_quantity_positive_check"
      CHECK ("quantity" > 0),
    CONSTRAINT "PaymentSnapshotItem_unitPrice_nonnegative_check"
      CHECK ("unitPrice" >= 0)
);

CREATE TABLE "PaymentRefundAttempt" (
    "id" TEXT NOT NULL,
    "attemptKey" TEXT NOT NULL,
    "razorpayRefundId" TEXT,
    "amountPaise" BIGINT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "refundedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "paymentId" TEXT NOT NULL,

    CONSTRAINT "PaymentRefundAttempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentRefundAttempt_amountPaise_positive_check"
      CHECK ("amountPaise" > 0)
);

CREATE TABLE "RazorpayWebhookEvent" (
    "id" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "signatureValid" BOOLEAN NOT NULL DEFAULT false,
    "status" "WebhookEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "leaseOwner" TEXT,
    "lockedAt" TIMESTAMP(3),
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "paymentId" TEXT,

    CONSTRAINT "RazorpayWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Payment_attemptKey_key"
  ON "Payment"("attemptKey");
CREATE UNIQUE INDEX "Payment_razorpayOrderId_key"
  ON "Payment"("razorpayOrderId");
CREATE UNIQUE INDEX "Payment_razorpayPaymentId_key"
  ON "Payment"("razorpayPaymentId");
CREATE UNIQUE INDEX "PaymentSnapshotItem_paymentId_productId_key"
  ON "PaymentSnapshotItem"("paymentId", "productId");
CREATE UNIQUE INDEX "PaymentRefundAttempt_attemptKey_key"
  ON "PaymentRefundAttempt"("attemptKey");
CREATE UNIQUE INDEX "PaymentRefundAttempt_razorpayRefundId_key"
  ON "PaymentRefundAttempt"("razorpayRefundId");
CREATE UNIQUE INDEX "RazorpayWebhookEvent_eventKey_key"
  ON "RazorpayWebhookEvent"("eventKey");
CREATE UNIQUE INDEX "Order_successfulPaymentId_key"
  ON "Order"("successfulPaymentId");

CREATE INDEX "Payment_orderId_status_idx"
  ON "Payment"("orderId", "status");
CREATE INDEX "Payment_userId_status_createdAt_idx"
  ON "Payment"("userId", "status", "createdAt");
CREATE INDEX "Payment_status_createdAt_idx"
  ON "Payment"("status", "createdAt");
CREATE INDEX "PaymentSnapshotItem_productId_idx"
  ON "PaymentSnapshotItem"("productId");
CREATE INDEX "PaymentSnapshotItem_storeId_idx"
  ON "PaymentSnapshotItem"("storeId");
CREATE INDEX "PaymentRefundAttempt_paymentId_status_idx"
  ON "PaymentRefundAttempt"("paymentId", "status");
CREATE INDEX "PaymentRefundAttempt_status_updatedAt_idx"
  ON "PaymentRefundAttempt"("status", "updatedAt");
CREATE INDEX "RazorpayWebhookEvent_status_nextAttemptAt_idx"
  ON "RazorpayWebhookEvent"("status", "nextAttemptAt");
CREATE INDEX "RazorpayWebhookEvent_eventName_receivedAt_idx"
  ON "RazorpayWebhookEvent"("eventName", "receivedAt");
CREATE INDEX "RazorpayWebhookEvent_paymentId_status_idx"
  ON "RazorpayWebhookEvent"("paymentId", "status");

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_successfulPaymentId_fkey"
  FOREIGN KEY ("successfulPaymentId") REFERENCES "Payment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentSnapshotItem"
  ADD CONSTRAINT "PaymentSnapshotItem_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PaymentRefundAttempt"
  ADD CONSTRAINT "PaymentRefundAttempt_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RazorpayWebhookEvent"
  ADD CONSTRAINT "RazorpayWebhookEvent_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "Payment"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
