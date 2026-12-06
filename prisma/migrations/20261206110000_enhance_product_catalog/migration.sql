BEGIN;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "Product"
        WHERE "price"::text IN ('NaN', 'Infinity', '-Infinity')
           OR abs("price"::numeric) > 99999999.99
    ) OR EXISTS (
        SELECT 1
        FROM "Order"
        WHERE "totalAmount"::text IN ('NaN', 'Infinity', '-Infinity')
           OR abs("totalAmount"::numeric) > 99999999.99
    ) OR EXISTS (
        SELECT 1
        FROM "OrderItem"
        WHERE "price"::text IN ('NaN', 'Infinity', '-Infinity')
           OR abs("price"::numeric) > 99999999.99
    ) THEN
        RAISE EXCEPTION 'Existing monetary values exceed DECIMAL(10,2); no changes were applied.';
    END IF;
END $$;

ALTER TABLE "Product"
    ADD COLUMN "slug" TEXT,
    ADD COLUMN "brand" TEXT,
    ADD COLUMN "originalPrice" DECIMAL(10, 2),
    ADD COLUMN "rating" DOUBLE PRECISION,
    ADD COLUMN "reviewCount" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DO $$
DECLARE
    product_row RECORD;
    base_slug TEXT;
    candidate_slug TEXT;
    suffix INTEGER;
BEGIN
    FOR product_row IN
        SELECT "id", "name"
        FROM "Product"
        ORDER BY "createdAt", "id"
    LOOP
        base_slug := trim(both '-' FROM regexp_replace(
            lower(coalesce(product_row."name", '')),
            '[^a-z0-9]+',
            '-',
            'g'
        ));
        IF base_slug = '' THEN
            base_slug := 'product';
        END IF;

        candidate_slug := base_slug;
        suffix := 2;
        WHILE EXISTS (
            SELECT 1
            FROM "Product"
            WHERE "slug" = candidate_slug
        ) LOOP
            candidate_slug := base_slug || '-' || suffix::TEXT;
            suffix := suffix + 1;
        END LOOP;

        UPDATE "Product"
        SET "slug" = candidate_slug
        WHERE "id" = product_row."id";
    END LOOP;
END $$;

ALTER TABLE "Product"
    ALTER COLUMN "slug" SET NOT NULL,
    ALTER COLUMN "updatedAt" DROP DEFAULT,
    ALTER COLUMN "price" TYPE DECIMAL(10, 2)
        USING ROUND("price"::numeric, 2);

ALTER TABLE "Order"
    ALTER COLUMN "totalAmount" TYPE DECIMAL(10, 2)
        USING ROUND("totalAmount"::numeric, 2);

ALTER TABLE "OrderItem"
    ALTER COLUMN "price" TYPE DECIMAL(10, 2)
        USING ROUND("price"::numeric, 2);

CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");
CREATE INDEX "Product_brand_idx" ON "Product"("brand");
CREATE INDEX "Product_isActive_createdAt_idx" ON "Product"("isActive", "createdAt");

COMMIT;
