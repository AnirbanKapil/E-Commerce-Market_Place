// Imports suitable demo products from DummyJSON into five demo stores.
//
// Run manually with: npx tsx prisma/seed.ts
// Products use stable "dummy-{id}" IDs, so rerunning this script is safe.

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../app/generated/prisma/client";
import { slugifyProductName } from "../lib/productSlug";

// Prisma 7 needs a driver adapter. If you are on Prisma 6, delete the adapter
// lines and use:  const prisma = new PrismaClient();
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

type DummyProduct = {
  id: number;
  title: string;
  description: string;
  category: string;
  price: number;
  discountPercentage: number;
  stock: number;
  images?: string[];
  thumbnail?: string;
};

const DEMO_STORES = [
  {
    key: "tech",
    name: "Tech World",
    sellerName: "Tech World Seller",
    email: "demo-tech-world@example.com",
  },
  {
    key: "fashion",
    name: "Fashion Hub",
    sellerName: "Fashion Hub Seller",
    email: "demo-fashion-hub@example.com",
  },
  {
    key: "home",
    name: "Home Essentials",
    sellerName: "Home Essentials Seller",
    email: "demo-home-essentials@example.com",
  },
  {
    key: "beauty",
    name: "Beauty & Care",
    sellerName: "Beauty & Care Seller",
    email: "demo-beauty-care@example.com",
  },
  {
    key: "sports",
    name: "Sports Central",
    sellerName: "Sports Central Seller",
    email: "demo-sports-central@example.com",
  },
] as const;

type DemoStoreKey = (typeof DEMO_STORES)[number]["key"];

const CATEGORY_TO_STORE: Record<string, DemoStoreKey> = {
  laptops: "tech",
  "mobile-accessories": "tech",
  smartphones: "tech",
  tablets: "tech",
  "mens-shirts": "fashion",
  "mens-shoes": "fashion",
  "mens-watches": "fashion",
  sunglasses: "fashion",
  tops: "fashion",
  "womens-bags": "fashion",
  "womens-dresses": "fashion",
  "womens-jewellery": "fashion",
  "womens-shoes": "fashion",
  "womens-watches": "fashion",
  furniture: "home",
  "home-decoration": "home",
  "kitchen-accessories": "home",
  beauty: "beauty",
  fragrances: "beauty",
  "skin-care": "beauty",
  "sports-accessories": "sports",
};

const UNSUITABLE_CATEGORIES = new Set(["groceries", "motorcycle", "vehicle"]);

const prettyCategory = (slug: string) =>
  slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .replace(/^Mens\b/, "Men's")
    .replace(/^Womens\b/, "Women's");

function getPrices(usd: number, discountPct: number) {
  if (
    !Number.isFinite(usd) ||
    usd <= 0 ||
    !Number.isFinite(discountPct) ||
    discountPct < 0 ||
    discountPct > 100
  ) {
    throw new Error(`Invalid product price or discount: ${usd}, ${discountPct}`);
  }

  const originalPrice = new Prisma.Decimal(String(usd));
  const discountFactor = new Prisma.Decimal(100).minus(String(discountPct));
  const discountedPrice = originalPrice
    .mul(discountFactor)
    .div(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    price: discountedPrice.lessThan("0.01")
      ? "0.01"
      : discountedPrice.toFixed(2),
    originalPrice: discountPct > 0 ? originalPrice.toFixed(2) : null,
  };
}

