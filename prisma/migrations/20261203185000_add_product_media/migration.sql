CREATE TYPE "ProductMediaType" AS ENUM ('IMAGE', 'MODEL_3D');
CREATE TYPE "MediaProvider" AS ENUM ('CLOUDINARY', 'EXTERNAL');

CREATE TABLE "ProductMedia" (
    "id" TEXT NOT NULL,
    "mediaType" "ProductMediaType" NOT NULL,
    "provider" "MediaProvider" NOT NULL DEFAULT 'EXTERNAL',
    "url" TEXT NOT NULL,
    "publicId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "productId" TEXT NOT NULL,

    CONSTRAINT "ProductMedia_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ProductMedia" (
    "id",
    "mediaType",
    "provider",
    "url",
    "publicId",
    "sortOrder",
    "createdAt",
    "updatedAt",
    "productId"
)
SELECT
    'legacy-' || md5(p."id"),
    'IMAGE'::"ProductMediaType",
    'EXTERNAL'::"MediaProvider",
    p."imageUrl",
    NULL,
    0,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    p."id"
FROM "Product" p
WHERE p."imageUrl" IS NOT NULL
  AND btrim(p."imageUrl") <> '';

CREATE UNIQUE INDEX "ProductMedia_provider_publicId_key"
    ON "ProductMedia"("provider", "publicId");

CREATE INDEX "ProductMedia_productId_mediaType_sortOrder_idx"
    ON "ProductMedia"("productId", "mediaType", "sortOrder");

ALTER TABLE "ProductMedia"
    ADD CONSTRAINT "ProductMedia_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
