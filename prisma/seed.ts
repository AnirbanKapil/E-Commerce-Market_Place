// prisma/seed.ts
// Imports realistic fake products (with real product photos) from DummyJSON
// into your Product table with USD prices, and attaches them to a "Demo Store".
//
// Run:  npx tsx prisma/seed.ts
//
// Safe to run more than once: products get fixed ids ("dummy-1", ...), existing
// rows are skipped, and any product that has no store yet is attached to the
// Demo Store (this backfills products you seeded before stores existed).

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
  price: number; // USD
  discountPercentage: number;
  stock: number;
  images?: string[];
  thumbnail?: string;
};

const SKIP_CATEGORIES = new Set(["vehicle", "motorcycle"]);

// "mens-shirts" -> "Men's Shirts", "home-decoration" -> "Home Decoration"
const prettyCategory = (slug: string) =>
  slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
    .replace(/^Mens\b/, "Men's")
    .replace(/^Womens\b/, "Women's");

const discountedUSD = (usd: number, discountPct: number) => {
  const discountFactor = new Prisma.Decimal(100).minus(String(discountPct));
  const discounted = new Prisma.Decimal(String(usd))
    .mul(discountFactor)
    .div(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  return discounted.lessThan('0.01') ? '0.01' : discounted.toFixed(2);
};

async function main() {
  // A seller account + store that owns the demo products.
  // The demo user has no password, so nobody can log in as it.
  const demoUser = await prisma.user.upsert({
    where: { email: "demo-seller@example.com" },
    update: {},
    create: { email: "demo-seller@example.com", name: "Demo Seller", role: "SELLER" },
  });
  const demoStore = await prisma.store.upsert({
    where: { userId: demoUser.id },
    update: {},
    create: { name: "Demo Store", userId: demoUser.id },
  });

  const res = await fetch("https://dummyjson.com/products?limit=0");
  if (!res.ok) throw new Error(`DummyJSON request failed: ${res.status}`);
  const { products } = (await res.json()) as { products: DummyProduct[] };

  const data = products
    .filter((p) => !SKIP_CATEGORIES.has(p.category))
    .map((p) => ({
      id: `dummy-${p.id}`,
      name: p.title,
      slug: `${slugifyProductName(p.title)}-${p.id}`,
      description: p.description,
      category: prettyCategory(p.category),
      price: discountedUSD(p.price, p.discountPercentage),
      imageUrl: p.images?.[0] ?? p.thumbnail ?? null,
      stock: p.stock,
      storeId: demoStore.id,
    }));

  const created = await prisma.product.createMany({ data, skipDuplicates: true });
  const backfilled = await prisma.product.updateMany({
    where: { storeId: null },
    data: { storeId: demoStore.id },
  });
  console.log(
    `Seeded ${created.count} new products, attached ${backfilled.count} existing products to "${demoStore.name}".`
  );

  // Optional: make an existing user an ADMIN. Put SEED_ADMIN_EMAIL in your .env
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  if (adminEmail) {
    const r = await prisma.user.updateMany({
      where: { email: adminEmail },
      data: { role: "ADMIN" },
    });
    console.log(r.count ? `Made ${adminEmail} an ADMIN.` : `No user found with email ${adminEmail}.`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
