'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { GetMyOrdersQuery } from '@/lib/generated';
import { OrderStatus, ProductMediaType, useGetMyOrdersQuery } from '@/lib/generated';
import { getErrorMessage } from '@/app/storefront/cartApi';
import { parseMoneyToMinorUnits } from '@/lib/money';

type CustomerOrder = GetMyOrdersQuery['myOrders'][number];

const orderStatusMeta: Record<OrderStatus, { label: string; className: string }> = {
  [OrderStatus.Pending]: {
    label: 'Pending',
    className: 'bg-amber-100 text-amber-900',
  },
  [OrderStatus.Processing]: {
    label: 'Processing',
    className: 'bg-sky-100 text-sky-900',
  },
  [OrderStatus.Shipped]: {
    label: 'Shipped',
    className: 'bg-indigo-100 text-indigo-900',
  },
  [OrderStatus.Delivered]: {
    label: 'Delivered',
    className: 'bg-emerald-100 text-emerald-900',
  },
  [OrderStatus.Cancelled]: {
    label: 'Cancelled',
    className: 'bg-neutral-200 text-neutral-700',
  },
  [OrderStatus.RefundPending]: {
    label: 'Refund pending',
    className: 'bg-orange-100 text-orange-900',
  },
  [OrderStatus.RefundFailed]: {
    label: 'Refund failed',
    className: 'bg-red-100 text-red-900',
  },
  [OrderStatus.Refunded]: {
    label: 'Refunded',
    className: 'bg-teal-100 text-teal-900',
  },
};

function formatInrMinorUnits(minorUnits: bigint): string {
  const sign = minorUnits < 0n ? '-' : '';
  const absolute = minorUnits < 0n ? -minorUnits : minorUnits;
  const whole = (absolute / 100n).toLocaleString('en-IN');
  const fraction = String(absolute % 100n).padStart(2, '0');
  return `${sign}₹${whole}.${fraction}`;
}

function formatInr(value: string): string {
  return formatInrMinorUnits(parseMoneyToMinorUnits(value));
}

function formatLineTotalInr(price: string, quantity: number): string {
  return formatInrMinorUnits(parseMoneyToMinorUnits(price) * BigInt(quantity));
}

function formatOrderDate(value: string): string {
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getProductImageUrl(product: CustomerOrder['items'][number]['product']): string | null {
  const imageMedia = product.media.find((media) => media.mediaType === ProductMediaType.Image);
  return imageMedia?.url ?? product.imageUrl ?? null;
}

function OrderCard({ order }: { order: CustomerOrder }) {
  const status = orderStatusMeta[order.status];
  const firstImageItemId = order.items.find(
    (item) => getProductImageUrl(item.product) !== null,
  )?.id;

  return (
    <article className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5 sm:p-6">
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
              <Link
                href={`/products/${item.product.slug}`}
                aria-label={`View ${item.product.name}`}
                className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#eeece6] text-xl font-semibold text-neutral-400 sm:h-20 sm:w-20"
              >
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
              </Link>

              <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <Link
                    href={`/products/${item.product.slug}`}
                    className="line-clamp-2 text-sm font-semibold text-neutral-950 hover:text-emerald-700 sm:text-base"
                  >
                    {item.product.name}
                  </Link>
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

      <div className="flex items-center justify-between gap-4 border-t border-[#e5e2d9] pt-4">
        <span className="text-sm text-neutral-600">Order total</span>
        <span className="text-base font-semibold text-neutral-950">
          {formatInr(order.totalAmount)}
        </span>
      </div>
    </article>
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

export default function CustomerOrdersPage() {
  const { data, isLoading, isFetching, isError, error, refetch } = useGetMyOrdersQuery();
  const orders = data?.myOrders ?? [];

  return (
    <main className="min-h-screen bg-[#e9e7e1] text-neutral-950">
      <section className="border-b border-[#d8d5cc] bg-[#f1efe9]">
        <div className="mx-auto max-w-5xl px-6 py-10 sm:px-8 lg:px-10">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Account</p>
          <div className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
                Order history
              </h1>
              <p className="mt-2 max-w-xl text-sm text-neutral-600">
                Review the orders you have placed and follow their current status.
              </p>
            </div>
            <Link
              href="/products"
              className="inline-flex w-fit shrink-0 items-center justify-center rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-semibold text-neutral-900 transition hover:border-neutral-900"
            >
              Continue shopping
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-8 lg:px-10">
        {isLoading ? (
          <OrdersLoadingState />
        ) : isError ? (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-[#f8ece8] p-6"
          >
            <p className="text-sm font-medium text-red-800">{getErrorMessage(error)}</p>
            <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
              <button
                type="button"
                onClick={() => void refetch()}
                disabled={isFetching}
                className="rounded-full bg-neutral-950 px-5 py-2.5 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isFetching ? 'Retrying…' : 'Try again'}
              </button>
              {getErrorMessage(error).toLowerCase().includes('authenticated') && (
                <Link
                  href="/login?callbackUrl=/account/orders"
                  className="font-semibold text-neutral-900 underline underline-offset-4"
                >
                  Sign in to view your orders
                </Link>
              )}
            </div>
          </div>
        ) : orders.length === 0 ? (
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
        ) : (
          <section aria-label="Order history" className="space-y-5">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-500">
              {orders.length} {orders.length === 1 ? 'order' : 'orders'}
            </p>
            {orders.map((order) => (
              <OrderCard key={order.id} order={order} />
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
