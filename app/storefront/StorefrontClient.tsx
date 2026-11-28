

'use client';

import { useState } from 'react';
import { useGetStorefrontProductsQuery } from '@/lib/generated';
import ProductCard from './ProductCard';

export default function StorefrontClient() {
  const [search, setSearch] = useState('');

  // Pipe the live text search input straight to your hooks layer
  const { data, isLoading, error } = useGetStorefrontProductsQuery({
      input: {
        search:  search || undefined,
    },
  });

  return (
    <div className="mx-auto max-w-7xl px-6 py-10 sm:px-8 lg:px-8 lg:py-12">
      <div className="flex flex-col gap-4 border-b border-neutral-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full max-w-md">
          <input
            type="search"
            placeholder="Search items by keyword..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm text-neutral-950 shadow-sm outline-none transition placeholder:text-neutral-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100"
          />
        </div>
        {data?.products && (
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-400">
            {data.products.length} {data.products.length === 1 ? 'product' : 'products'}
          </p>
        )}
      </div>

      <div className="mt-10">
        {isLoading && (
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-200 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse bg-white p-4">
                <div className="aspect-square w-full rounded-xl bg-neutral-100" />
                <div className="mt-4 h-4 w-2/3 rounded-sm bg-neutral-100" />
                <div className="mt-2 h-3 w-full rounded-sm bg-neutral-100" />
                <div className="mt-4 h-9 w-1/2 rounded-full bg-neutral-100" />
              </div>
            ))}
          </div>
        )}

        {error !=null  && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5">
            <p className="text-sm font-medium text-red-800">
              {error instanceof Error ? error.message : 'An error occurred loading our collection.'}
            </p>
          </div>
        )}

        {!isLoading && !error && (!data?.products || data.products.length === 0) && (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-white py-20 text-center">
            <h3 className="text-xl font-semibold text-neutral-950">No products found</h3>
            <p className="mt-2 text-sm text-neutral-500">
              Try typing a different name or description.
            </p>
          </div>
        )}

        {!isLoading && !error && data?.products && (
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-200 sm:grid-cols-2 lg:grid-cols-4">
            {data.products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
