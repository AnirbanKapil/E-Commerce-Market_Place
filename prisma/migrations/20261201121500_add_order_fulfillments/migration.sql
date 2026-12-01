CREATE TYPE "FulfillmentStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'SHIPPED',
    'DELIVERED',
    'CANCELLED'
);

CREATE TABLE "OrderFulfillment" (
    "id" TEXT NOT NULL,
    "status" "FulfillmentStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "orderId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,

    CONSTRAINT "OrderFulfillment_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "OrderItem" ADD COLUMN "fulfillmentId" TEXT;

INSERT INTO "OrderFulfillment" (
    "id",
    "status",
    "createdAt",
    "updatedAt",
    "orderId",
    "storeId"
)
SELECT
    md5(random()::text || clock_timestamp()::text || o."id" || p."storeId"),
    o."status"::text::"FulfillmentStatus",
    MIN(o."createdAt"),
    CURRENT_TIMESTAMP,
    o."id",
    p."storeId"
FROM "OrderItem" oi
JOIN "Order" o ON o."id" = oi."orderId"
JOIN "Product" p ON p."id" = oi."productId"
WHERE p."storeId" IS NOT NULL
GROUP BY o."id", o."status", p."storeId";

UPDATE "OrderItem" oi
SET "fulfillmentId" = f."id"
FROM "OrderFulfillment" f
JOIN "Product" p ON p."storeId" = f."storeId"
WHERE oi."orderId" = f."orderId"
  AND oi."productId" = p."id";

CREATE UNIQUE INDEX "OrderFulfillment_orderId_storeId_key"
    ON "OrderFulfillment"("orderId", "storeId");

CREATE INDEX "OrderFulfillment_storeId_status_createdAt_idx"
    ON "OrderFulfillment"("storeId", "status", "createdAt");

CREATE INDEX "OrderItem_fulfillmentId_idx"
    ON "OrderItem"("fulfillmentId");

ALTER TABLE "OrderFulfillment"
    ADD CONSTRAINT "OrderFulfillment_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrderFulfillment"
    ADD CONSTRAINT "OrderFulfillment_storeId_fkey"
    FOREIGN KEY ("storeId") REFERENCES "Store"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OrderItem"
    ADD CONSTRAINT "OrderItem_fulfillmentId_fkey"
    FOREIGN KEY ("fulfillmentId") REFERENCES "OrderFulfillment"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
