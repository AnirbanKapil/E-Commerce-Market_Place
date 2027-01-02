'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { GetMyOrdersQuery } from '@/lib/generated';
import { useGetMyOrdersQuery } from '@/lib/generated';
import { getErrorMessage } from '@/app/storefront/cartApi';
import {
  formatInr,
  formatLineTotalInr,
  formatOrderDate,
  getProductImageUrl,
  orderStatusMeta,
} from './orderDisplay';

type CustomerOrder = GetMyOrdersQuery['myOrders'][number];

function OrderCard({ order }: { order: CustomerOrder }) {
  const status = orderStatusMeta[order.status];
  const firstImageItemId = order.items.find(
    (item) => getProductImageUrl(item.product) !== null,
  )?.id;

  return (
    <Link
      href={`/account/orders/${order.id}`}
      className="group block rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5 transition hover:border-emerald-700 sm:p-6"
    >
      <div className="flex flex-col gap-3 border-b border-[#e5e2d9] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="break-all text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
            Order {order.id}
          </p>
          <p className="mt-2 text-sm text-neutral-600">
            Placed {formatOrderDate(order.createdAt)}
          </p>
        </div>
        <span
          className={`inline-flex w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${status.className}`}
        >
          {status.label}
        </span>
      </div>

      <ul className="divide-y divide-[#e5e2d9]">
        {order.items.map((item) => {
          const imageUrl = getProductImageUrl(item.product);

          return (
            <li key={item.id} className="flex items-start gap-4 py-4">
              <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#eeece6] text-xl font-semibold text-neutral-400 sm:h-20 sm:w-20">
                {imageUrl ? (
                  <Image
                    src={imageUrl}
                    alt={item.product.name}
                    fill
                    unoptimized
                    sizes="80px"
                    loading={item.id === firstImageItemId ? 'eager' : undefined}
                    className="object-cover"
                  />
                ) : (
                  item.product.name.charAt(0).toUpperCase()
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-semibold text-neutral-950 group-hover:text-emerald-700 sm:text-base">
                    {item.product.name}
                  </p>
                  <p className="mt-1 text-sm text-neutral-500">
                    Qty {item.quantity} <span aria-hidden="true">·</span> {formatInr(item.price)} each
                  </p>
                </div>
                <p className="shrink-0 text-sm font-semibold text-neutral-950">
                  {formatLineTotalInr(item.price, item.quantity)}
                </p>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e2d9] pt-4">
        <div className="flex items-center gap-3">
          <span className="text-sm text-neutral-600">Order total</span>
          <span className="text-base font-semibold text-neutral-950">
            {formatInr(order.totalAmount)}
          </span>
        </div>
        <span className="text-sm font-semibold text-emerald-700 group-hover:underline">
          View order details →
        </span>
      </div>
    </Link>
  );
}

function OrdersLoadingState() {
  return (
    <div className="space-y-5" aria-label="Loading orders" role="status">
      {Array.from({ length: 3 }).map((_, index) => (
        <div
          key={index}
          className="animate-pulse rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="h-3 w-40 rounded bg-[#eeece6]" />
              <div className="h-3 w-24 rounded bg-[#eeece6]" />
            </div>
            <div className="h-6 w-20 rounded-full bg-[#eeece6]" />
          </div>
          <div className="mt-6 flex gap-4">
            <div className="h-20 w-20 shrink-0 rounded-lg bg-[#eeece6]" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/2 rounded bg-[#eeece6]" />
              <div className="h-3 w-1/3 rounded bg-[#eeece6]" />
            </div>
          </div>
        </div>
      ))}
      <span className="sr-only">Loading your orders…</span>
    </div>
  );
}

export default function OrdersHistory() {
  const pathname = usePathname();
  const { data, isLoading, isFetching, isError, error, refetch } = useGetMyOrdersQuery();
  const orders = data?.myOrders ?? [];
  const errorMessage = isError ? getErrorMessage(error) : null;

  if (isLoading) return <OrdersLoadingState />;

  if (errorMessage) {
    return (
      <div role="alert" className="rounded-2xl border border-red-200 bg-[#f8ece8] p-6">
        <p className="text-sm font-medium text-red-800">{errorMessage}</p>
        <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="rounded-full bg-neutral-950 px-5 py-2.5 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isFetching ? 'Retrying…' : 'Try again'}
          </button>
          {errorMessage.toLowerCase().includes('authenticated') && (
            <Link
              href={`/login?callbackUrl=${encodeURIComponent(pathname || '/account')}`}
              className="font-semibold text-neutral-900 underline underline-offset-4"
            >
              Sign in to view your orders
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#c9c5bb] bg-[#f8f6f0] px-6 py-16 text-center">
        <h2 className="text-lg font-semibold">No orders yet</h2>
        <p className="mt-2 text-sm text-neutral-500">
          Orders you place will appear here after checkout.
        </p>
        <Link
          href="/products"
          className="mt-6 inline-flex rounded-full bg-neutral-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
        >
          Browse products
        </Link>
      </div>
    );
  }

  return (
    <section aria-label="Order history" className="space-y-5">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-500">
        {orders.length} {orders.length === 1 ? 'order' : 'orders'}
      </p>
      {orders.map((order) => (
        <OrderCard key={order.id} order={order} />
      ))}
    </section>
  );
}
