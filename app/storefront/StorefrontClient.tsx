

'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  useGetMyStoreProductsQuery,
  useGetStorefrontProductsQuery,
} from '@/lib/generated';
import ProductCard from './ProductCard';

export default function StorefrontClient() {
  const { data: session } = useSession();
  const isSeller = session?.user?.role === 'SELLER';
  const [search, setSearch] = useState('');
  const [showOwnProducts, setShowOwnProducts] = useState(false);
  const isOwnStoreView = isSeller && showOwnProducts;

  const storefrontQuery = useGetStorefrontProductsQuery({
      input: {
        search: search || undefined,
    },
  }, {
    enabled: !isOwnStoreView,
  });
  const ownStoreQuery = useGetMyStoreProductsQuery({
    includeInactive: false,
    search: search || undefined,
  }, {
    enabled: isOwnStoreView,
  });

  const products = isOwnStoreView
    ? ownStoreQuery.data?.myStoreProducts
    : storefrontQuery.data?.products;
  const isLoading = isOwnStoreView ? ownStoreQuery.isLoading : storefrontQuery.isLoading;
  const error = isOwnStoreView ? ownStoreQuery.error : storefrontQuery.error;

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 sm:px-8 lg:px-8 lg:py-12">
      <div className="flex flex-col gap-4 border-b border-[#d8d5cc] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-center">
          <input
            type="search"
            placeholder="Search items by keyword..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full max-w-md rounded-full border border-[#d8d5cc] bg-[#f8f6f0] px-5 py-3 text-sm text-neutral-950 shadow-sm outline-none transition placeholder:text-neutral-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100"
          />
          {isSeller && (
            <div className="flex gap-2" aria-label="Product catalog filter">
              <button
                type="button"
                aria-pressed={!showOwnProducts}
                onClick={() => setShowOwnProducts(false)}
                className={`rounded-full border px-4 py-2.5 text-sm font-semibold transition ${
                  !showOwnProducts
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-[#d8d5cc] bg-[#f8f6f0] text-neutral-700 hover:bg-white'
                }`}
              >
                All products
              </button>
              <button
                type="button"
                aria-pressed={showOwnProducts}
                onClick={() => setShowOwnProducts(true)}
                className={`rounded-full border px-4 py-2.5 text-sm font-semibold transition ${
                  showOwnProducts
                    ? 'border-emerald-700 bg-emerald-700 text-white'
                    : 'border-[#d8d5cc] bg-[#f8f6f0] text-neutral-700 hover:bg-white'
                }`}
              >
                My store products
              </button>
            </div>
          )}
        </div>
        {products && (
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-400">
            {products.length} {products.length === 1 ? 'product' : 'products'}
          </p>
        )}
      </div>

      <div className="mt-10">
        {isLoading && (
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-[#d8d5cc] bg-[#d8d5cc] sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse bg-[#f8f6f0] p-4">
                <div className="aspect-square w-full rounded-xl bg-[#eeece6]" />
                <div className="mt-4 h-4 w-2/3 rounded-sm bg-[#eeece6]" />
                <div className="mt-2 h-3 w-full rounded-sm bg-[#eeece6]" />
                <div className="mt-4 h-9 w-1/2 rounded-full bg-[#eeece6]" />
              </div>
            ))}
          </div>
        )}

        {error !=null  && (
          <div className="rounded-2xl border border-red-200 bg-[#f8ece8] p-5">
            <p className="text-sm font-medium text-red-800">
              {error instanceof Error ? error.message : 'An error occurred loading our collection.'}
            </p>
          </div>
        )}

        {!isLoading && !error && (!products || products.length === 0) && (
          <div className="rounded-2xl border border-dashed border-[#c9c5bb] bg-[#f8f6f0] py-20 text-center">
            <h3 className="text-xl font-semibold text-neutral-950">No products found</h3>
            <p className="mt-2 text-sm text-neutral-500">
              {isOwnStoreView
                ? 'Your store has no active products matching this search.'
                : 'Try typing a different name or description.'}
            </p>
          </div>
        )}

        {!isLoading && !error && products && products.length > 0 && (
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-[#d8d5cc] bg-[#d8d5cc] sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