async function main() {
  const response = await fetch("https://dummyjson.com/products?limit=0");
  if (!response.ok) {
    throw new Error(`DummyJSON request failed: ${response.status}`);
  }

  const payload = (await response.json()) as { products?: DummyProduct[] };
  if (!Array.isArray(payload.products)) {
    throw new Error("DummyJSON response did not contain a products array.");
  }

  const importedProducts: {
    storeKey: DemoStoreKey;
    data: Prisma.ProductCreateManyInput;
    media: Prisma.ProductMediaCreateManyInput[];
  }[] = [];

  for (const product of payload.products) {
    if (UNSUITABLE_CATEGORIES.has(product.category)) continue;

    const storeKey = CATEGORY_TO_STORE[product.category];
    if (!storeKey) {
      throw new Error(`No demo store mapping for category "${product.category}".`);
    }

    const imageUrls = [
      ...new Set(
        [...(product.images ?? []), product.thumbnail].filter(
          (url): url is string => typeof url === "string" && url.length > 0
        )
      ),
    ];
    const prices = getPrices(product.price, product.discountPercentage);
    const id = `dummy-${product.id}`;
    const slug = `${slugifyProductName(product.title)}-${product.id}`;

    importedProducts.push({
      storeKey,
      data: {
        id,
        name: product.title,
        slug,
        description: product.description,
        category: prettyCategory(product.category),
        ...prices,
        imageUrl: imageUrls[0] ?? null,
        stock: product.stock,
      },
      media: imageUrls.map((url, index) => ({
        id: `${id}-image-${index + 1}`,
        mediaType: "IMAGE",
        provider: "EXTERNAL",
        url,
        sortOrder: index,
        productId: id,
      })),
    });
  }

  const storeIds = new Map<DemoStoreKey, string>();
  for (const storeConfig of DEMO_STORES) {
    const user = await prisma.user.upsert({
      where: { email: storeConfig.email },
      update: {},
      create: {
        email: storeConfig.email,
        name: storeConfig.sellerName,
        role: "SELLER",
      },
    });
    const store = await prisma.store.upsert({
      where: { userId: user.id },
      update: {},
      create: { name: storeConfig.name, userId: user.id },
    });
    storeIds.set(storeConfig.key, store.id);
  }

  const legacyDemoStore = await prisma.store.findFirst({
    where: {
      name: "Demo Store",
      user: { email: "demo-seller@example.com" },
    },
    select: { id: true },
  });
  const demoStoreIds = new Set(storeIds.values());
  if (legacyDemoStore) demoStoreIds.add(legacyDemoStore.id);

  const productIds = importedProducts.map(({ data }) => data.id!);
  const productSlugs = importedProducts.map(({ data }) => data.slug);
  const existingProducts = await prisma.product.findMany({
    where: {
      OR: [{ id: { in: productIds } }, { slug: { in: productSlugs } }],
    },
    select: { id: true, slug: true, storeId: true },
  });
  const existingById = new Map(
    existingProducts.map((product) => [product.id, product])
  );
  const existingBySlug = new Map(
    existingProducts.map((product) => [product.slug, product])
  );

  const productsToCreate: typeof importedProducts = [];
  const existingDemoProducts: typeof importedProducts = [];
  let conflictingProducts = 0;

  for (const imported of importedProducts) {
    const existing = existingById.get(imported.data.id!);
    const slugOwner = existingBySlug.get(imported.data.slug);

    if (!existing && !slugOwner) {
      productsToCreate.push(imported);
      continue;
    }

    const isRecognizedDemoProduct =
      existing?.slug === imported.data.slug &&
      (!slugOwner || slugOwner.id === existing.id) &&
      existing.storeId !== null &&
      demoStoreIds.has(existing.storeId);

    if (isRecognizedDemoProduct) {
      existingDemoProducts.push(imported);
    } else {
      conflictingProducts += 1;
    }
  }

  const createdProducts = await prisma.product.createMany({
    data: productsToCreate.map(({ data, storeKey }) => ({
      ...data,
      storeId: storeIds.get(storeKey)!,
    })),
    skipDuplicates: true,
  });

  for (const imported of existingDemoProducts) {
    const targetStoreId = storeIds.get(imported.storeKey)!;
    await prisma.product.updateMany({
      where: {
        id: imported.data.id,
        slug: imported.data.slug,
        storeId: { in: Array.from(demoStoreIds) } ,
      },
      data: { storeId: targetStoreId },
    });
  }

  const persistedProducts = await prisma.product.findMany({
    where: {
      id: { in: importedProducts.map(({ data }) => data.id!) },
      storeId: { in: Array.from(storeIds.values()) },
    },
    select: { id: true, slug: true, storeId: true },
  });
  const importedById = new Map(
    importedProducts.map((product) => [product.data.id!, product])
  );
  const mediaToCreate = persistedProducts.flatMap((product) => {
    const imported = importedById.get(product.id);
    if (
      !imported ||
      imported.data.slug !== product.slug ||
      storeIds.get(imported.storeKey) !== product.storeId
    ) {
      return [];
    }
    return imported.media;
  });

  const createdMedia = await prisma.productMedia.createMany({
    data: mediaToCreate,
    skipDuplicates: true,
  });

  console.log(
    `Created ${createdProducts.count} products and ${createdMedia.count} image records; ` +
      `mapped ${existingDemoProducts.length} existing demo products to their stores; ` +
      `skipped ${conflictingProducts} product ID/slug conflicts. ` +
      `Excluded ${payload.products.length - importedProducts.length} unsuitable products.`
  );

  // Optional: make an existing user an ADMIN. Put SEED_ADMIN_EMAIL in your .env
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  if (adminEmail) {
    const result = await prisma.user.updateMany({
      where: { email: adminEmail },
      data: { role: "ADMIN" },
    });
    console.log(
      result.count
        ? `Made ${adminEmail} an ADMIN.`
        : `No user found with email ${adminEmail}.`
    );
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
