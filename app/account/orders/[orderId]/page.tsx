'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type { GetMyOrderQuery } from '@/lib/generated';
import { useGetMyOrderQuery } from '@/lib/generated';
import { getErrorMessage } from '@/app/storefront/cartApi';
import {
  formatInr,
  formatLineTotalInr,
  formatOrderDateTime,
  fulfillmentStatusMeta,
  getProductImageUrl,
  orderStatusMeta,
  paymentStatusMeta,
  refundStatusMeta,
} from '../../orderDisplay';

type OrderDetails = NonNullable<GetMyOrderQuery['myOrder']>;
type OrderItemDetails = OrderDetails['items'][number];
type FulfillmentDetails = OrderDetails['fulfillments'][number];
type OrderPaymentDetails = NonNullable<OrderDetails['payment']>;
type OrderRefundDetails = OrderPaymentDetails['refunds'][number];

function StatusBadge({ meta }: { meta: { label: string; className: string } }) {
  return (
    <span
      className={`inline-flex w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

function ItemRow({ item, eager }: { item: OrderItemDetails; eager?: boolean }) {
  const imageUrl = getProductImageUrl(item.product);

  return (
    <li className="flex items-start gap-4 py-4">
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
            loading={eager ? 'eager' : undefined}
            className="object-cover"
          />
        ) : (
          item.product.name.charAt(0).toUpperCase()
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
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
}

function OrderItemsSection({ order }: { order: OrderDetails }) {
  const firstImageItemId = order.items.find(
    (item) => getProductImageUrl(item.product) !== null,
  )?.id;

  return (
    <section
      aria-label="Purchased products"
      className="overflow-hidden rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0]"
    >
      <div className="border-b border-[#e5e2d9] p-5 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Items</p>
        <h2 className="mt-1 text-xl font-semibold">Purchased products</h2>
      </div>
      <ul className="divide-y divide-[#e5e2d9] px-5 sm:px-6">
        {order.items.map((item) => (
          <ItemRow key={item.id} item={item} eager={item.id === firstImageItemId} />
        ))}
      </ul>
    </section>
  );
}

function FulfillmentCard({ fulfillment }: { fulfillment: FulfillmentDetails }) {
  return (
    <div className="py-4 first:pt-4 last:pb-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="break-all text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
          Fulfillment {fulfillment.id}
        </p>
        <StatusBadge meta={fulfillmentStatusMeta[fulfillment.status]} />
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        Created {formatOrderDateTime(fulfillment.createdAt)}
        <span aria-hidden="true"> · </span>
        Updated {formatOrderDateTime(fulfillment.updatedAt)}
      </p>
      <ul className="mt-1 divide-y divide-[#e5e2d9]">
        {fulfillment.items.map((item) => (
          <ItemRow key={item.id} item={item} />
        ))}
      </ul>
    </div>
  );
}

function FulfillmentsSection({ order }: { order: OrderDetails }) {
  const groups = new Map<string, FulfillmentDetails[]>();
  for (const fulfillment of order.fulfillments) {
    const storeName = fulfillment.storeName.trim() || 'Seller';
    const existing = groups.get(storeName);
    if (existing) {
      existing.push(fulfillment);
    } else {
      groups.set(storeName, [fulfillment]);
    }
  }

  return (
    <section aria-label="Seller fulfillments" className="space-y-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Fulfillment</p>
        <h2 className="mt-1 text-xl font-semibold">Seller fulfillments</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Sellers may fulfill their items separately and at different times.
        </p>
      </div>

      {groups.size === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#c9c5bb] bg-[#f8f6f0] px-6 py-10 text-center">
          <p className="text-sm text-neutral-500">
            No seller fulfillments have been recorded for this order yet.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {[...groups.entries()].map(([storeName, fulfillments]) => (
            <article
              key={storeName}
              className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5 sm:p-6"
            >
              <div className="border-b border-[#e5e2d9] pb-4">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-neutral-500">
                  Store
                </p>
                <h3 className="mt-1 text-lg font-semibold">{storeName}</h3>
              </div>
              <div className="divide-y divide-[#e5e2d9]">
                {fulfillments.map((fulfillment) => (
                  <FulfillmentCard key={fulfillment.id} fulfillment={fulfillment} />
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function RefundRow({
  refund,
  currency,
}: {
  refund: OrderRefundDetails;
  currency: string;
}) {
  return (
    <li className="rounded-xl border border-[#e5e2d9] bg-white/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-neutral-950">
          {formatInr(refund.amount)} {currency}
        </p>
        <StatusBadge meta={refundStatusMeta[refund.status]} />
      </div>
      <dl className="mt-3 grid gap-2 text-xs text-neutral-600 sm:grid-cols-2">
        <div>
          <dt className="font-semibold uppercase tracking-[0.1em] text-neutral-500">Requested</dt>
          <dd className="mt-1">{formatOrderDateTime(refund.requestedAt)}</dd>
        </div>
        {refund.refundedAt && (
          <div>
            <dt className="font-semibold uppercase tracking-[0.1em] text-neutral-500">Refunded</dt>
            <dd className="mt-1">{formatOrderDateTime(refund.refundedAt)}</dd>
          </div>
        )}
      </dl>
    </li>
  );
}

function PaymentSection({ payment }: { payment: OrderPaymentDetails | null | undefined }) {
  return (
    <section
      aria-label="Payment summary"
      className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5 sm:p-6"
    >
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Payment</p>
      <h2 className="mt-1 text-xl font-semibold">Payment summary</h2>

      {!payment ? (
        <p className="mt-4 rounded-xl border border-dashed border-[#c9c5bb] bg-white/50 p-4 text-sm text-neutral-600">
          No successful payment is recorded for this order.
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
                Payment status
              </dt>
              <dd className="mt-2">
                <StatusBadge meta={paymentStatusMeta[payment.status]} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
                Amount
              </dt>
              <dd className="mt-2 text-sm font-semibold text-neutral-950">
                {formatInr(payment.amount)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
                Currency
              </dt>
              <dd className="mt-2 text-sm text-neutral-800">{payment.currency}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
                Captured
              </dt>
              <dd className="mt-2 text-sm text-neutral-800">
                {payment.capturedAt ? formatOrderDateTime(payment.capturedAt) : 'Not recorded'}
              </dd>
            </div>
          </dl>

          {payment.refunds.length > 0 && (
            <div className="border-t border-[#e5e2d9] pt-5">
              <h3 className="font-semibold">Refund activity</h3>
              <ul className="mt-3 space-y-3">
                {payment.refunds.map((refund, index) => (
                  <RefundRow
                    key={`${refund.requestedAt}-${index}`}
                    refund={refund}
                    currency={payment.currency}
                  />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function OrderSummarySection({ order }: { order: OrderDetails }) {
  const status = orderStatusMeta[order.status];

  return (
    <section
      aria-label="Order summary"
      className="rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-700">Order</p>
          <h2 className="mt-1 break-all text-lg font-semibold">{order.id}</h2>
        </div>
        <StatusBadge meta={status} />
      </div>

      <dl className="mt-5 grid gap-4 border-t border-[#e5e2d9] pt-5 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">Placed</dt>
          <dd className="mt-2 text-sm text-neutral-800">
            {formatOrderDateTime(order.createdAt)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
            Last updated
          </dt>
          <dd className="mt-2 text-sm text-neutral-800">
            {formatOrderDateTime(order.updatedAt)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-500">
            Order total
          </dt>
          <dd className="mt-2 text-base font-semibold text-neutral-950">
            {formatInr(order.totalAmount)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function OrderDetailsLoadingState() {
  return (
    <div className="space-y-5" aria-label="Loading order details" role="status">
      {Array.from({ length: 3 }).map((_, index) => (
        <div
          key={index}
          className="animate-pulse rounded-2xl border border-[#d8d5cc] bg-[#f8f6f0] p-5 sm:p-6"
        >
          <div className="h-3 w-32 rounded bg-[#eeece6]" />
          <div className="mt-3 h-5 w-56 rounded bg-[#eeece6]" />
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="h-4 w-full rounded bg-[#eeece6]" />
            <div className="h-4 w-full rounded bg-[#eeece6]" />
            <div className="h-4 w-full rounded bg-[#eeece6]" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading order details…</span>
    </div>
  );
}

export default function OrderDetailsPage() {
  const params = useParams<{ orderId: string }>();
  const orderId = typeof params.orderId === 'string' ? params.orderId : '';
  const { data, isLoading, isFetching, isError, error, refetch } = useGetMyOrderQuery(
    { id: orderId },
    { enabled: orderId.length > 0 },
  );
  const order = data?.myOrder ?? null;
  const errorMessage = isError ? getErrorMessage(error) : null;

  return (
    <main className="min-h-screen bg-[#e9e7e1] text-neutral-950">
      <section className="border-b border-[#d8d5cc] bg-[#f1efe9]">
        <div className="mx-auto max-w-5xl px-6 py-10 sm:px-8 lg:px-10">
          <Link
            href="/account/orders"
            className="inline-flex items-center gap-2 text-sm font-medium text-neutral-500 transition hover:text-emerald-700"
          >
            <span aria-hidden="true">←</span>
            Back to orders
          </Link>
          <p className="mt-6 text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
            Account
          </p>
          <h1 className="mt-2 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">
            Order details
          </h1>
          <p className="mt-2 max-w-xl text-sm text-neutral-600">
            Review your items, seller fulfillments, and payment summary for this order.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-6 py-8 sm:px-8 lg:px-10">
        {isLoading ? (
          <OrderDetailsLoadingState />
        ) : errorMessage ? (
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
                  href={`/login?callbackUrl=${encodeURIComponent(`/account/orders/${orderId}`)}`}
                  className="font-semibold text-neutral-900 underline underline-offset-4"
                >
                  Sign in to view this order
                </Link>
              )}
              <Link href="/account/orders" className="font-semibold text-neutral-900 underline underline-offset-4">
                Back to orders
              </Link>
            </div>
          </div>
        ) : !order ? (
          <div className="rounded-2xl border border-dashed border-[#c9c5bb] bg-[#f8f6f0] px-6 py-16 text-center">
            <h2 className="text-lg font-semibold">Order not found</h2>
            <p className="mt-2 text-sm text-neutral-500">
              This order does not exist or is not available on your account.
            </p>
            <Link
              href="/account/orders"
              className="mt-6 inline-flex rounded-full bg-neutral-950 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Back to orders
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            <OrderSummarySection order={order} />
            <OrderItemsSection order={order} />
            <FulfillmentsSection order={order} />
            <PaymentSection payment={order.payment} />
          </div>
        )}
      </div>
    </main>
  );
}
