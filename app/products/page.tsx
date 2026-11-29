import StorefrontClient from '@/app/storefront/StorefrontClient';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Products | Cartvantage',
  description: 'Browse the latest active products from the Cartvantage store.',
};

export default function ProductsPage() {
  return (
    <main className="min-h-screen bg-[#e9e7e1] text-neutral-950">
      <section className="border-b border-[#d8d5cc] bg-[#f1efe9]">
        <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-8 lg:py-16">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
                Cartvantage Store
              </p>
              <h1 className="mt-4 text-5xl font-semibold tracking-[-0.045em] sm:text-6xl">
                Products
              </h1>
            </div>
            <p className="max-w-md text-sm leading-6 text-neutral-500 sm:text-right">
              Browse the latest products available across the store. Search the collection,
              check availability, and add an item to your cart.
            </p>
          </div>
        </div>
      </section>
      <StorefrontClient />
    </main>
  );
}
